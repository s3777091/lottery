import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { mediaDir } from '@/lib/media';

// The clips are ~1 GB, so they live outside the repo (lib/media.ts, MEDIA_DIR); small assets (posters) still
// ship from public/videos and are served before this route.

/** effect3-male-2k.mp4 ↔ effect3-male-1080p.mp4 (idle loops too); null for any other file. */
function otherQuality(name: string) {
  const m = /^(effect\d-(?:fe)?male)-(2k|1080p)(-idle)?\.mp4$/.exec(name);
  return m ? `${m[1]}-${m[2] === '2k' ? '1080p' : '2k'}${m[3] ?? ''}.mp4` : null;
}

// never kept: a clip added later must play at once, not after the browser forgets this answer
const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.png': 'image/png' };

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const name = path.basename(decodeURIComponent(file));
  const type = TYPES[path.extname(name).toLowerCase()];
  if (!type || name !== decodeURIComponent(file)) return notFound();

  let full = path.join(/*turbopackIgnore: true*/ mediaDir(), name);
  let size: number, stand = false;
  try {
    size = (await fs.stat(full)).size;
  } catch {
    // A machine often holds one quality only (the local guide recommends the 1080p pack, the show asks for 2K by
    // default): play the other quality of the same clip rather than none, which would skip the effect altogether.
    const other = otherQuality(name);
    const alt = other && await fs.stat(path.join(/*turbopackIgnore: true*/ mediaDir(), other)).catch(() => null);
    if (!other || !alt) return notFound();
    full = path.join(/*turbopackIgnore: true*/ mediaDir(), other);
    size = alt.size;
    stand = true;
  }

  const headers: Record<string, string> = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    // a stand-in is not kept: once the asked-for quality is added, the next show plays it
    'Cache-Control': process.env.NODE_ENV === 'production' && !stand ? 'private, max-age=31536000, immutable' : 'no-cache',
  };

  // Video elements seek with Range requests; answer them with 206 partial content.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const body = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
    return new Response(body, {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
    });
  }

  const body = Readable.toWeb(createReadStream(full)) as ReadableStream;
  return new Response(body, { headers: { ...headers, 'Content-Length': String(size) } });
}
