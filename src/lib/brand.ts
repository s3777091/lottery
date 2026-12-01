// The films, sounds and prints of the winner scenes live in /brand. Loaded only when a scene starts, the first
// frames and hits arrive late on a slow venue network and the show stutters. The lottery page fetches them all
// once while idle, keeps a copy in Cache Storage (so a reload plays from disk) and hands the scenes blob: URLs.
// File names carry their version (-v1, -v2 …), so a stored copy never goes stale.
export const BRAND_MEDIA = [
  '/brand/dong-ho-ruoc-rong-bridge-female-v1.mp4',
  '/brand/dong-ho-ruoc-rong-bridge-male-v1.mp4',
  '/brand/dong-ho-ruoc-rong-spin-v1.mp4',
  '/brand/dong-ho-ruoc-rong-flag-v1.mp4',
  '/brand/dong-ho-ruoc-rong-flag-v1.webp',
  '/brand/dong-ho-ruoc-rong-v2.webp',
  '/brand/folk-tung-v1.mp3',
  '/brand/folk-roll-v1.mp3',
  '/brand/folk-gong-v1.mp3',
  '/brand/sfx-tiger-reveal-v1.wav',
  '/brand/sfx-water-reveal-v1.wav',
  '/brand/sfx-rooster-reveal-v1.wav',
] as const;

const CACHE = 'lottery-brand';
const ready = new Map<string, string>();
let pending: Promise<void> | null = null;

/** The preloaded copy of a /brand file (a blob: URL), or the file's own URL until it is in. */
export const brandUrl = (path: string) => ready.get(path) ?? path;

async function load(path: string, cache: Cache | null) {
  let response = cache ? await cache.match(path) : undefined;
  if (!response) {
    const fetched = await fetch(path);
    if (!fetched.ok) throw new Error(`${path} ${fetched.status}`);
    if (cache) await cache.put(path, fetched.clone()).catch(() => {});
    response = fetched;
  }
  ready.set(path, URL.createObjectURL(await response.blob()));
}

/** Fetch every scene file once; failures are left to the network URL. */
export function preloadBrand(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (!pending) pending = (async () => {
    const cache = 'caches' in window ? await caches.open(CACHE).catch(() => null) : null;
    if (cache) {
      // drop files that are no longer part of the show (an older -vN)
      const keep = new Set<string>(BRAND_MEDIA);
      for (const req of await cache.keys()) if (!keep.has(new URL(req.url).pathname)) await cache.delete(req);
    }
    // two at a time, so the effect clips and the API never wait behind the whole list
    const queue = BRAND_MEDIA.filter((p) => !ready.has(p));
    await Promise.all([0, 1].map(async () => {
      for (let path = queue.shift(); path; path = queue.shift()) await load(path, cache).catch(() => {});
    }));
  })();
  return pending;
}
