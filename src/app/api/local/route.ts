import { promises as fs } from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { authConfigured, localMode } from '@/lib/auth';
import { dbEnabled } from '@/lib/db';
import { mediaDir } from '@/lib/media';
import { clipFiles } from '@/lib/clips';
import { VIDEO_QUALITIES } from '@/lib/types';
import { currentVersion, isNewer, latestVersion } from '@/lib/version';

// What Admin › Cài đặt local shows about this server: where the show is kept, how one signs in, and which effect
// clips its MEDIA_DIR holds (with their sizes, for the download list), and its version against GitHub's latest.
export async function GET() {
  const dir = mediaDir();
  const clips = await Promise.all(VIDEO_QUALITIES.map(async (quality) => ({
    quality,
    files: await Promise.all(clipFiles(quality).map(async (name) => {
      const st = await fs.stat(path.join(/*turbopackIgnore: true*/ dir, name)).catch(() => null);
      return { name, size: st?.size ?? null };
    })),
  })));
  const version = currentVersion(), latest = await latestVersion();
  return NextResponse.json({
    version, latest, update: isNewer(latest, version),
    local: localMode(),
    auth: localMode() ? 'off' : authConfigured() ? 'supabase' : 'missing',
    storage: dbEnabled() ? 'database' : 'file',
    mediaSet: Boolean(process.env.MEDIA_DIR),
    clips,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
