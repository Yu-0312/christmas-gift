import test from 'node:test';
import assert from 'node:assert/strict';

class Parameter {
  constructor(value = 0) { this.value = value; this.events = []; }
  setValueAtTime(value, time) { this.events.push(['set', value, time]); this.value = value; }
  setTargetAtTime(value, time, constant) { this.events.push(['target', value, time, constant]); this.value = value; }
  linearRampToValueAtTime(value, time) { this.events.push(['linear', value, time]); this.value = value; }
  exponentialRampToValueAtTime(value, time) { this.events.push(['exponential', value, time]); this.value = value; }
  cancelAndHoldAtTime(time) { this.events.push(['hold', time]); }
  cancelScheduledValues(time) { this.events.push(['cancel', time]); }
}
class Node {
  constructor(kind) {
    this.kind = kind; this.connections = []; this.starts = []; this.stops = [];
    for (const key of ['gain','frequency','Q','threshold','knee','ratio','attack','release']) this[key] = new Parameter(key === 'gain' ? 1 : 0);
  }
  connect(other) { this.connections.push(other); return other; }
  disconnect() { this.connections.length = 0; }
  start(...args) { this.starts.push(args); }
  stop(...args) { this.stops.push(args); }
}
let edition = 0;
async function fixture(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis,'window'), timers = new Map(); let timerId = 0;
  class AudioContext {
    constructor() { this.currentTime = 10; this.sampleRate = 8000; this.state = 'running'; this.nodes = []; this.destination = new Node('destination'); this.resumes = 0; }
    node(kind) { const n = new Node(kind); this.nodes.push(n); return n; }
    createGain() { return this.node('gain'); }
    createDynamicsCompressor() { return this.node('compressor'); }
    createBiquadFilter() { return this.node('filter'); }
    createConvolver() { return this.node('convolver'); }
    createBufferSource() { return this.node('source'); }
    createOscillator() { return this.node('oscillator'); }
    createBuffer(channels, length) { const data = Array.from({length:channels},()=>new Float32Array(length)); return {getChannelData:i=>data[i]}; }
    async resume() { this.resumes++; this.state = 'running'; }
  }
  globalThis.window = {AudioContext};
  t.mock.method(globalThis,'setTimeout',(callback,delay)=>{const id=++timerId;timers.set(id,{callback,delay});return id;});
  t.mock.method(globalThis,'clearTimeout',id=>timers.delete(id));
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'window',previous);else delete globalThis.window;});
  const audio = await import(`../src/audio.js?audio-mix=${++edition}`);
  return { audio, AudioContext, timers };
}
function reaches(start, target, excluded, seen = new Set()) {
  if(start === excluded || seen.has(start))return false;
  if(start === target)return true;
  seen.add(start);return start.connections.some(next=>reaches(next,target,excluded,seen));
}
const targets = parameter => parameter.events.filter(([kind])=>kind==='target');

test('all original synth, ambience, music-box and reverb paths pass through the effects bus', async t => {
  const {audio,timers}=await fixture(t), master=audio.getFinaleMusicOutput(), context=audio.getAudioContext();
  const incoming=()=>context.nodes.filter(node=>node.connections.includes(master));
  assert.equal(incoming().length,1); const effects=incoming()[0];assert.equal(effects.gain.value,1);
  for(const name of ['sfxStep','sfxPop','sfxBell','sfxChimeArp','sfxBalloonPop','sfxBurst','sfxHiss','sfxSlide','sfxSoft','sfxWhoosh','sfxWire','sfxFloat']) {
    context.currentTime++;audio[name]();
  }
  audio.musicBox(true);assert.ok(timers.size,'music-box recurrence exists but no real timer is started by this fixture');
  assert.deepEqual(incoming(),[effects],'no effect or reverb return bypasses ducking');
  const sources=context.nodes.filter(node=>['oscillator','source'].includes(node.kind));assert.ok(sources.length>100);
  for(const source of sources) {
    assert.ok(reaches(source,master),`${source.kind} reaches the master`);
    assert.equal(reaches(source,master,effects),false,'every sound path crosses the effects bus exactly once');
  }
  const convolver=context.nodes.find(node=>node.kind==='convolver');assert.ok(reaches(convolver,effects));
  audio.musicBox(false);
});

test('overlapping focus owners duck once and only the final idempotent release restores effects', async t => {
  const {audio}=await fixture(t), master=audio.getFinaleMusicOutput(), context=audio.getAudioContext();
  const effects=context.nodes.find(node=>node.connections.includes(master)), beforeMaster=[...master.gain.events];
  const releaseA=audio.acquireFinaleAudioFocus();assert.equal(effects.gain.value,.25);assert.equal(targets(effects.gain).length,1);
  const releaseB=audio.acquireFinaleAudioFocus();releaseA();releaseA();
  assert.equal(effects.gain.value,.25);assert.equal(targets(effects.gain).length,1,'partial/duplicate release cannot unduck');
  context.currentTime=15;releaseB();assert.deepEqual(targets(effects.gain).at(-1),['target',1,15,.35]);
  const restoredEvents=effects.gain.events.length;releaseB();assert.equal(effects.gain.events.length,restoredEvents);
  context.currentTime=15.1;const releaseC=audio.acquireFinaleAudioFocus();
  assert.deepEqual(effects.gain.events.at(-2),['hold',15.1]);assert.deepEqual(targets(effects.gain).at(-1),['target',.25,15.1,.08]);
  releaseC();assert.deepEqual(master.gain.events,beforeMaster,'focus never resets or automates the master gain');
});

test('the supplied music bypasses effects ducking while master mute still controls both branches', async t => {
  const {audio}=await fixture(t);audio.setMuted(true);
  const master=audio.getFinaleMusicOutput(), context=audio.getAudioContext();assert.equal(master.gain.value,0,'mute before unlock is preserved');
  const effects=context.nodes.find(node=>node.connections.includes(master));
  const song=context.createBufferSource(),volume=context.createGain();volume.gain.value=.65;song.connect(volume);volume.connect(audio.getFinaleMusicOutput());
  assert.ok(reaches(song,master,effects),'song does not enter the effects bus');
  const release=audio.acquireFinaleAudioFocus();assert.equal(effects.gain.value,.25);assert.equal(volume.gain.value,.65);assert.equal(master.gain.value,0);
  audio.setMuted(false);assert.equal(master.gain.value,.62);assert.equal(effects.gain.value,.25);
  audio.setMuted(true);const muteEvents=master.gain.events.length;release();
  assert.equal(master.gain.value,0);assert.equal(master.gain.events.length,muteEvents);assert.equal(effects.gain.value,1);
  assert.equal(audio.getMasterNode(),master,'the legacy accessor remains compatible');
});

test('focus acquired before audio unlock survives unavailable contexts and never resumes on release', async t => {
  const {audio,AudioContext}=await fixture(t);
  window.AudioContext=class {constructor(){throw new Error('not yet available');}};
  const releaseA=audio.acquireFinaleAudioFocus();assert.equal(audio.getFinaleMusicOutput(),null);
  window.AudioContext=AudioContext;
  const master=audio.getFinaleMusicOutput(),context=audio.getAudioContext(),effects=context.nodes.find(node=>node.connections.includes(master));
  assert.equal(effects.gain.value,.25,'newly created bus honours a pending focus owner');
  context.state='suspended';releaseA();assert.equal(context.resumes,0);assert.equal(effects.gain.value,1);
  releaseA();assert.equal(context.resumes,0);
});

test('older AudioParam implementations without cancelAndHoldAtTime fade safely', async t => {
  const {audio}=await fixture(t),master=audio.getFinaleMusicOutput(),context=audio.getAudioContext();
  const effects=context.nodes.find(node=>node.connections.includes(master));effects.gain.cancelAndHoldAtTime=undefined;
  const release=audio.acquireFinaleAudioFocus();
  assert.deepEqual(effects.gain.events.slice(-3),[['cancel',10],['set',1,10],['target',.25,10,.08]]);
  release();assert.deepEqual(effects.gain.events.slice(-3),[['cancel',10],['set',.25,10],['target',1,10,.35]]);
});

test('a complete-song music-box source uses the effects bus and respects master mute',async t=>{
  const {audio}=await fixture(t),effects=audio.getMusicBoxOutput(),master=audio.getFinaleMusicOutput(),context=audio.getAudioContext();
  assert.notEqual(effects,master);assert.deepEqual(effects.connections,[master]);
  const song=context.createBufferSource();song.connect(effects);
  assert.ok(reaches(song,master));assert.equal(reaches(song,master,effects),false);
  audio.setMuted(true);const release=audio.acquireFinaleAudioFocus();
  assert.equal(master.gain.value,0);assert.equal(effects.gain.value,.25);
  release();assert.equal(master.gain.value,0);assert.equal(effects.gain.value,1);
});

test('focus subscriptions immediately report state, notify only first/last ownership changes, and unsubscribe',async t=>{
  const {audio}=await fixture(t),eventsA=[],eventsB=[];let constructions=0;
  window.AudioContext=class {constructor(){constructions++;throw new Error('must not unlock');}};
  const unsubscribeA=audio.onFinaleAudioFocus(value=>eventsA.push(value));assert.deepEqual(eventsA,[false]);
  const releaseA=audio.acquireFinaleAudioFocus(),releaseB=audio.acquireFinaleAudioFocus();
  assert.deepEqual(eventsA,[false,true]);
  const unsubscribeB=audio.onFinaleAudioFocus(value=>eventsB.push(value));assert.deepEqual(eventsB,[true]);
  releaseA();releaseA();assert.deepEqual(eventsA,[false,true]);assert.deepEqual(eventsB,[true]);
  unsubscribeA();unsubscribeA();releaseB();releaseB();
  assert.deepEqual(eventsA,[false,true]);assert.deepEqual(eventsB,[true,false]);
  unsubscribeB();const releaseC=audio.acquireFinaleAudioFocus();releaseC();
  assert.deepEqual(eventsB,[true,false]);assert.equal(constructions,0,'listeners and focus do not ensure or resume a context');
});

test('one broken focus subscriber cannot strand focus or prevent other listeners from resuming music',async t=>{
  const {audio}=await fixture(t),events=[];
  const off=audio.onFinaleAudioFocus(()=>{throw new Error('subscriber failed');});
  audio.onFinaleAudioFocus(value=>events.push(value));
  const release=audio.acquireFinaleAudioFocus();release();
  assert.deepEqual(events,[false,true,false]);off();
});
