import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { validateMusicBox, inspectMusicBoxAudio, embedMusicBoxAudio, MAX_MUSIC_BOX_TRACKS } from '../scripts/music-box-assets.mjs';
import { MAX_FINALE_AUDIO_BYTES } from '../scripts/finale-audio.mjs';
import { checkMusicBoxAudioPackaging } from '../scripts/check-release.mjs';

// Synthetic Layer III headers and arbitrary payloads; no song recordings.
const mp3 = Buffer.from([255,251,144,100,0,1,2,3]);
const track = index => ({url:`audio/music-box/track-${index}.mp3`,title:`Track ${index}`,artist:'Fixture'});
async function directory(t) {
  const root=await mkdtemp(resolve(tmpdir(),'gift-playlist-')),publicDir=resolve(root,'public');
  await mkdir(resolve(publicDir,'audio/music-box'),{recursive:true});
  t.after(()=>rm(root,{recursive:true,force:true}));
  return {root,publicDir};
}

test('absent and null playlists need no resource access and preserve their manifests',async()=>{
  for(const manifest of [{models:{}},{musicBox:null,finaleMusic:null}]) {
    assert.equal(validateMusicBox(manifest.musicBox),null);
    assert.equal(await inspectMusicBoxAudio(manifest,'/does/not/exist'),null);
    assert.equal(await embedMusicBoxAudio(manifest,'/does/not/exist'),manifest);
    await checkMusicBoxAudioPackaging(manifest,'/does/not/exist','<script>0</script>');
  }
});

test('complete tracks embed in order with metadata, support a fourth song, and leave the finale untouched',async t=>{
  const {publicDir}=await directory(t),tracks=Array.from({length:4},(_,i)=>track(i));
  const payloads=tracks.map((_,i)=>Buffer.concat([mp3,Buffer.alloc(1024+i,65+i)]));
  for(const [i,item]of tracks.entries())await writeFile(resolve(publicDir,item.url),payloads[i]);
  const finaleMusic={url:'data:audio/mpeg;base64,untouched',duration:52.3};
  const manifest={models:{},finaleMusic,musicBox:{tracks,volume:.7}},before=structuredClone(manifest);
  const embedded=await embedMusicBoxAudio(manifest,publicDir),inspected=await inspectMusicBoxAudio(manifest,publicDir);
  assert.deepEqual(manifest,before);assert.notEqual(embedded,manifest);assert.equal(embedded.finaleMusic,finaleMusic);
  assert.equal(inspected.tracks.length,4);assert.equal(embedded.musicBox.volume,.7);
  for(const [i,item]of embedded.musicBox.tracks.entries()) {
    assert.deepEqual(item,{...tracks[i],url:`data:audio/mpeg;base64,${payloads[i].toString('base64')}`});
    assert.deepEqual(inspected.tracks[i].bytes,payloads[i]);
    assert.ok(!('duration'in item)&&!('start'in item),'no 60-second inspection setting leaks into playback');
  }
  const html=JSON.stringify(embedded);await checkMusicBoxAudioPackaging(manifest,publicDir,html);
  for(const [i,item]of embedded.musicBox.tracks.entries()) {
    await assert.rejects(checkMusicBoxAudioPackaging(manifest,publicDir,html.replace(item.url,item.url.slice(0,-8))),new RegExp(`tracks\\[${i}\\]`));
  }
});

test('playlist count and label/volume bounds are explicit and malformed settings fail',()=>{
  assert.deepEqual(validateMusicBox({tracks:[{url:'audio/song.mp3',title:' Song '}]}),{tracks:[{url:'audio/song.mp3',title:'Song',artist:''}],volume:.7});
  assert.equal(validateMusicBox({tracks:Array.from({length:MAX_MUSIC_BOX_TRACKS},(_,i)=>track(i)),volume:0}).tracks.length,12);
  for(const config of [false,[],{}, {tracks:[]},{tracks:Array.from({length:13},(_,i)=>track(i))},{tracks:[track(0)],volume:Infinity},{tracks:[track(0)],volume:'0.7'},{tracks:[track(0)],volume:-.1},{tracks:[track(0)],volume:1.1},{tracks:[track(0)],repeat:true}]) {
    assert.throws(()=>validateMusicBox(config),/musicBox/);
  }
  for(const bad of [null,[],{...track(0),title:''},{...track(0),title:1},{...track(0),title:'a'.repeat(201)},{...track(0),artist:'bad\nlabel'},{...track(0),artist:null},{...track(0),duration:60},{...track(0),start:10}]) {
    assert.throws(()=>validateMusicBox({tracks:[bad]}),/musicBox/);
  }
});

test('local URL validation rejects remote media and every path escape before reading files',()=>{
  for(const url of ['https://example.invalid/a.mp3','//example.invalid/a.mp3','data:audio/mpeg;base64,AAAA','/audio/a.mp3','audio/../outside.mp3','audio/%2e%2e/outside.mp3','audio/%252e%252e/a.mp3','audio\\a.mp3','audio/a.mp3?x=1','audio/a.mp3#x','audio/a.exe']) {
    assert.throws(()=>validateMusicBox({tracks:[{...track(0),url}]}),/musicBox: tracks\[0\]/);
  }
  assert.equal(validateMusicBox({tracks:[{...track(0),url:'audio/music-box/聖誕%20歌.mp3'}]}).tracks[0].url,'audio/music-box/聖誕 歌.mp3');
});

test('missing, mislabeled and over-8MiB tracks name the failing playlist entry',async t=>{
  const {publicDir}=await directory(t),inspect=()=>inspectMusicBoxAudio({musicBox:{tracks:[track(0)]}},publicDir);
  await assert.rejects(inspect(),/musicBox: tracks\[0\].*missing/);
  await writeFile(resolve(publicDir,track(0).url),'<html>error</html>');await assert.rejects(inspect(),/tracks\[0\].*header\/signature/);
  await writeFile(resolve(publicDir,track(0).url),Buffer.alloc(MAX_FINALE_AUDIO_BYTES+1));await assert.rejects(inspect(),/tracks\[0\].*exceeds 8 MiB/);
  await writeFile(resolve(publicDir,track(0).url),Buffer.concat([mp3,Buffer.alloc(MAX_FINALE_AUDIO_BYTES-mp3.length)]));
  assert.equal((await inspect()).tracks[0].bytes.length,MAX_FINALE_AUDIO_BYTES,'full-size allowed tracks are preserved without duration-based slicing');
});

test('symlinked songs and music-box directories cannot escape public/audio',async t=>{
  const {root,publicDir}=await directory(t);await writeFile(resolve(root,'outside.mp3'),mp3);
  await symlink(resolve(root,'outside.mp3'),resolve(publicDir,track(0).url));
  await assert.rejects(inspectMusicBoxAudio({musicBox:{tracks:[track(0)]}},publicDir),/tracks\[0\].*symlink leaves public\/audio/);
  await mkdir(resolve(root,'external'));await writeFile(resolve(root,'external/song.mp3'),mp3);
  await symlink(resolve(root,'external'),resolve(publicDir,'audio/external'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(inspectMusicBoxAudio({musicBox:{tracks:[{...track(0),url:'audio/external/song.mp3'}]}},publicDir),/symlink leaves public\/audio/);
});
