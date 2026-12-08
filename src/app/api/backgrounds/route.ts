import { NextResponse } from 'next/server';
import { listBackgrounds, removeBackground, saveBackground } from '@/lib/backgrounds';
import { load, save, withLock } from '@/lib/store';
import { BACKGROUND_MAX_BYTES, isBackgroundName } from '@/lib/types';
import { requestUser } from '@/lib/auth';
import { audit } from '@/lib/db';

// Idle-screen backgrounds: GET lists the uploads, POST stores one (the file itself is the body),
// DELETE ?name= removes one; the show goes back to the built-in background if it was in use.
export async function GET() {
  return NextResponse.json(await listBackgrounds(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > BACKGROUND_MAX_BYTES.video) {
    return NextResponse.json({ error: `Tệp nền tối đa ${BACKGROUND_MAX_BYTES.video / 1048576} MB.` }, { status: 413 });
  }
  const data = Buffer.from(await req.arrayBuffer());
  // a body cut short on the way would be stored as a broken picture
  if (!data.length || (declared && data.length !== declared)) {
    return NextResponse.json({ error: 'Tệp tải lên không đầy đủ, thử lại.' }, { status: 400 });
  }
  const result = await saveBackground(data);
  if ('error' in result) return NextResponse.json(result, { status: 400 });
  await audit(requestUser(req), 'background:upload', { name: result.name, bytes: data.length });
  return NextResponse.json(result);
}

export async function DELETE(req: Request) {
  const name = new URL(req.url).searchParams.get('name');
  if (!isBackgroundName(name)) return NextResponse.json({ error: 'Tên tệp không hợp lệ.' }, { status: 400 });
  await withLock(async () => {
    const s = await load();
    if (s.settings.idleBackground === name) await save({ ...s, settings: { ...s.settings, idleBackground: '' } });
  });
  await removeBackground(name);
  await audit(requestUser(req), 'background:delete', { name });
  return NextResponse.json({ ok: true });
}
