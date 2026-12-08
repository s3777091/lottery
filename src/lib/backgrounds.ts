import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { BACKGROUND_MAX_BYTES, isBackgroundName, type BackgroundFile } from './types';

// Backgrounds the admin uploads for the idle screen. They live next to the show's own data (data/ is the one
// folder the service may write on the VM) and are named after their content, so a file never changes under
// its name and the projector can keep it for good.
export const BACKGROUND_DIR = path.join(process.cwd(), 'data', 'backgrounds');

const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' };
export const backgroundType = (name: string) => TYPES[name.split('.').pop() || ''];

/** The file's kind from its first bytes (never from the name or the type the browser claims). */
function sniff(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('latin1', 4, 8) === 'ftyp') return 'mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  return null;
}

export async function listBackgrounds(): Promise<BackgroundFile[]> {
  let names: string[];
  try {
    names = await fs.readdir(BACKGROUND_DIR);
  } catch {
    return [];
  }
  const files = await Promise.all(names.filter(isBackgroundName).map(async (name) => {
    const st = await fs.stat(path.join(BACKGROUND_DIR, name)).catch(() => null);
    return st ? { name, size: st.size, at: st.mtimeMs } : null;
  }));
  return files.filter((f): f is BackgroundFile => f !== null).sort((a, b) => b.at - a.at);
}

/** Stores an upload and returns its name, or an error message for the admin. */
export async function saveBackground(data: Buffer): Promise<{ name: string } | { error: string }> {
  const ext = sniff(data);
  if (!ext) return { error: 'Chỉ nhận ảnh JPG, PNG, WebP hoặc video MP4, WebM.' };
  const video = ext === 'mp4' || ext === 'webm';
  const limit = video ? BACKGROUND_MAX_BYTES.video : BACKGROUND_MAX_BYTES.image;
  if (data.length > limit) return { error: `${video ? 'Video' : 'Ảnh'} nền tối đa ${Math.round(limit / 1048576)} MB.` };
  const name = `${crypto.createHash('sha256').update(data).digest('hex').slice(0, 16)}.${ext}`;
  await fs.mkdir(BACKGROUND_DIR, { recursive: true });
  const full = path.join(BACKGROUND_DIR, name);
  const tmp = `${full}.tmp`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, full);
  return { name };
}

export async function removeBackground(name: string) {
  if (!isBackgroundName(name)) return;
  await fs.rm(path.join(BACKGROUND_DIR, name), { force: true });
}
