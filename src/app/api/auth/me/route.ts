import { NextResponse } from 'next/server';
import { localMode, requestUser } from '@/lib/auth';

export async function GET(req: Request) {
  return NextResponse.json({ user: requestUser(req), local: localMode() }, { headers: { 'Cache-Control': 'private, no-store' } });
}
