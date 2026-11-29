// The effect clips (40-60 MB each) streamed from the server stall whenever the venue network dips, and
// the show stutters. A machine can download the whole package once into the browser's Cache Storage;
// the show then plays every clip from disk, also after a reload or a restart.
import { EFFECT_IDS, type VideoQuality } from './types';

// Part of every /videos and /effects URL, which production serves as immutable: bump it whenever a clip,
// idle loop, poster or tracking file is re-rendered, or projectors keep playing the cached copy.
export const ASSET_V = '13';

const CACHE = 'lottery-clips';

export const clipFiles = (q: VideoQuality) => EFFECT_IDS.flatMap((id) => [`${id}-${q}.mp4`, `${id}-${q}-idle.mp4`]);
export const clipUrl = (file: string) => `/videos/${file}?v=${ASSET_V}`;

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

async function store(file: string, blob: Blob) {
  if (!hasCache()) return;
  try {
    await (await caches.open(CACHE)).put(clipUrl(file), new Response(blob, { headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(blob.size) } }));
  } catch { /* storage full or refused: the clip still plays from memory */ }
}

// the clip as a Blob: the stored copy, or downloaded (and stored for next time)
export async function fetchClip(file: string): Promise<Blob> {
  const hit = await storedClip(file);
  if (hit) return hit;
  const r = await fetch(clipUrl(file));
  if (!r.ok) throw new Error(`clip ${r.status}`);
  const blob = await r.blob();
  void store(file, blob);
  return blob;
}

export type PackageStatus = { stored: number; total: number; bytes: number };

export async function packageStatus(q: VideoQuality): Promise<PackageStatus> {
  const files = clipFiles(q);
  if (!hasCache()) return { stored: 0, total: files.length, bytes: 0 };
  const cache = await caches.open(CACHE);
  let stored = 0, bytes = 0;
  for (const f of files) {
    const hit = await cache.match(clipUrl(f));
    if (hit) { stored++; bytes += Number(hit.headers.get('Content-Length')) || 0; }
  }
  return { stored, total: files.length, bytes };
}

// download every clip not stored yet; onProgress(done bytes, total bytes)
export async function downloadPackage(q: VideoQuality, onProgress: (done: number, total: number) => void, signal?: AbortSignal) {
  if (!hasCache()) throw new Error('Trình duyệt này không lưu được video (cần HTTPS).');
  // ask the browser not to clear the package when disk space runs low
  void navigator.storage?.persist?.().catch(() => false);
  const cache = await caches.open(CACHE);
  // drop copies of an older ASSET_V
  for (const req of await cache.keys()) if (!req.url.includes(`?v=${ASSET_V}`)) await cache.delete(req);
  const missing: string[] = [];
  for (const f of clipFiles(q)) if (!(await cache.match(clipUrl(f)))) missing.push(f);
  // sizes first, so the progress bar covers the whole package
  const sizes = await Promise.all(missing.map(async (f) => {
    const r = await fetch(clipUrl(f), { headers: { Range: 'bytes=0-0' }, signal });
    return Number((r.headers.get('Content-Range') || '').split('/')[1]) || 0;
  }));
  const total = sizes.reduce((a, b) => a + b, 0);
  let done = 0;
  onProgress(0, total);
  for (const f of missing) {
    const r = await fetch(clipUrl(f), { signal });
    if (!r.ok || !r.body) throw new Error(`Không tải được ${f}.`);
    const reader = r.body.getReader(), parts: BlobPart[] = [];
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      parts.push(value);
      done += value.byteLength;
      onProgress(done, total);
    }
    await cache.put(clipUrl(f), new Response(new Blob(parts, { type: 'video/mp4' }), { headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(parts.reduce((a, p) => a + (p as Uint8Array).byteLength, 0)) } }));
  }
}

export async function clearPackage() {
  if (hasCache()) await caches.delete(CACHE);
}
