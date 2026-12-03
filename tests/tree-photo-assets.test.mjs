import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { TREE_PHOTOS } from '../src/tree-photo-data.js';
import { checkOfflineHtml } from '../scripts/check-release.mjs';
import { inspectTreePhotos, embedTreePhotos, checkTreePhotoPackaging } from '../scripts/tree-photo-assets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('all five rooftop photographs decode, preserve the supplied dimensions and embed exact public bytes', async () => {
  const entries = await inspectTreePhotos(join(root, 'public'));
  assert.equal(entries.length, 5);
  assert.deepEqual(entries.map(({ photo }) => [photo.width, photo.height]), [[1062, 1410], [578, 904], [1060, 1402], [1374, 1386], [1158, 1368]]);
  const resources = await embedTreePhotos(join(root, 'public'));
  for (const { path, bytes } of entries) assert.equal(resources[path], `data:image/webp;base64,${bytes.toString('base64')}`);
  const html = `<script>const __GIFT_ASSETS__=${JSON.stringify(resources)};</script>`;
  checkOfflineHtml('photo-fixture.html', html);
  await checkTreePhotoPackaging(join(root, 'public'), html);
  await assert.rejects(checkTreePhotoPackaging(join(root, 'public'), html.replace(resources[TREE_PHOTOS[2].src], 'data:image/webp;base64,truncated')), /missing or altered embedded photos\/tree-memory-03.webp/);
});

test('photo inspection rejects mismatched dimensions, remote/traversal paths, duplicate entries and invalid image data', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gift-tree-photos-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'photos'));
  const source = await readFile(join(root, 'public', TREE_PHOTOS[0].src));
  const target = join(dir, TREE_PHOTOS[0].src);
  await writeFile(target, source);
  await assert.rejects(inspectTreePhotos(dir, [{ ...TREE_PHOTOS[0], height: 100 }]), /declared size must match/);
  for (const src of ['https://example.com/photo.webp', 'photos/../secret.webp', 'photos\\secret.webp']) {
    await assert.rejects(inspectTreePhotos(dir, [{ ...TREE_PHOTOS[0], src }]), /unique local WebP/);
  }
  await assert.rejects(inspectTreePhotos(dir, [TREE_PHOTOS[0], TREE_PHOTOS[0]]), /IDs must be nonempty and unique/);
  await writeFile(target, source.subarray(0, Math.floor(source.length / 2)));
  await assert.rejects(inspectTreePhotos(dir, [TREE_PHOTOS[0]]));
  await writeFile(target, await sharp({ create: { width: 1062, height: 1410, channels: 3, background: '#aabbcc' } }).jpeg().toBuffer());
  await assert.rejects(inspectTreePhotos(dir, [TREE_PHOTOS[0]]), /still WebP/);
});

test('offline checks reject direct photo URLs instead of silently requiring a network connection', () => {
  assert.throws(() => checkOfflineHtml('photo.html', '<script>new Image().src="photos/tree-memory-01.webp";</script>'), /unresolved JavaScript URL/);
  assert.throws(() => checkOfflineHtml('photo.html', '<img src="photos/tree-memory-01.webp"><script>const ready=true;</script>'), /unresolved src resource/);
});
