// A supplied audio clip shares the game's master gain, so the existing sound
// control applies to both effects and music. Loading never blocks the show.
export function createFinaleMusic({ clip, getContext, getOutput, fetcher = (...args) => fetch(...args),
  page = typeof document === 'undefined' ? null : document, now = () => performance.now(), acquireFocus = () => () => {} } = {}) {
  const configured = !!clip && typeof clip.url === 'string' && clip.url.length > 0;
  const startAtShow = Number.isFinite(clip?.startAtShow) ? Math.max(0, clip.startAtShow) : 0;
  let buffer = null, loading = null, current = null, generation = 0, disposed = false, playedId = null;
  let timeline = null;

  async function preload() {
    if (!configured || disposed) return null;
    if (buffer) return buffer;
    if (loading) return loading;
    loading = Promise.resolve().then(async () => {
      try {
        const context = getContext?.();
        if (!context) return null;
        let bytes;
        if (/^data:audio\/[\w.+-]+;base64,/.test(clip.url)) {
          // Decode embedded assets without fetch, including file:// playback
          // and an offline page whose CSP disallows all network connections.
          const encoded = clip.url.slice(clip.url.indexOf(',') + 1);
          bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0)).buffer;
        } else {
          const response = await fetcher(clip.url);
          if (!response.ok) return null;
          bytes = await response.arrayBuffer();
        }
        const decoded = await context.decodeAudioData(bytes);
        if (!disposed && Number.isFinite(decoded.duration) && decoded.duration > 0) buffer = decoded;
        return buffer;
      } catch { return null; }
      finally { loading = null; }
    });
    return loading;
  }

  function release(record) {
    if (record.released) return;
    record.released = true;
    record.source.onended = null;
    record.source.disconnect(); record.gain.disconnect();
    record.releaseFocus?.();
    if (current === record) current = null;
  }

  function stop({ immediate = false } = {}) {
    generation++;
    timeline = null;
    const record = current; current = null;
    if (!record) return;
    const now = record.context.currentTime;
    const fade = immediate ? 0 : .3;
    if (typeof record.gain.gain.cancelAndHoldAtTime === 'function') record.gain.gain.cancelAndHoldAtTime(now);
    else { record.gain.gain.cancelScheduledValues(now); record.gain.gain.setValueAtTime(record.gain.gain.value, now); }
    record.gain.gain.linearRampToValueAtTime(0, now + fade);
    try { record.source.stop(now + fade); if (immediate) release(record); }
    catch { release(record); }
  }

  async function play(eventId, { elapsed = 0, getElapsed } = {}) {
    if (!configured || disposed || page?.hidden || typeof eventId !== 'string' || !eventId || eventId === playedId) return false;
    const requestedAt = now();
    const savedTimeline = timeline;
    stop();
    timeline = savedTimeline?.id === eventId ? savedTimeline : null;
    playedId = eventId;
    const ticket = generation;
    const decoded = await preload();
    if (!decoded || disposed || ticket !== generation || page?.hidden) return false;
    const context = getContext?.(), output = getOutput?.();
    if (!context || !output) return false;
    // The landing/seat interaction unlocks Web Audio. A blocked context should
    // fail quietly rather than replay a stale ending on a later random click.
    if (context.state === 'suspended') {
      try { await context.resume(); } catch { return false; }
    }
    if (disposed || ticket !== generation || page?.hidden || context.state !== 'running') return false;
    const phase = typeof getElapsed === 'function' ? getElapsed() : elapsed + Math.max(0, now() - requestedAt) / 1000;
    if (!Number.isFinite(phase) || phase < 0) return false;
    const clipStart = Number.isFinite(clip.start) ? Math.max(0, clip.start) : 0;
    const requested = Number.isFinite(clip.duration) ? Math.min(60, clip.duration) : 18;
    const start = clipStart + phase;
    const duration = Math.min(requested, decoded.duration - clipStart) - phase;
    if (!(duration > 0)) return false;
    const volume = Number.isFinite(clip.volume) ? Math.min(1, Math.max(0, clip.volume)) : .65;
    const source = context.createBufferSource(), gain = context.createGain();
    const record = { source, gain, context, releaseFocus: null }; current = record;
    source.buffer = decoded; source.loop = false;
    source.connect(gain); gain.connect(output);
    const audioNow = context.currentTime;
    const fadeIn = Math.min(1.2, duration * .35), fadeOut = Math.min(2.2, duration * .35);
    gain.gain.setValueAtTime(0, audioNow);
    gain.gain.linearRampToValueAtTime(volume, audioNow + fadeIn);
    gain.gain.setValueAtTime(volume, audioNow + duration - fadeOut);
    gain.gain.linearRampToValueAtTime(0, audioNow + duration);
    source.onended = () => release(record);
    try { record.releaseFocus = acquireFocus(); source.start(audioNow, start, duration); }
    catch { release(record); return false; }
    return true;
  }

  function sync({ id, elapsed, eligible, playing } = {}) {
    if (!configured || disposed) return false;
    if (!eligible || page?.hidden) { stop(); return false; }
    if (typeof id !== 'string' || !id || !Number.isFinite(elapsed) || elapsed < 0) return false;
    if (!timeline || timeline.id !== id) {
      stop();
      // Only an in-progress display can start or resume a listening session.
      // Its existing source is then allowed to finish beyond the fireworks.
      if (!playing) return false;
      timeline = { id, elapsed, stamp: now() };
      playedId = null;
    } else {
      timeline.elapsed = Math.max(timeline.elapsed, elapsed);
      timeline.stamp = now();
    }
    if (playedId === id) return true;
    // Track the shared show before the song's cue, without claiming audio focus
    // or scheduling a source that could survive leaving the seat or room.
    if (timeline.elapsed < startAtShow) return true;
    const session = timeline;
    void play(id, { getElapsed: () => session.elapsed - startAtShow + Math.max(0, now() - session.stamp) / 1000 });
    return true;
  }

  const onVisibility = () => { if (page?.hidden) stop({ immediate: true }); };
  page?.addEventListener?.('visibilitychange', onVisibility);
  return {
    preload, play, sync, stop,
    get state() { return { configured, loaded: !!buffer, playing: !!current, playedId, disposed }; },
    dispose() {
      if (disposed) return;
      stop({ immediate: true }); disposed = true; buffer = null;
      page?.removeEventListener?.('visibilitychange', onVisibility);
    },
  };
}
