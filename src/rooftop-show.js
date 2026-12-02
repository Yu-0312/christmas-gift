export const ROOFTOP_SHOW_DURATION = 44;

/**
 * One monotonic wall-clock baseline for frames, HTTP snapshots, and local starts.
 * A background HTTP response consumes the elapsed interval before applying its
 * server phase, so the first returning animation frame cannot count it again.
 */
export function createRooftopShowClock(show, now = () => performance.now()) {
  if (typeof show?.update !== 'function' || typeof show?.sync !== 'function' || typeof show?.startLocal !== 'function' || typeof now !== 'function') {
    throw new TypeError('Rooftop show clock needs update, sync, startLocal, and a clock function.');
  }
  let last = now();
  if (!Number.isFinite(last)) last = null;
  function advance() {
    const current = now();
    if (!Number.isFinite(current)) return 0;
    if (last === null) { last = current; return 0; }
    if (current < last) return 0;
    const dt = (current - last) / 1000;
    last = current; show.update(dt); return dt;
  }
  return {
    advance,
    sync(showState, serverNow) { advance(); return show.sync(showState, serverNow); },
    startLocal() { advance(); return show.startLocal(); },
    reset() { const current = now(); last = Number.isFinite(current) ? current : null; },
  };
}

/**
 * Owns timing only: no DOM, language, timers, animation loop, or scene objects.
 * Times passed to update()/fireworks are seconds; shared startAt/serverNow are
 * Unix milliseconds. The fixed duration cannot be shortened by reduced motion.
 *
 * World visibility and seated viewing are independent. An old, already-ended
 * room event never grants a new watcher a greeting. A watcher must first see
 * that event in progress, then remain eligible when its 44 seconds have elapsed.
 *
 * fireworks: enter({elapsed}), setTime(elapsed) (preferred) or update(dt),
 * exit({immediate:true}). Exit must clear particles without needing more updates.
 * finale: show(), hide(). The caller owns and disposes these presentation objects.
 * soundtrack (optional): sync({id,elapsed,eligible,playing}), stop(). The phase
 * continues past the fireworks' end so a longer song can accompany the letter.
 * playing describes fireworks, not a request to stop an already-started song.
 */
export function createRooftopShow({ fireworks, finale, onFinish, soundtrack } = {}) {
  if (typeof fireworks?.enter !== 'function' || typeof fireworks?.exit !== 'function' ||
      (typeof fireworks.setTime !== 'function' && typeof fireworks.update !== 'function')) {
    throw new TypeError('Rooftop show needs fireworks.enter, setTime/update, and exit.');
  }
  if (typeof finale?.show !== 'function' || typeof finale?.hide !== 'function') {
    throw new TypeError('Rooftop show needs finale.show and hide.');
  }
  if (soundtrack != null && (typeof soundtrack.sync !== 'function' || typeof soundtrack.stop !== 'function')) {
    throw new TypeError('Rooftop soundtrack needs sync and stop.');
  }

  let event = null, watching = false, visible = false, disposed = false;
  let armedId = null, renderedId = null, renderedTime = 0, greetingVisible = false;
  let delivered = false, localSequence = 0, lastServerNow = -Infinity, latestSharedStart = -Infinity;
  fireworks.exit({ immediate: true }); finale.hide(); soundtrack?.stop();

  function hideFireworks() {
    if (renderedId === null) return;
    renderedId = null; renderedTime = 0; fireworks.exit({ immediate: true });
  }
  function hideGreeting() {
    if (!greetingVisible) return;
    greetingVisible = false; finale.hide();
  }
  function clearEvent() {
    soundtrack?.stop();
    hideFireworks(); hideGreeting(); event = null; armedId = null; delivered = false;
  }
  function render() {
    if (disposed || !event) return;
    const ongoing = event.elapsed >= 0 && event.elapsed < ROOFTOP_SHOW_DURATION;
    if (visible && ongoing) {
      if (renderedId !== event.id) {
        hideFireworks(); fireworks.enter({ elapsed: event.elapsed });
        renderedId = event.id; renderedTime = event.elapsed;
        if (typeof fireworks.setTime === 'function') fireworks.setTime(event.elapsed);
      } else if (renderedTime !== event.elapsed) {
        if (typeof fireworks.setTime === 'function') fireworks.setTime(event.elapsed);
        else fireworks.update(event.elapsed - renderedTime);
        renderedTime = event.elapsed;
      }
      if (watching) armedId = event.id;
    } else hideFireworks();

    soundtrack?.sync({ id: event.id, elapsed: event.elapsed,
      eligible: visible && watching && armedId === event.id, playing: ongoing });
    if (!visible) hideGreeting();
    if (visible && watching && armedId === event.id && event.elapsed >= ROOFTOP_SHOW_DURATION && !delivered) {
      // Commit before invoking callbacks, so reentrant sync/update cannot finish twice.
      delivered = true; greetingVisible = true;
      finale.show(); onFinish?.({ id: event.id, duration: ROOFTOP_SHOW_DURATION });
    }
  }
  function replaceEvent(next) {
    clearEvent(); event = next; render();
  }

  const api = {
    get state() {
      return Object.freeze({
        id: event?.id ?? null, mode: event?.mode ?? null, watching, visible,
        elapsed: event ? Math.min(ROOFTOP_SHOW_DURATION, Math.max(0, event.elapsed)) : 0,
        timelineElapsed: event?.elapsed ?? 0,
        duration: ROOFTOP_SHOW_DURATION, finished: !!event && event.elapsed >= ROOFTOP_SHOW_DURATION,
        armed: !!event && armedId === event.id, greetingVisible, disposed,
      });
    },
    setVisible(value) {
      if (disposed) return false;
      if (visible && !value) soundtrack?.stop();
      visible = !!value;
      if (!visible) { hideFireworks(); hideGreeting(); }
      else render();
      return true;
    },
    watch() {
      if (disposed) return false;
      watching = true; render(); return true;
    },
    unwatch() {
      if (disposed) return false;
      soundtrack?.stop();
      watching = false; armedId = null; hideGreeting(); return true;
    },
    startLocal() {
      if (disposed) return false;
      watching = true;
      // Returning to the seat during a display continues the same sky.
      if (event && event.elapsed < ROOFTOP_SHOW_DURATION) { render(); return event.id; }
      const id = `local-${++localSequence}`;
      replaceEvent({ id, mode: 'local', elapsed: 0 }); return id;
    },
    sync(show, serverNow) {
      if (disposed || !Number.isFinite(serverNow) || serverNow < 0 || serverNow < lastServerNow) return false;
      if (show !== null && (!show || typeof show.id !== 'string' || !show.id.length || show.id.length > 128 ||
          !Number.isFinite(show.startAt) || show.startAt < 0 || (show.duration ?? ROOFTOP_SHOW_DURATION) !== ROOFTOP_SHOW_DURATION)) return false;
      if (show && show.startAt < latestSharedStart) return false;
      if (show && event?.mode === 'shared' && event.id === show.id && event.startAt !== show.startAt) return false;
      lastServerNow = serverNow;
      if (show === null) { clearEvent(); return true; }
      latestSharedStart = show.startAt;
      const elapsed = (serverNow - show.startAt) / 1000;
      if (event?.mode === 'shared' && event.id === show.id) {
        // A delayed response may correct us forward, never rewind/replay a burst.
        event.elapsed = Math.max(event.elapsed, elapsed); render();
      } else replaceEvent({ id: show.id, mode: 'shared', startAt: show.startAt, elapsed });
      return true;
    },
    update(dt) {
      if (disposed || !event || !Number.isFinite(dt) || dt < 0) return;
      const elapsed = event.elapsed + dt;
      // Addition such as 20 + 23.999 + .001 can land one ULP below 44.
      // Absorb arithmetic round-off only, not a visible fraction of a second.
      event.elapsed = Math.abs(elapsed - ROOFTOP_SHOW_DURATION) <= Number.EPSILON * ROOFTOP_SHOW_DURATION * 16
        ? ROOFTOP_SHOW_DURATION : elapsed;
      render();
    },
    exit() {
      if (disposed) return;
      clearEvent(); watching = false; visible = false;
      lastServerNow = latestSharedStart = -Infinity;
    },
    dispose() {
      if (disposed) return;
      api.exit(); disposed = true;
    },
  };
  return api;
}
