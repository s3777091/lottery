import { NextResponse } from 'next/server';
import { load, save, setMode, showState, stateTag, withLock } from '@/lib/store';
import type { CardPlanEntry, Person, Settings, State } from '@/lib/types';
import { EFFECT_LABEL, isFolkPrint, isListMode, isSingleDrawChoice, isTier, isVideoQuality, isWinnerCount } from '@/lib/types';
import { departmentKey } from '@/lib/eligibility';
import { requestUser } from '@/lib/auth';
import { audit } from '@/lib/db';

const MAX_PEOPLE = 20000;

// Pollers revalidate with If-None-Match; an unchanged state costs a body-less 304.
export async function GET(req: Request) {
  const view = new URL(req.url).searchParams.get('view') === 'show' ? 'show' : 'full';
  const etag = await stateTag(view);
  const headers = { 'Cache-Control': 'private, no-cache', ETag: etag };
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  const s = await load();
  return NextResponse.json(view === 'show' ? showState(s) : s, { headers });
}

export async function PUT(req: Request) {
  const body = (await req.json()) as Partial<{ people: Person[]; sourceFile: string; settings: Partial<Settings>; mode: unknown }>;
  // Switching between the test and the real list is its own request.
  if (body.mode !== undefined) {
    if (!isListMode(body.mode)) return NextResponse.json({ error: 'Danh sách không hợp lệ.' }, { status: 400 });
    const mode = body.mode;
    const next = await withLock(() => setMode(mode));
    await audit(requestUser(req), `mode:${mode}`);
    return NextResponse.json(next);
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
    s.excluded = [];
    if (typeof body.sourceFile === 'string') s.sourceFile = body.sourceFile;
  }
  if (body.settings) {
    s.settings = { ...s.settings, ...body.settings };
  }
  await audit(requestUser(req), 'state:update', {
    list: s.mode,
    people: body.people ? body.people.length : undefined,
    sourceFile: body.sourceFile,
    settings: body.settings ? Object.keys(body.settings) : undefined,
  });
  return NextResponse.json(await save(s));
  });
}

function isCardPlan(plan: unknown): plan is CardPlanEntry[] {
  return Array.isArray(plan) && plan.length <= 500 && plan.every((c) => c === '' || isTier(c) || isFolkPrint(c));
}
