// The effect clips (40-60 MB each) streamed from the server stall whenever the venue network dips, and
// the show stutters. A machine can download the whole package once into the browser's Cache Storage;
// the show then plays every clip from disk, also after a reload or a restart. The package also holds the
// winner cards' artwork and sounds and the folk scene's files (see brand.ts), so nothing waits on the network.
import { EFFECT_IDS, type VideoQuality } from './types';
import { BRAND_CACHE, BRAND_MEDIA } from './brand';

// Part of every /videos and /effects URL, which production serves as immutable: bump it whenever a clip,
// idle loop, poster or tracking file is re-rendered, or projectors keep playing the cached copy.
export const ASSET_V = '15';

const CACHE = 'lottery-clips';

export const clipFiles = (q: VideoQuality) => EFFECT_IDS.flatMap((id) => [`${id}-${q}.mp4`, `${id}-${q}-idle.mp4`]);
export const clipUrl = (file: string) => `/videos/${file}?v=${ASSET_V}`;

/** The idle screen's built-in background, used until the admin uploads another. */
export const DEFAULT_BACKGROUND = clipUrl('effect1-female.jpg');

const hasCache = () => typeof window !== 'undefined' && 'caches' in window;

// the stored copy of a clip, or null
export async function storedClip(file: string): Promise<Blob | null> {
  if (!hasCache()) return null;
  try {
    const hit = await (await caches.open(CACHE)).match(clipUrl(file));
    return hit ? await hit.blob() : null;
  } catch {
    return null;
  }
}

// Download a whole clip when the selected file is absent from the stored package.
export async function downloadClip(file: string, signal: AbortSignal): Promise<Blob> {
  const r = await fetch(clipUrl(file), { signal });
  if (!r.ok) throw new Error(`clip ${r.status}`);
  return r.blob();
}

// The package is the clips of one quality plus every /brand file (card artwork, card sounds, the folk scene's
// films and sounds), which both qualities share.
type Item = { cache: Cache; url: string; type: string };
async function packageItems(q: VideoQuality): Promise<Item[]> {
  const [clips, brand] = await Promise.all([caches.open(CACHE), caches.open(BRAND_CACHE)]);
  return [
    ...clipFiles(q).map((f) => ({ cache: clips, url: clipUrl(f), type: 'video/mp4' })),
    ...BRAND_MEDIA.map((path) => ({ cache: brand, url: path, type: '' })),
  ];
}

// A /brand file the server does not have (a scene still being made) is left out of the package; the show then
// asks the network for it, as it does without a package. Clips are always part of it.
const absent = async (item: Item, signal?: AbortSignal) =>
  !item.type && (await fetch(item.url, { method: 'HEAD', signal }).then((r) => r.status === 404, () => false));

// stored / total count every file; videos counts the stored clips alone
export type PackageStatus = { stored: number; total: number; bytes: number; videos: number };

export async function packageStatus(q: VideoQuality): Promise<PackageStatus> {
  if (!hasCache()) return { stored: 0, total: clipFiles(q).length + BRAND_MEDIA.length, bytes: 0, videos: 0 };
  let stored = 0, total = 0, bytes = 0, videos = 0;
  for (const item of await packageItems(q)) {
    const hit = await item.cache.match(item.url);
    if (!hit && await absent(item)) continue;
    total++;
    if (!hit) continue;
    stored++;
    if (item.type) videos++;
    bytes += Number(hit.headers.get('Content-Length')) || 0;
  }
  return { stored, total, bytes, videos };
}

// download every file not stored yet; onProgress(done bytes, total bytes)
export async function downloadPackage(q: VideoQuality, onProgress: (done: number, total: number) => void, signal?: AbortSignal) {
  if (!hasCache()) throw new Error('Trình duyệt này không lưu được video (cần HTTPS).');
  // ask the browser not to clear the package when disk space runs low
  void navigator.storage?.persist?.().catch(() => false);
  const cache = await caches.open(CACHE);
  // drop copies of an older ASSET_V
  for (const req of await cache.keys()) if (!req.url.includes(`?v=${ASSET_V}`)) await cache.delete(req);
  const missing: Item[] = [];
  for (const item of await packageItems(q)) {
    if (!(await item.cache.match(item.url)) && !(await absent(item, signal))) missing.push(item);
  }
  // sizes first, so the progress bar covers the whole package
  const sizes = await Promise.all(missing.map(async (item) => {
    const r = await fetch(item.url, { headers: { Range: 'bytes=0-0' }, signal });
    return Number((r.headers.get('Content-Range') || '').split('/')[1]) || Number(r.headers.get('Content-Length')) || 0;
  }));
  const total = sizes.reduce((a, b) => a + b, 0);
  let done = 0;
  onProgress(0, total);
  for (const item of missing) {
    const r = await fetch(item.url, { signal });
    const name = item.url.split('/').pop()?.split('?')[0];
    if (!r.ok || !r.body) throw new Error(`Không tải được ${name}.`);
    const type = item.type || r.headers.get('Content-Type') || 'application/octet-stream';
    const reader = r.body.getReader(), parts: BlobPart[] = [];
    let size = 0;
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      parts.push(value);
      size += value.byteLength;
      done += value.byteLength;
      onProgress(done, Math.max(total, done));
    }
    await item.cache.put(item.url, new Response(new Blob(parts, { type }), { headers: { 'Content-Type': type, 'Content-Length': String(size) } }));
  }
}

// Removes the clips of one quality; the shared /brand files go too once no quality keeps any clip.
export async function clearPackage(q: VideoQuality) {
  if (!hasCache()) return;
  const cache = await caches.open(CACHE);
  await Promise.all(clipFiles(q).map((file) => cache.delete(clipUrl(file))));
  if ((await cache.keys()).length) return;
  const brand = await caches.open(BRAND_CACHE);
  await Promise.all(BRAND_MEDIA.map((path) => brand.delete(path)));
}
