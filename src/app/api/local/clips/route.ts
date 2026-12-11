import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { mediaDir } from '@/lib/media';
import { clipFiles } from '@/lib/clips';
import { VIDEO_QUALITIES, isVideoQuality } from '@/lib/types';

// Admin › Cài đặt local: every effect clip in one .zip (GET; ?quality=1080p|2k for one quality only), so a new machine
// takes a single download instead of twenty-four, which the browser holds back behind its "several files" question and can
// drop. The clips are already compressed, so they are stored as they are; the zip is written as it is sent (its exact
// length is announced, though Next.js may send the stream chunked). Under 4 GB, so plain zip (no zip64).

type Entry = { name: string; full: string; size: number; mtime: Date };

// A file's CRC-32 goes in its local header, before its bytes: read once for the sum, once for the zip (the second
// read comes from the OS cache). Kept per file version, so a later download starts straight away.
const crcs = new Map<string, number>();
const crcOf = (e: Entry) => {
  const key = `${e.full}|${e.size}|${e.mtime.getTime()}`;
  const hit = crcs.get(key);
  if (hit !== undefined) return Promise.resolve(hit);
  return new Promise<number>((resolve, reject) => {
    let crc = 0;
    createReadStream(e.full)
      .on('data', (chunk) => { crc = zlib.crc32(chunk as Buffer, crc); })
      .on('error', reject)
      .on('end', () => { crcs.set(key, crc); resolve(crc); });
  });
};

const dos = (d: Date) => ({
  time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
  date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
});

function localHeader(e: Entry, crc: number) {
  const name = Buffer.from(e.name), h = Buffer.alloc(30), { time, date } = dos(e.mtime);
  h.writeUInt32LE(0x04034b50, 0);
  h.writeUInt16LE(10, 4); // version needed: stored
  h.writeUInt16LE(0, 6); // flags
  h.writeUInt16LE(0, 8); // method: stored
  h.writeUInt16LE(time, 10);
  h.writeUInt16LE(date, 12);
  h.writeUInt32LE(crc, 14);
  h.writeUInt32LE(e.size, 18);
  h.writeUInt32LE(e.size, 22);
  h.writeUInt16LE(name.length, 26);
  h.writeUInt16LE(0, 28);
  return Buffer.concat([h, name]);
}

function centralHeader(e: Entry, crc: number, offset: number) {
  const name = Buffer.from(e.name), h = Buffer.alloc(46), { time, date } = dos(e.mtime);
  h.writeUInt32LE(0x02014b50, 0);
  h.writeUInt16LE(20, 4); // made by
  h.writeUInt16LE(10, 6);
  h.writeUInt16LE(0, 8);
  h.writeUInt16LE(0, 10);
  h.writeUInt16LE(time, 12);
  h.writeUInt16LE(date, 14);
  h.writeUInt32LE(crc, 16);
  h.writeUInt32LE(e.size, 20);
  h.writeUInt32LE(e.size, 24);
  h.writeUInt16LE(name.length, 28);
  // extra, comment, disk, internal and external attributes stay 0
  h.writeUInt32LE(offset, 42);
  return Buffer.concat([h, name]);
}

function endRecord(count: number, size: number, offset: number) {
  const h = Buffer.alloc(22);
  h.writeUInt32LE(0x06054b50, 0);
  h.writeUInt16LE(count, 8);
  h.writeUInt16LE(count, 10);
  h.writeUInt32LE(size, 12);
  h.writeUInt32LE(offset, 16);
  return h;
}

async function* zip(entries: Entry[]) {
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const crc = await crcOf(e);
    const head = localHeader(e, crc);
    central.push(centralHeader(e, crc, offset));
    yield head;
    for await (const chunk of createReadStream(e.full)) yield chunk as Buffer;
    offset += head.length + e.size;
  }
  const dir = Buffer.concat(central);
  yield dir;
  yield endRecord(entries.length, dir.length, offset);
}

export async function GET(request: Request) {
  // both qualities by default: a machine then plays whichever one it is set to
  const quality = new URL(request.url).searchParams.get('quality');
  if (quality !== null && !isVideoQuality(quality)) return new Response('Not found', { status: 404 });
  const files = quality ? clipFiles(quality) : VIDEO_QUALITIES.flatMap(clipFiles);
  const dir = mediaDir();
  const entries = (await Promise.all(files.map(async (name): Promise<Entry | null> => {
    const full = path.join(/*turbopackIgnore: true*/ dir, name);
    const st = await fs.stat(full).catch(() => null);
    return st?.isFile() ? { name, full, size: st.size, mtime: st.mtime } : null;
  }))).filter((e): e is Entry => e !== null);
  if (!entries.length) return new Response('Máy chủ này chưa có video.', { status: 404 });

  const length = entries.reduce((a, e) => a + 30 + 46 + 2 * Buffer.byteLength(e.name) + e.size, 22);
  const body = Readable.toWeb(Readable.from(zip(entries))) as ReadableStream;
  return new Response(body, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Length': String(length),
      'Content-Disposition': `attachment; filename="lottery-media${quality ? `-${quality}` : ''}.zip"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
