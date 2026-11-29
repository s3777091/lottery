import { requestUser } from '@/lib/auth';

// Playback measurements sent by the show page after each draw (frame times, dropped video frames,
// stalls, GPU). They go to the service log: `journalctl -u lottery | grep '\[perf\]'`.
export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 32_000) return new Response(null, { status: 413 });
  let report: unknown;
  try {
    report = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  console.log('[perf]', JSON.stringify({ at: new Date().toISOString(), user: requestUser(req), ...(report as object) }));
  return new Response(null, { status: 204 });
}
