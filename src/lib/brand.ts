// The films, sounds, card artwork and prints of the winner scenes live in /brand. Loaded only when a scene starts,
// the first frames and hits arrive late on a slow venue network and the show stutters. The lottery page fetches them
// all once while idle, keeps a copy in Cache Storage (so a reload plays from disk) and hands the scenes blob: URLs.
// The effect package in Admin stores the same copies ahead of the show, together with the clips.
// File names carry their version (-v1, -v2 …), so a stored copy never goes stale.
export const BRAND_MEDIA = [
  // winner cards
  '/brand/tiger-cloisonne-head-v9.webp',
  '/brand/tidal-goat-abstract-v2.webp',
  '/brand/rooster-pearl-sun-v1.webp',
  '/brand/rooster-pearl-nosun-v2.webp',
  '/brand/sfx-tiger-reveal-v2.wav',
  '/brand/sfx-water-reveal-v3.wav',
  '/brand/sfx-water-letter-v2.wav',
  '/brand/sfx-water-name-v2.wav',
  '/brand/sfx-rooster-reveal-v2.wav',
  // folk group scene
  '/brand/dong-ho-ruoc-rong-bridge-female-v1.mp4',
  '/brand/dong-ho-ruoc-rong-bridge-male-v1.mp4',
  '/brand/dong-ho-ruoc-rong-spin-v1.mp4',
  '/brand/dong-ho-ruoc-rong-flag-v1.mp4',
  '/brand/dong-ho-ruoc-rong-flag-v1.webp',
  '/brand/dong-ho-ruoc-rong-v2.webp',
  '/brand/folk-drums-v1.wav',
  '/brand/folk-gong-v2.wav',
  '/brand/fireworks-launch-v2.wav',
  '/brand/fireworks-burst-v2.wav',
  '/brand/name-burn-v1.wav',
  '/brand/imperial-seal-v1.webp',
] as const;

export const BRAND_CACHE = 'lottery-brand';
const ready = new Map<string, string>();
const loading = new Map<string, Promise<string>>();
let pending: Promise<void> | null = null;
let opened: Promise<Cache | null> | null = null;

const openCache = () => opened ??= (typeof window !== 'undefined' && 'caches' in window
  ? caches.open(BRAND_CACHE).catch(() => null) : Promise.resolve(null));

/** The preloaded copy of a /brand file (a blob: URL), or the file's own URL until it is in. */
export const brandUrl = (path: string) => ready.get(path) ?? path;

async function load(path: string): Promise<string> {
  const cache = await openCache();
  let response = cache ? await cache.match(path) : undefined;
  if (!response) {
    const fetched = await fetch(path);
    if (!fetched.ok) throw new Error(`${path} ${fetched.status}`);
    if (cache) await cache.put(path, fetched.clone()).catch(() => {});
    response = fetched;
  }
  const url = URL.createObjectURL(await response.blob());
  ready.set(path, url);
  return url;
}

/** One /brand file, from the stored copy when there is one; resolves to its own URL if it cannot be loaded. */
export function brandFile(path: string): Promise<string> {
  if (typeof window === 'undefined') return Promise.resolve(path);
  const done = ready.get(path);
  if (done) return Promise.resolve(done);
  let p = loading.get(path);
  if (!p) {
    p = load(path).catch(() => path).finally(() => loading.delete(path));
    loading.set(path, p);
  }
  return p;
}

/** Fetch every scene file once; failures are left to the network URL. */
export function preloadBrand(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (!pending) pending = (async () => {
    const cache = await openCache();
    if (cache) {
      // drop files that are no longer part of the show (an older -vN)
      const keep = new Set<string>(BRAND_MEDIA);
      for (const req of await cache.keys()) if (!keep.has(new URL(req.url).pathname)) await cache.delete(req);
    }
    // two at a time, so the effect clips and the API never wait behind the whole list
    const queue = BRAND_MEDIA.filter((p) => !ready.has(p));
    await Promise.all([0, 1].map(async () => {
      for (let path = queue.shift(); path; path = queue.shift()) await brandFile(path);
    }));
  })();
  return pending;
}
