import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import sharp from 'sharp';
import { TREE_PHOTOS } from '../src/tree-photo-data.js';

export const MAX_TREE_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_TREE_PHOTO_EDGE = 1600;
const requirePhoto = (condition, message) => {
  if (!condition) throw new Error(`treePhotos: ${message}`);
};

/** Check full, metadata-free WebP images before creating offline data URLs. */
export async function inspectTreePhotos(publicDir, photos = TREE_PHOTOS) {
  requirePhoto(Array.isArray(photos), 'expected a photo array.');
  const ids = new Set(), paths = new Set();
  const publicRoot = await realpath(publicDir);
  const photoRoot = resolve(publicRoot, 'photos');
  const inspected = [];
  for (const photo of photos) {
    requirePhoto(photo && typeof photo === 'object', 'expected a photo entry.');
    const { id, src, width, height, alt } = photo;
    requirePhoto(typeof id === 'string' && id.length > 0 && !ids.has(id), 'photo IDs must be nonempty and unique.');
    requirePhoto(typeof src === 'string' && /^photos\/[a-z0-9-]+\.webp$/.test(src) && !paths.has(src), 'photo paths must be unique local WebP files in public/photos/.');
    requirePhoto(Number.isInteger(width) && width > 0 && width <= MAX_TREE_PHOTO_EDGE && Number.isInteger(height) && height > 0 && height <= MAX_TREE_PHOTO_EDGE, `${src}: dimensions must be positive integers no larger than ${MAX_TREE_PHOTO_EDGE}.`);
    requirePhoto(typeof alt === 'string' && alt.trim().length > 0, `${src}: descriptive alternative text is required.`);
    ids.add(id); paths.add(src);
    const file = await realpath(resolve(publicRoot, src));
    const local = relative(photoRoot, file);
    requirePhoto(local && !isAbsolute(local) && local !== '..' && !local.startsWith(`..${sep}`), `${src}: file must stay inside public/photos/, including symlink targets.`);
    const info = await stat(file);
    requirePhoto(info.isFile() && info.size > 0 && info.size <= MAX_TREE_PHOTO_BYTES, `${src}: expected a nonempty image no larger than 2 MiB.`);
    const bytes = await readFile(file);
    requirePhoto(bytes.length > 0 && bytes.length <= MAX_TREE_PHOTO_BYTES, `${src}: image size changed or exceeds 2 MiB.`);
    const metadata = await sharp(bytes, { failOn: 'warning' }).metadata();
    requirePhoto(metadata.format === 'webp' && metadata.width === width && metadata.height === height && (metadata.pages ?? 1) === 1, `${src}: declared size must match a still WebP image.`);
    requirePhoto(!metadata.exif && !metadata.iptc && !metadata.xmp, `${src}: private image metadata must be removed.`);
    // Metadata alone can accept a truncated payload; decode all pixels as well.
    await sharp(bytes, { failOn: 'warning' }).raw().toBuffer();
    inspected.push({ photo, path: src, file, mime: 'image/webp', bytes });
  }
  return inspected;
}

/** Keys match TREE_PHOTOS.src; callers resolve through __GIFT_ASSETS__. */
export async function embedTreePhotos(publicDir, photos = TREE_PHOTOS) {
  const inspected = await inspectTreePhotos(publicDir, photos);
  return Object.fromEntries(inspected.map(({ path, mime, bytes }) => [path, `data:${mime};base64,${bytes.toString('base64')}`]));
}

export async function checkTreePhotoPackaging(publicDir, gameHtml, photos = TREE_PHOTOS) {
  for (const { path, mime, bytes } of await inspectTreePhotos(publicDir, photos)) {
    requirePhoto(gameHtml.includes(`data:${mime};base64,${bytes.toString('base64')}`), `開始遊玩.html: missing or altered embedded ${path}`);
  }
}
