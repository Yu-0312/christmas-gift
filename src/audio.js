// Web Audio effects and shared output for an optional supplied finale clip.
let ctx = null, master = null, effects = null, verb = null, verbGain = null, ambient = null;
let finaleFocusCount = 0, effectsTarget = 1;
const finaleFocusListeners = new Set();
const FINALE_EFFECTS_GAIN = .25;
export const audio = { muted: false };

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (e) { return null; }
  master = ctx.createGain(); master.gain.value = audio.muted ? 0 : 0.62;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -16; limiter.knee.value = 12; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.25;
  const tame = ctx.createBiquadFilter(); tame.type = 'lowpass'; tame.frequency.value = 9000; // no harsh fizz above 9 kHz
  master.connect(tame); tame.connect(limiter); limiter.connect(ctx.destination);
  // Original ambience, instruments and their reverb share one duckable bus.
  // A supplied song connects directly to master and keeps its own level.
  effects = ctx.createGain(); effectsTarget = finaleFocusCount ? FINALE_EFFECTS_GAIN : 1;
  effects.gain.value = effectsTarget; effects.connect(master);
  // generated impulse reverb
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  verb.buffer = ir;
  verbGain = ctx.createGain(); verbGain.gain.value = 0.32;
  verb.connect(verbGain); verbGain.connect(effects);
  startAmbient();
  return ctx;
}
export function unlockAudio() { ensure(); }
export function setMuted(m) { audio.muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.62, ctx.currentTime, 0.05); }
export function getAudioContext() { return ensure(); }
export function getMasterNode() { ensure(); return master; }
export function getFinaleMusicOutput() { ensure(); return master; }
export function getMusicBoxOutput() { ensure(); return effects; }

function notifyFinaleFocus(listener, active) {
  // A UI subscriber must not strand the acquired focus or interrupt playback.
  try { listener(active); } catch {}
}

export function onFinaleAudioFocus(listener) {
  if (typeof listener !== 'function') throw new TypeError('Finale audio focus listener must be a function');
  finaleFocusListeners.add(listener);
  notifyFinaleFocus(listener, finaleFocusCount > 0);
  return () => finaleFocusListeners.delete(listener);
}

function notifyFinaleFocusChange() {
  for (const listener of [...finaleFocusListeners]) notifyFinaleFocus(listener, finaleFocusCount > 0);
}

function updateFinaleAudioFocus() {
  const target = finaleFocusCount ? FINALE_EFFECTS_GAIN : 1;
  if (!effects || target === effectsTarget) return;
  effectsTarget = target;
  const gain = effects.gain, now = ctx.currentTime;
  if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(now);
  else { gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now); }
  gain.setTargetAtTime(target, now, finaleFocusCount ? .08 : .35);
}

// Acquiring/releasing focus never resumes audio or changes the global mute.
// Multiple overlapping sources retain focus until the last owner releases it.
export function acquireFinaleAudioFocus() {
  finaleFocusCount++; updateFinaleAudioFocus();
  if (finaleFocusCount === 1) notifyFinaleFocusChange();
  let released = false;
  return () => {
    if (released) return;
    released = true; finaleFocusCount--; updateFinaleAudioFocus();
    if (finaleFocusCount === 0) notifyFinaleFocusChange();
  };
}

function out(node, wet = 0.25) {
  node.connect(effects);
  if (wet > 0) { const s = ctx.createGain(); s.gain.value = wet; node.connect(s); s.connect(verb); }
}

let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s;
}

function startAmbient() {
  // very soft ship hum + air
  const g = ctx.createGain(); g.gain.value = 0.0;
  const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 55;
  const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 82.6;
  const og = ctx.createGain(); og.gain.value = 0.05;
  o1.connect(og); o2.connect(og); og.connect(g);
  const n = noise(); n.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
  const ng = ctx.createGain(); ng.gain.value = 0.05;
  n.connect(f); f.connect(ng); ng.connect(g);
  g.connect(effects);
  o1.start(); o2.start(); n.start();
  g.gain.setTargetAtTime(0.5, ctx.currentTime, 2.5);
  ambient = g;
}

function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}

export function sfxStep(vol = 1) {
  // soft, muffled carpet-on-metal footfall — no bright noise
  if (!ensure()) return;
  const t = ctx.currentTime;
  const n = noise(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
  const g = ctx.createGain(); env(g, t, 0.01, 0.045 * vol, 0.1);
  n.connect(f); f.connect(g); out(g, 0.0); n.start(t); n.stop(t + 0.16);
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(80, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
  const og = ctx.createGain(); env(og, t, 0.006, 0.07 * vol, 0.09); o.connect(og); out(og, 0.0); o.start(t); o.stop(t + 0.14);
}

export function sfxPop(pitch = 1, vol = 1) {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(900 * pitch, t); o.frequency.exponentialRampToValueAtTime(280 * pitch, t + 0.09);
  const g = ctx.createGain(); env(g, t, 0.003, 0.3 * vol, 0.12);
  o.connect(g); out(g, 0.2); o.start(t); o.stop(t + 0.2);
  const n = noise(); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000;
  const ng = ctx.createGain(); env(ng, t, 0.002, 0.035 * vol, 0.03); n.connect(f); f.connect(ng); out(ng, 0.1); n.start(t); n.stop(t + 0.06);
}

let bellBudget = 0, bellWindow = 0;
export function sfxBell(freq = 1320, vol = 0.25, delay = 0) {
  if (!ensure()) return;
  const now = ctx.currentTime;
  if (now - bellWindow > 0.25) { bellWindow = now; bellBudget = 0; }
  if (++bellBudget > 6) return; // at most 6 bell voices per 250 ms
  const t = ctx.currentTime + delay;
  [[1, 1], [2.76, 0.4], [5.4, 0.2], [8.93, 0.1]].forEach(([r, a]) => {
    if (freq * r > 16000) return;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * r;
    const g = ctx.createGain(); env(g, t, 0.002, vol * a, 1.4 / Math.sqrt(r));
    o.connect(g); out(g, 0.4); o.start(t); o.stop(t + 2);
  });
}

export function sfxChimeArp(base = 880, vol = 0.12) {
  [0, 4, 7, 12, 16].forEach((s, i) => sfxBell(base * Math.pow(2, s / 12), vol, i * 0.06));
}

// soft, muffled balloon pop (low-passed puff + tiny sparkle) — deliberately quiet
export function sfxBalloonPop() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const n = noise(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.12);
  const g = ctx.createGain(); env(g, t, 0.002, 0.07, 0.13);
  n.connect(f); f.connect(g); out(g, 0.15); n.start(t); n.stop(t + 0.2);
  sfxChimeArp(1568, 0.025);
}

export function sfxBurst() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const n = noise(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.4;
  f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2200, t + 0.18); f.frequency.exponentialRampToValueAtTime(600, t + 0.6);
  const g = ctx.createGain(); env(g, t, 0.03, 0.09, 0.55);
  n.connect(f); f.connect(g); out(g, 0.3); n.start(t); n.stop(t + 0.75);
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.3);
  const og = ctx.createGain(); env(og, t, 0.01, 0.22, 0.32); o.connect(og); out(og, 0.1); o.start(t); o.stop(t + 0.45);
  sfxChimeArp(1046, 0.07);
}

export function sfxHiss(dur = 1.4) {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const n = noise(); n.loop = true; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; f.Q.value = 0.3;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f); f.connect(g); out(g, 0.3); n.start(t); n.stop(t + dur + 0.1);
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(52, t + 0.6);
  const og = ctx.createGain(); env(og, t, 0.02, 0.15, 0.6); o.connect(og); out(og, 0.2); o.start(t); o.stop(t + 0.8);
}

export function sfxSlide(open = true) {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const n = noise(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = open ? 900 : 700; f.Q.value = 1.2;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  n.connect(f); f.connect(g); out(g, 0.1); n.start(t); n.stop(t + 0.4);
  const o = ctx.createOscillator(); o.frequency.value = 180; const og = ctx.createGain(); env(og, t + 0.33, 0.002, 0.12, 0.06);
  o.connect(og); out(og, 0.1); o.start(t + 0.3); o.stop(t + 0.45);
}

export function sfxSoft() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const n = noise(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 450;
  const g = ctx.createGain(); env(g, t, 0.02, 0.06, 0.22);
  n.connect(f); f.connect(g); out(g, 0.05); n.start(t); n.stop(t + 0.35);
}

export function sfxWhoosh(dur = 2.6) {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const n = noise(); n.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
  f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(1800, t + dur * 0.45); f.frequency.exponentialRampToValueAtTime(300, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + dur * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f); f.connect(g); out(g, 0.4); n.start(t); n.stop(t + dur + 0.1);
}

export function sfxWire() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(880, t + 0.18);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
  const g = ctx.createGain(); env(g, t, 0.005, 0.06, 0.25); o.connect(f); f.connect(g); out(g, 0.3); o.start(t); o.stop(t + 0.35);
}

export function sfxFloat(on) {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(on ? 300 : 700, t); o.frequency.exponentialRampToValueAtTime(on ? 700 : 260, t + 0.9);
  const g = ctx.createGain(); env(g, t, 0.1, 0.12, 0.9); o.connect(g); out(g, 0.6); o.start(t); o.stop(t + 1.2);
  sfxChimeArp(on ? 1318 : 660);
}

// ---------- music box (public-domain melody: Jingle Bells chorus, 1857) ----------
const N = { C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880, B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.5, G4: 392 };
const JB = [
  ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', .5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', .5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', .5], ['E5', .5], ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', .5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', .5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', .5], ['E5', .5], ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4],
];
let musicTimer = null, musicGain = null;
function boxNote(f, t, vol = 0.14) {
  [[1, 1], [2, 0.18], [4.02, 0.08]].forEach(([r, a]) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * 2 * r;
    const g = ctx.createGain(); env(g, t, 0.002, vol * a, 1.3);
    o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 1.5);
  });
}
export function musicBox(on) {
  if (!ensure()) return;
  if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; }
  if (musicGain) { const mg = musicGain; mg.gain.setTargetAtTime(0, ctx.currentTime, 0.2); setTimeout(() => mg.disconnect(), 1500); musicGain = null; }
  if (!on) return;
  musicGain = ctx.createGain(); musicGain.gain.value = 1;
  musicGain.connect(effects); const s = ctx.createGain(); s.gain.value = 0.5; musicGain.connect(s); s.connect(verb);
  const beat = 0.26;
  const play = () => {
    let t = ctx.currentTime + 0.05;
    let total = 0;
    for (const [n, d] of JB) {
      boxNote(N[n], t);
      // soft bass every 2 beats
      if (Math.abs((total % 2)) < 0.01) boxNote(N[n] / 4, t, 0.06);
      t += d * beat; total += d;
    }
    musicTimer = setTimeout(play, (total * beat + 1.2) * 1000);
  };
  play();
}
