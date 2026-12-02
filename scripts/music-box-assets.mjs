import { inspectFinaleAudio, validateFinaleMusic } from './finale-audio.mjs';

export const MAX_MUSIC_BOX_TRACKS = 12;
const fail = message => { throw new Error(`musicBox: ${message}`); };
const requireValue = (condition, message) => { if (!condition) fail(message); };

function trackError(index, error) {
  fail(`tracks[${index}]: ${error.message.replace(/^finaleMusic: /, '')}`);
}

function label(value, key, index, optional = false) {
  if (value === undefined && optional) return '';
  requireValue(typeof value === 'string' && (optional || value.trim()), `tracks[${index}].${key} must be ${optional ? 'a' : 'a nonempty'} string.`);
  requireValue(value.length <= 200 && !/[\x00-\x1f\x7f]/.test(value), `tracks[${index}].${key} must be at most 200 characters without control characters.`);
  return value.trim();
}

/** Playlist settings describe whole tracks, never clip start/duration values. */
export function validateMusicBox(config) {
  if (config == null) return null;
  requireValue(typeof config === 'object' && !Array.isArray(config), 'expected an object or null.');
  requireValue(Object.keys(config).every(key => ['tracks', 'volume'].includes(key)), 'only tracks and volume are supported.');
  requireValue(Array.isArray(config.tracks) && config.tracks.length >= 1 && config.tracks.length <= MAX_MUSIC_BOX_TRACKS, `tracks must contain between 1 and ${MAX_MUSIC_BOX_TRACKS} entries.`);
  const volume = config.volume ?? .7;
  requireValue(Number.isFinite(volume) && volume >= 0 && volume <= 1, 'volume must be a finite number between 0 and 1.');
  const tracks = config.tracks.map((track, index) => {
    requireValue(track && typeof track === 'object' && !Array.isArray(track), `tracks[${index}] must be an object.`);
    requireValue(Object.keys(track).every(key => ['url', 'title', 'artist'].includes(key)), `tracks[${index}] only supports url, title and artist.`);
    let url;
    try { ({ url } = validateFinaleMusic({ url: track.url, start: 0, duration: 60 })); }
    catch (error) { trackError(index, error); }
    return { url, title: label(track.title, 'title', index), artist: label(track.artist, 'artist', index, true) };
  });
  return { tracks, volume };
}

/** Reuse the local path, symlink, 8 MiB and container checks without decoding or trimming a song. */
export async function inspectMusicBoxAudio(manifest, publicDir) {
  const config = validateMusicBox(manifest?.musicBox);
  if (!config) return null;
  const tracks = [];
  for (const [index, track] of config.tracks.entries()) {
    try {
      const audio = await inspectFinaleAudio({ finaleMusic: { url: track.url, start: 0, duration: 60 } }, publicDir);
      tracks.push({ ...audio, index, title: track.title, artist: track.artist });
    } catch (error) { trackError(index, error); }
  }
  return { config, tracks };
}

/** Missing/null settings stay unchanged; configured songs embed their complete original bytes. */
export async function embedMusicBoxAudio(manifest, publicDir) {
  const playlist = await inspectMusicBoxAudio(manifest, publicDir);
  if (!playlist) return manifest;
  return {
    ...manifest,
    musicBox: {
      volume: playlist.config.volume,
      tracks: playlist.tracks.map(({ mime, bytes, title, artist }) => ({
        url: `data:${mime};base64,${bytes.toString('base64')}`, title, artist,
      })),
    },
  };
}
