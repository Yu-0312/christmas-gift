import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

export const MAX_FINALE_AUDIO_BYTES = 8 * 1024 * 1024;
export const MAX_FINALE_CLIP_SECONDS = 60;
const MIME = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const fail = message => { throw new Error(`finaleMusic: ${message}`); };
const requireAudio = (condition, message) => { if (!condition) fail(message); };

/** Validate public-file configuration. Data URLs are generated only after this check. */
export function validateFinaleMusic(config) {
  if (config == null) return null;
  requireAudio(typeof config === 'object' && !Array.isArray(config), 'expected an object or null.');
  requireAudio(Object.keys(config).every(key => ['url', 'start', 'startAtShow', 'duration', 'volume'].includes(key)), 'only url, start, startAtShow, duration and volume are supported.');
  requireAudio(typeof config.url === 'string' && config.url.trim(), 'url must name a local file in public/audio/.');
  let url;
  try { url = decodeURIComponent(config.url.trim()); } catch { fail('url contains invalid percent encoding.'); }
  requireAudio(!/[\\?#%\x00-\x1f\x7f]/.test(url), 'url must be a plain local audio path without query, fragment, backslash or control characters.');
  const segments = url.split('/');
  requireAudio(segments[0] === 'audio' && segments.length > 1 && segments.every(part => part && part !== '.' && part !== '..'), 'url must stay inside public/audio/; absolute, remote and traversal paths are not allowed.');
  requireAudio(Object.hasOwn(MIME, extname(url).toLowerCase()), 'supported file extensions are .mp3, .m4a, .ogg and .wav.');
  const start = config.start ?? 0, duration = config.duration ?? 18, volume = config.volume ?? .65;
  requireAudio(Number.isFinite(start) && start >= 0, 'start must be a finite number of seconds greater than or equal to 0.');
  requireAudio(Number.isFinite(duration) && duration > 0 && duration <= MAX_FINALE_CLIP_SECONDS, `duration must be greater than 0 and at most ${MAX_FINALE_CLIP_SECONDS} seconds.`);
  requireAudio(Number.isFinite(volume) && volume >= 0 && volume <= 1, 'volume must be a finite number between 0 and 1.');
  if (config.startAtShow !== undefined) {
    requireAudio(Number.isFinite(config.startAtShow) && config.startAtShow >= 0, 'startAtShow must be a finite number of seconds greater than or equal to 0.');
  }
  return { url, start, duration, volume, ...(config.startAtShow !== undefined ? { startAtShow: config.startAtShow } : {}) };
}

function mp3Signature(bytes) {
  let offset = 0;
  if (bytes.subarray(0, 3).toString('ascii') === 'ID3') {
    if (bytes.length < 10 || ![2, 3, 4].includes(bytes[3]) || bytes.subarray(6, 10).some(b => b > 127)) return false;
    const tagSize = bytes[6] * 2097152 + bytes[7] * 16384 + bytes[8] * 128 + bytes[9];
    offset = 10 + tagSize + (bytes[3] === 4 && (bytes[5] & 16) ? 10 : 0);
    if (offset + 4 > bytes.length) return false;
  }
  // Check for a Layer III frame header; this is not a codec decoder or a
  // promise that the complete file can be played by every browser.
  for (let i = offset; i + 4 <= Math.min(bytes.length, offset + 4096); i++) {
    if (bytes[i] === 255 && (bytes[i + 1] & 224) === 224 && ((bytes[i + 1] >> 3) & 3) !== 1 &&
        ((bytes[i + 1] >> 1) & 3) === 1 && (bytes[i + 2] >> 4) !== 15 && ((bytes[i + 2] >> 2) & 3) !== 3) return true;
  }
  return false;
}

function wavSignature(bytes) {
  if (bytes.length < 12 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return false;
  const end = bytes.readUInt32LE(4) + 8;
  if (end > bytes.length || end < 12) return false;
  let format = false, data = false;
  for (let offset = 12; offset + 8 <= end;) {
    const kind = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4);
    if (offset + 8 + size > end) return false;
    if (kind === 'fmt ' && size >= 16) format = true;
    if (kind === 'data' && size > 0) data = true;
    offset += 8 + size + (size % 2);
  }
  return format && data;
}

/** Minimal container/header checks only; no copyrighted fixture or decoder is needed. */
export function inspectFinaleAudioHeader(bytes, extension) {
  bytes = Buffer.from(bytes);
  let valid = false;
  if (extension === '.mp3') valid = mp3Signature(bytes);
  else if (extension === '.m4a' && bytes.length >= 16) {
    const size = bytes.readUInt32BE(0);
    valid = size >= 16 && size <= bytes.length && bytes.toString('ascii', 4, 8) === 'ftyp';
  } else if (extension === '.ogg' && bytes.length >= 28 && bytes.toString('ascii', 0, 4) === 'OggS' && bytes[4] === 0) {
    const segments = bytes[26], header = 27 + segments;
    if (segments > 0 && header <= bytes.length) {
      const bodySize = bytes.subarray(27, header).reduce((sum, byte) => sum + byte, 0);
      valid = bodySize > 0 && header + bodySize <= bytes.length;
    }
  } else if (extension === '.wav') valid = wavSignature(bytes);
  requireAudio(valid, `file header/signature does not match ${extension}. Supply an actual audio file, not a renamed download or HTML error page.`);
  return MIME[extension];
}

/** Resolve a regular file physically contained in public/audio, including symlink targets. */
export async function inspectFinaleAudio(manifest, publicDir) {
  const config = validateFinaleMusic(manifest?.finaleMusic);
  if (!config) return null;
  let file, publicRoot;
  try { publicRoot = await realpath(publicDir); file = await realpath(resolve(publicRoot, config.url)); }
  catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') fail(`declared audio file is missing: public/${config.url}`);
    throw error;
  }
  const audioRoot = resolve(publicRoot, 'audio'), local = relative(audioRoot, file);
  requireAudio(local && !isAbsolute(local) && local !== '..' && !local.startsWith(`..${sep}`), `path or symlink leaves public/audio/: ${config.url}`);
  const info = await stat(file);
  requireAudio(info.isFile(), `expected a regular audio file: public/${config.url}`);
  requireAudio(info.size > 0, `audio file is empty: public/${config.url}`);
  requireAudio(info.size <= MAX_FINALE_AUDIO_BYTES, `audio file exceeds 8 MiB: public/${config.url}`);
  const bytes = await readFile(file);
  requireAudio(bytes.length > 0 && bytes.length <= MAX_FINALE_AUDIO_BYTES, `audio file size changed or exceeds 8 MiB: public/${config.url}`);
  const mime = inspectFinaleAudioHeader(bytes, extname(config.url).toLowerCase());
  return { config, path: config.url, file, mime, bytes };
}

/** Missing/null configuration performs no filesystem/network access and stays unchanged. */
export async function embedFinaleAudio(manifest, publicDir) {
  const audio = await inspectFinaleAudio(manifest, publicDir);
  if (!audio) return manifest;
  return { ...manifest, finaleMusic: { ...audio.config, url: `data:${audio.mime};base64,${audio.bytes.toString('base64')}` } };
}
