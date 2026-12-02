// Local, complete-song playback. Only this player's sources are ever stopped;
// global mute and the other scene sounds remain owned by audio.js.
export function createMusicBoxPlayer({ tracks = [], volume = .7, getContext, getOutput,
  fetcher = (...args) => fetch(...args), page = typeof document === 'undefined' ? null : document } = {}) {
  tracks = tracks.filter(track => track && typeof track.url === 'string' && track.url && typeof track.title === 'string');
  const listeners = new Set(), cache = new Map();
  let index = 0, offset = 0, status = 'idle', error = null, current = null;
  let wanted = false, suppressed = false, disposed = false, generation = 0;
  const held = () => suppressed || !!page?.hidden;
  const position = () => current ? Math.min(current.buffer.duration, current.offset + Math.max(0, current.context.currentTime - current.startedAt)) : offset;
  const snapshot = () => Object.freeze({ status, index, title: tracks[index]?.title || '', artist: tracks[index]?.artist || '',
    total: tracks.length, error, position: position(), reason: wanted && held() ? (suppressed ? 'finale' : 'background') : null });
  function emit() { const state = snapshot(); for (const listener of listeners) listener(state); }
  function release(record) {
    if (record.released) return;
    record.released = true; record.source.onended = null;
    record.source.disconnect(); record.gain.disconnect();
    record.source.buffer = null;
  }
  function halt(savePosition = true, immediate = false) {
    const record = current;
    if (!record) return;
    if (savePosition) offset = position();
    current = null;
    record.source.onended = () => release(record);
    const time = record.context.currentTime, fade = immediate ? 0 : .06;
    const gain = record.gain.gain;
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(time);
    else { gain.cancelScheduledValues(time); gain.setValueAtTime(gain.value, time); }
    gain.linearRampToValueAtTime(0, time + fade);
    try { record.source.stop(time + fade); if (immediate) release(record); }
    catch { release(record); }
  }
  async function load(trackIndex) {
    const track = tracks[trackIndex], key = track.url;
    if (cache.has(key)) {
      const entry = cache.get(key); cache.delete(key); cache.set(key, entry);
      return entry.promise;
    }
    const entry = {};
    entry.promise = Promise.resolve().then(async () => {
      const context = getContext?.();
      if (!context) throw new Error('audio unavailable');
      let bytes;
      if (/^data:audio\/[\w.+-]+;base64,/.test(key)) {
        bytes = Uint8Array.from(atob(key.slice(key.indexOf(',') + 1)), char => char.charCodeAt(0)).buffer;
      } else {
        const response = await fetcher(key);
        if (!response.ok) throw new Error('audio unavailable');
        bytes = await response.arrayBuffer();
      }
      const buffer = await context.decodeAudioData(bytes);
      if (!Number.isFinite(buffer.duration) || buffer.duration <= 0) throw new Error('invalid audio');
      return buffer;
    }).catch(cause => { if (cache.get(key) === entry) cache.delete(key); throw cause; });
    cache.set(key, entry);
    // No eager decoding of the entire collection. Retain at most two recent
    // songs so large stereo PCM buffers do not accumulate across every loop.
    while (cache.size > 2) cache.delete(cache.keys().next().value);
    return entry.promise;
  }

  async function start({ skipFailures = false } = {}) {
    if (disposed) return false;
    wanted = true; error = null;
    const ticket = ++generation;
    if (!tracks.length) { wanted = false; status = 'error'; error = '還沒有可播放的歌曲'; emit(); return false; }
    if (held()) { status = 'paused'; emit(); return false; }
    status = 'loading'; emit();
    for (let attempt = 0; attempt < (skipFailures ? tracks.length : 1); attempt++) {
      const selected = index;
      try {
        const buffer = await load(selected);
        if (disposed || ticket !== generation || !wanted || held()) return false;
        const context = getContext?.(), output = getOutput?.();
        if (!context || !output) throw new Error('audio unavailable');
        if (context.state === 'suspended') await context.resume();
        if (disposed || ticket !== generation || !wanted || held()) return false;
        if (context.state !== 'running') throw new Error('audio unavailable');
        if (offset >= buffer.duration) offset = 0;
        const source = context.createBufferSource(), gain = context.createGain();
        const record = { source, gain, context, buffer, offset, startedAt: context.currentTime };
        source.buffer = buffer; source.loop = false; source.connect(gain); gain.connect(output);
        const level = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : .7;
        gain.gain.setValueAtTime(0, record.startedAt);
        gain.gain.linearRampToValueAtTime(level, record.startedAt + Math.min(.25, (buffer.duration - offset) / 2));
        source.onended = () => {
          release(record);
          if (current !== record || disposed || ticket !== generation) return;
          current = null; offset = 0;
          if (!wanted) return;
          index = (selected + 1) % tracks.length;
          void start({ skipFailures: true });
        };
        current = record;
        try { source.start(record.startedAt, offset); }
        catch (cause) { current = null; release(record); throw cause; }
        status = 'playing'; emit(); return true;
      } catch {
        if (disposed || ticket !== generation || !wanted || held()) return false;
        if (skipFailures && attempt + 1 < tracks.length) {
          index = (index + 1) % tracks.length; offset = 0; emit();
        } else {
          wanted = false; status = 'error'; error = '這首歌暫時無法播放，點一下再試一次'; emit(); return false;
        }
      }
    }
    return false;
  }

  const api = {
    get state() { return snapshot(); },
    play() {
      if (disposed) return Promise.resolve(false);
      if (wanted && ['playing', 'loading'].includes(status)) return Promise.resolve(true);
      return start();
    },
    pause() {
      if (disposed) return;
      wanted = false; generation++; halt(); status = 'paused'; error = null; emit();
    },
    toggle() { if (wanted) { api.pause(); return Promise.resolve(false); } return api.play(); },
    next() {
      if (disposed || !tracks.length) return Promise.resolve(false);
      generation++; halt(false); offset = 0; index = (index + 1) % tracks.length;
      return start();
    },
    setSuppressed(value) {
      if (disposed || suppressed === !!value) return;
      suppressed = !!value;
      if (suppressed && wanted) { generation++; halt(); status = 'paused'; emit(); }
      else if (!suppressed && wanted && !page?.hidden) void start();
      else emit();
    },
    subscribe(listener) {
      if (typeof listener !== 'function' || disposed) return () => {};
      listeners.add(listener); listener(snapshot()); return () => listeners.delete(listener);
    },
    dispose() {
      if (disposed) return;
      wanted = false; generation++; halt(false, true); disposed = true;
      cache.clear(); listeners.clear(); page?.removeEventListener?.('visibilitychange', onVisibility);
    },
  };
  function onVisibility() {
    if (disposed || !wanted) return;
    if (page?.hidden) { generation++; halt(true, true); status = 'paused'; emit(); }
    else if (!suppressed) void start();
  }
  page?.addEventListener?.('visibilitychange', onVisibility);
  return api;
}
