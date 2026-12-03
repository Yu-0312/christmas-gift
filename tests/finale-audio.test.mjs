import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { validateFinaleMusic, inspectFinaleAudio, embedFinaleAudio, MAX_FINALE_AUDIO_BYTES } from '../scripts/finale-audio.mjs';
import { checkFinaleAudioPackaging, checkOfflineHtml } from '../scripts/check-release.mjs';
import { createLocalServer } from '../server/local.mjs';

// Handwritten container/header bytes, not song recordings. The packaging
// validator checks signatures and byte preservation, never audio decoding.
const mp3 = Buffer.from([255, 251, 144, 100, 0, 0, 0, 0]);
const id3 = Buffer.concat([Buffer.from([73,68,51,4,0,0,0,0,0,0]), mp3]);
const m4a = Buffer.alloc(24); m4a.writeUInt32BE(24); m4a.write('ftyp',4); m4a.write('M4A ',8); m4a.write('isom',16); m4a.write('mp42',20);
const ogg = Buffer.alloc(47); ogg.write('OggS'); ogg[26]=1; ogg[27]=19; ogg.write('OpusHead',28);
const wav = Buffer.alloc(48); wav.write('RIFF'); wav.writeUInt32LE(40,4); wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22); wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(4,40);
const fixtures = { mp3, m4a, ogg, wav };

async function directory(t) {
  const root = await mkdtemp(resolve(tmpdir(), 'gift-finale-audio-')), publicDir = resolve(root,'public');
  await mkdir(resolve(publicDir,'audio'),{recursive:true});
  t.after(()=>rm(root,{recursive:true,force:true}));
  return { root, publicDir };
}

test('missing or null finale music leaves the manifest unchanged without any resource access', async () => {
  for (const manifest of [{ models:{} }, { finaleMusic:null, models:{} }]) {
    assert.equal(await inspectFinaleAudio(manifest, '/path/that/does/not/exist'), null);
    assert.equal(await embedFinaleAudio(manifest, '/path/that/does/not/exist'), manifest);
    await checkFinaleAudioPackaging(manifest, '/path/that/does/not/exist', '<script>0</script>');
  }
});

test('four local audio formats embed exact bytes and clip settings without mutating the source', async t => {
  const {publicDir}=await directory(t), mimes={mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',wav:'audio/wav'};
  for(const [extension,bytes] of Object.entries(fixtures)) {
    const url=`audio/fixture.${extension}`; await writeFile(resolve(publicDir,url),bytes);
    const original={models:{},finaleMusic:{url,start:12.5,startAtShow:28,duration:18,volume:.65}};
    const embedded=await embedFinaleAudio(original,publicDir),expected=`data:${mimes[extension]};base64,${bytes.toString('base64')}`;
    assert.deepEqual(embedded.finaleMusic,{url:expected,start:12.5,startAtShow:28,duration:18,volume:.65});
    assert.equal(original.finaleMusic.url,url);
    assert.notEqual(embedded,original);assert.equal((await inspectFinaleAudio(original,publicDir)).mime,mimes[extension]);
    await checkFinaleAudioPackaging(original,publicDir,`<script>const manifest=${JSON.stringify(embedded)}</script>`);
    await assert.rejects(checkFinaleAudioPackaging(original,publicDir,'<script>0</script>'),/missing or altered embedded/);
    await assert.rejects(checkFinaleAudioPackaging(original,publicDir,expected.slice(0,-4)),/missing or altered embedded/);
  }
  await writeFile(resolve(publicDir,'audio/id3.mp3'),id3);
  assert.equal((await inspectFinaleAudio({finaleMusic:{url:'audio/id3.mp3'}},publicDir)).bytes.length,id3.length);
});

test('clip defaults and boundaries are explicit; malformed settings fail instead of disappearing', () => {
  const url='audio/fixture.mp3';
  assert.deepEqual(validateFinaleMusic({url}),{url,start:0,duration:18,volume:.65});
  assert.deepEqual(validateFinaleMusic({url,start:0,duration:60,volume:0}),{url,start:0,duration:60,volume:0});
  for (const startAtShow of [-1, Infinity, NaN, '28', null]) assert.throws(() => validateFinaleMusic({url,startAtShow}), /startAtShow/);
  assert.equal(validateFinaleMusic({url,startAtShow:0}).startAtShow,0);
  for(const config of [[],false,'audio/a.mp3',{}, {url,start:-1},{url,start:Infinity},{url,start:'0'},{url,duration:0},{url,duration:61},{url,duration:NaN},{url,volume:-.1},{url,volume:1.1},{url,volume:'1'},{url,unknown:true}]) {
    assert.throws(()=>validateFinaleMusic(config),/finaleMusic/);
  }
});

test('remote URLs, absolute paths, traversal and encoded escape attempts are rejected', () => {
  for(const url of ['https://example.invalid/a.mp3','//example.invalid/a.mp3','data:audio/mp3;base64,AAAA','/audio/a.mp3','../audio/a.mp3','audio/../outside.mp3','audio/%2e%2e/outside.mp3','audio%2f..%2foutside.mp3','audio/%252e%252e/a.mp3','audio\\a.mp3','audio/a.mp3?x=1','audio/a.mp3#x','audio/a\0.mp3','audio/a.exe']) {
    assert.throws(()=>validateFinaleMusic({url}),/finaleMusic/,url);
  }
  assert.equal(validateFinaleMusic({url:'audio/聖誕%20片段.mp3'}).url,'audio/聖誕 片段.mp3');
});

test('missing, empty, oversized and mislabeled files produce useful build errors', async t => {
  const {publicDir}=await directory(t),inspect=url=>inspectFinaleAudio({finaleMusic:{url}},publicDir);
  await assert.rejects(inspect('audio/missing.mp3'),/missing.*public\/audio\/missing\.mp3/);
  await writeFile(resolve(publicDir,'audio/empty.mp3'),Buffer.alloc(0));await assert.rejects(inspect('audio/empty.mp3'),/empty/);
  await writeFile(resolve(publicDir,'audio/oversized.mp3'),Buffer.alloc(MAX_FINALE_AUDIO_BYTES+1));await assert.rejects(inspect('audio/oversized.mp3'),/exceeds 8 MiB/);
  for(const extension of Object.keys(fixtures)) {
    await writeFile(resolve(publicDir,`audio/error.${extension}`),Buffer.from('<html>download failed</html>'));
    await assert.rejects(inspect(`audio/error.${extension}`),/header\/signature/);
  }
  await writeFile(resolve(publicDir,'audio/truncated.mp3'),Buffer.from([73,68,51,4,0,0,0,0,1,0]));
  await assert.rejects(inspect('audio/truncated.mp3'),/header\/signature/);
  await mkdir(resolve(publicDir,'audio/folder.wav'));await assert.rejects(inspect('audio/folder.wav'),/regular audio file/);
});

test('symlinks cannot move a declared file or the audio directory outside public/audio', async t => {
  const {root,publicDir}=await directory(t);
  await writeFile(resolve(root,'outside.mp3'),mp3); await writeFile(resolve(publicDir,'outside.mp3'),mp3);
  await symlink(resolve(root,'outside.mp3'),resolve(publicDir,'audio/external.mp3'));
  await symlink(resolve(publicDir,'outside.mp3'),resolve(publicDir,'audio/sibling.mp3'));
  for(const name of ['external','sibling'])await assert.rejects(inspectFinaleAudio({finaleMusic:{url:`audio/${name}.mp3`}},publicDir),/symlink leaves public\/audio/);
  const otherPublic=resolve(root,'other-public');await mkdir(otherPublic);await symlink(publicDir,resolve(otherPublic,'audio'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(inspectFinaleAudio({finaleMusic:{url:'audio/outside.mp3'}},otherPublic),/symlink leaves public\/audio/);
});

test('offline audit rejects unresolved audio URL consumers, while accepting embedded audio', () => {
  assert.throws(()=>checkOfflineHtml('fixture','<script>new Audio("audio/a.mp3")</script>'),/unresolved JavaScript URL/);
  assert.throws(()=>checkOfflineHtml('fixture','<audio src="audio/a.mp3"></audio><script>0</script>'),/unresolved src/);
  checkOfflineHtml('fixture',`<script>new Audio("data:audio/wav;base64,${wav.toString('base64')}")</script>`);
});

test('local hosting serves WAV and M4A with their audio MIME types and unchanged bytes', async t => {
  const {publicDir}=await directory(t);
  for(const extension of ['wav','m4a'])await writeFile(resolve(publicDir,`audio/fixture.${extension}`),fixtures[extension]);
  const server=createLocalServer({directory:publicDir});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    for(const [extension,mime]of [['wav','audio/wav'],['m4a','audio/mp4']]) {
      const response=await fetch(`http://127.0.0.1:${server.address().port}/audio/fixture.${extension}`);
      assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),mime);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),fixtures[extension]);
    }
  } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
