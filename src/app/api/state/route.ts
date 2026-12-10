import { NextResponse } from 'next/server';
import { load, save, setMode, showState, stateTag, withLock } from '@/lib/store';
import type { CardPlanEntry, Person, RevealTiming, Settings, State, TimingKey } from '@/lib/types';
import { EFFECT_LABEL, TIMING_KEYS, TIMING_MAX, TIMING_MIN, lotusEntries, isBackgroundName, isTimingCurve, isFolkPrint, isListMode, isSingleDrawChoice, isTier, isVideoQuality, isWinnerCount } from '@/lib/types';
import { departmentChances, departmentKey, eligiblePeople } from '@/lib/eligibility';
import { localMode, requestUser } from '@/lib/auth';
import { audit } from '@/lib/db';

const MAX_PEOPLE = 20000;

// Pollers revalidate with If-None-Match; an unchanged state costs a body-less 304.
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const view = params.get('view') === 'show' ? 'show' : 'full';
  const flagTime = view === 'show' && params.has('flag') ? Number(params.get('flag')) : undefined;
  const etag = await stateTag(flagTime === undefined ? view : `show-flag-${flagTime}`);
  const headers = { 'Cache-Control': 'private, no-cache', ETag: etag };
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  const s = await load();
  return NextResponse.json(view === 'show' ? showState(s, flagTime) : s, { headers });
}

export async function PUT(req: Request) {
  const body = (await req.json()) as Partial<{ people: Person[]; sourceFile: string; clearWinners: boolean; settings: Partial<Settings>; mode: unknown }>;
  // Switching between the test and the real list is its own request.
  if (body.mode !== undefined) {
    if (!isListMode(body.mode)) return NextResponse.json({ error: 'Danh sách không hợp lệ.' }, { status: 400 });
    const mode = body.mode;
    if (mode === 'real' && localMode()) return NextResponse.json({ error: 'Bản local chỉ có danh sách thử.' }, { status: 403 });
    const next = await withLock(() => setMode(mode));
    await audit(requestUser(req), `mode:${mode}`);
    return NextResponse.json(next);
  }
  // The lotus is sent as a department key (or null to take it off); the server ties it to the active list.
  // lotusDraw is the server's own record.
  let lotus: string | null | undefined;
  // The dragon is sent as a person id of the active list (or null to take it off).
  let dragon: string | null | undefined;
  if (body.settings) {
    const raw: unknown = (body.settings as { lotus?: unknown }).lotus;
    if (raw !== undefined && raw !== null && (typeof raw !== 'string' || !raw.trim() || raw.length > 200)) {
      return NextResponse.json({ error: 'Phòng ban không hợp lệ.' }, { status: 400 });
    }
    lotus = raw === undefined ? undefined : raw === null ? null : departmentKey(raw);
    const rawDragon: unknown = (body.settings as { dragon?: unknown }).dragon;
    if (rawDragon !== undefined && rawDragon !== null && (typeof rawDragon !== 'string' || !rawDragon || rawDragon.length > 1000)) {
      return NextResponse.json({ error: 'Người được chọn không hợp lệ.' }, { status: 400 });
    }
    dragon = rawDragon as string | null | undefined;
    delete body.settings.lotus;
    delete body.settings.dragon;
    delete body.settings.lotusDraw;
  }
  if (body.settings?.videoQuality !== undefined && !isVideoQuality(body.settings.videoQuality)) {
    return NextResponse.json({ error: 'Chất lượng video không hợp lệ.' }, { status: 400 });
  }
  if (body.settings?.departmentWeights !== undefined) {
    const weights = body.settings.departmentWeights;
    if (!weights || typeof weights !== 'object' || Array.isArray(weights) ||
      Object.entries(weights).some(([key, value]) => key.length > 160 || typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100)) {
      return NextResponse.json({ error: 'Tỷ lệ phải là số từ 0 đến 100.' }, { status: 400 });
    }
    body.settings.departmentWeights = Object.fromEntries(Object.entries(weights).map(([key, value]) => [departmentKey(key), value]));
  }
  if (body.settings?.showModeBadge !== undefined && typeof body.settings.showModeBadge !== 'boolean') {
    return NextResponse.json({ error: 'Giá trị nhãn chế độ thử không hợp lệ.' }, { status: 400 });
  }
  if (body.settings?.effect !== undefined && !Object.hasOwn(EFFECT_LABEL, body.settings.effect)) {
    return NextResponse.json({ error: 'Hiệu ứng không hợp lệ.' }, { status: 400 });
  }
  if (body.settings?.nextEffect !== undefined && body.settings.nextEffect !== null && !isSingleDrawChoice(body.settings.nextEffect)) {
    return NextResponse.json({ error: 'Hiệu ứng cho lượt tới không hợp lệ.' }, { status: 400 });
  }
  if (body.settings?.winnerCountPlan !== undefined) {
    const plan = body.settings.winnerCountPlan;
    if (!Array.isArray(plan) || plan.some((count) => count !== null && !isWinnerCount(count))) {
      return NextResponse.json({ error: 'Số người trúng của mỗi lượt phải là số nguyên dương hoặc để trống.' }, { status: 400 });
    }
    let end = plan.length;
    while (end > 0 && plan[end - 1] === null) end--;
    body.settings.winnerCountPlan = plan.slice(0, end);
  }
  if (body.settings?.effectPlan !== undefined) {
    const plan = body.settings.effectPlan;
    if (!Array.isArray(plan) || plan.length > 500 || plan.some((e) => e !== '' && !isSingleDrawChoice(e))) {
      return NextResponse.json({ error: 'Kịch bản hiệu ứng không hợp lệ.' }, { status: 400 });
    }
    // Trailing "default" rows carry no information.
    let end = plan.length;
    while (end > 0 && plan[end - 1] === '') end--;
    body.settings.effectPlan = plan.slice(0, end);
  }
  for (const key of ['ledLeft', 'ledRight'] as const) {
    const text = body.settings?.[key];
    if (text === undefined) continue;
    if (typeof text !== 'string' || text.length > 300) {
      return NextResponse.json({ error: 'Chữ màn LED phụ tối đa 300 ký tự.' }, { status: 400 });
    }
    body.settings![key] = text.replace(/\r\n?/g, '\n').trim();
  }
  if (body.settings?.idleBackground !== undefined && body.settings.idleBackground !== '' && !isBackgroundName(body.settings.idleBackground)) {
    return NextResponse.json({ error: 'Nền màn chiếu không hợp lệ.' }, { status: 400 });
  }
  if (body.settings?.idleDim !== undefined) {
    const dim = body.settings.idleDim;
    if (typeof dim !== 'number' || !Number.isFinite(dim) || dim < 0 || dim > 1) {
      return NextResponse.json({ error: 'Độ tối của nền phải từ 0 đến 100%.' }, { status: 400 });
    }
    body.settings.idleDim = Math.round(dim * 100) / 100;
  }
  if (body.settings?.groupSeal !== undefined && typeof body.settings.groupSeal !== 'boolean') {
    return NextResponse.json({ error: 'Giá trị con dấu không hợp lệ.' }, { status: 400 });
  }
  if (body.settings?.revealTiming !== undefined) {
    const timing = cleanTiming(body.settings.revealTiming);
    if (!timing) return NextResponse.json({ error: 'Thời gian hiệu ứng không hợp lệ.' }, { status: 400 });
    body.settings.revealTiming = timing;
  }
  if (body.settings?.cardPlan !== undefined) {
    // Rounds saved with the Linh Xà card or the Múa lân print, both since removed, fall back to the default.
    const plan: unknown = Array.isArray(body.settings.cardPlan)
      ? body.settings.cardPlan.map((c: unknown) => c === 'snake' || c === 'mua-lan' ? '' : c)
      : body.settings.cardPlan;
    if (!isCardPlan(plan)) {
      return NextResponse.json({ error: 'Thẻ của các lượt không hợp lệ.' }, { status: 400 });
    }
    let end = plan.length;
    while (end > 0 && plan[end - 1] === '') end--;
    body.settings.cardPlan = plan.slice(0, end);
  }
  return withLock(async () => {
  const s: State = { ...(await load()) };
  if (Array.isArray(body.people)) {
    if (body.people.length > MAX_PEOPLE) {
      return NextResponse.json({ error: `Danh sách tối đa ${MAX_PEOPLE.toLocaleString('vi-VN')} người.` }, { status: 400 });
    }
    s.people = body.people
      .filter((p) => p && typeof p.name === 'string' && p.name.trim())
      .map((p, i) => ({ id: String(p.id || `p${i + 1}`), name: p.name.trim().slice(0, 80), englishName: String(p.englishName || '').trim().slice(0, 80), department: String(p.department || '').trim().slice(0, 160) }));
    // Absentees stay out, like winners: a re-upload must never return them to the draw.
    if (typeof body.sourceFile === 'string') s.sourceFile = body.sourceFile;
    // The admin chose to start the new list without the old list's results.
    if (body.clearWinners === true) {
      s.winners = [];
      s.excluded = [];
      s.drawCount = 0;
    }
  }
  if (body.settings) {
    s.settings = { ...s.settings, ...body.settings };
  }
  if (lotus !== undefined) {
    // A department key toggles that lotus: a new one joins the end of the queue (click order), a queued one leaves
    // it and the ones after it move up. null clears this list's queue.
    const all = lotusEntries(s.settings);
    const queued = lotus !== null && all.some((e) => e.mode === s.mode && e.key === lotus);
    if (lotus !== null && !queued && !departmentChances(s).some((g) => g.key === lotus && g.eligible > 0)) {
      return NextResponse.json({ error: 'Phòng ban này không còn ai có thể trúng.' }, { status: 400 });
    }
    const others = all.filter((e) => e.mode !== s.mode || (lotus !== null && e.key !== lotus));
    s.settings = { ...s.settings, lotus: lotus === null || queued ? others : [...all, { key: lotus, mode: s.mode }] };
  }
  if (dragon !== undefined) {
    if (dragon !== null && !eligiblePeople(s).some((p) => p.id === dragon)) {
      return NextResponse.json({ error: 'Người này không thể trúng nữa (đã trúng, vắng mặt hoặc đang ẩn).' }, { status: 400 });
    }
    s.settings = { ...s.settings, dragon: dragon === null ? null : { personId: dragon, mode: s.mode } };
  }
  await audit(requestUser(req), 'state:update', {
    list: s.mode,
    people: body.people ? body.people.length : undefined,
    sourceFile: body.sourceFile,
    clearWinners: body.people && body.clearWinners === true ? true : undefined,
    settings: body.settings ? [...Object.keys(body.settings), ...(lotus !== undefined ? ['lotus'] : []), ...(dragon !== undefined ? ['dragon'] : [])] : undefined,
  });
  return NextResponse.json(await save(s));
  });
}

// Keeps only the entries that change something; null when the value is not a timing table.
function cleanTiming(value: unknown): RevealTiming | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out: RevealTiming = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'flag.hold') continue; // Older admin clients can still submit this setting.
    if (!TIMING_KEYS.includes(key as TimingKey) || !entry || typeof entry !== 'object') return null;
    const { seconds, curve } = entry as { seconds?: unknown; curve?: unknown };
    if (seconds !== null && (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < TIMING_MIN || seconds > TIMING_MAX)) return null;
    if (!isTimingCurve(curve)) return null;
    const pace = key === 'flag.nameDelay' || key === 'flag.replacementDelay' ? 'linear' : curve;
    if (seconds === null && pace === 'linear') continue;
    out[key as TimingKey] = { seconds: seconds === null ? null : Math.round(seconds * 100) / 100, curve: pace };
  }
  return out;
}

function isCardPlan(plan: unknown): plan is CardPlanEntry[] {
  return Array.isArray(plan) && plan.length <= 500 && plan.every((c) => c === '' || isTier(c) || isFolkPrint(c));
}
