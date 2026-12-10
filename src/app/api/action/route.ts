import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { load, replaceAbsent, resetSettings, save, withLock } from '@/lib/store';
import type { CommandType } from '@/lib/types';
import { lotusEntries } from '@/lib/types';
import { requestUser } from '@/lib/auth';
import { audit } from '@/lib/db';

type Body =
  | { type: 'absent'; drawId: string; personId?: string }
  | { type: 'replaceAbsent'; drawId: string; personId: string }
  | { type: 'deleteWinner'; drawId: string; personId?: string }
  | { type: 'hide'; personId: string; hidden: boolean }
  | { type: 'resetWinners' }
  | { type: 'resetSettings' }
  | { type: 'command'; command: CommandType };

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  return withLock(async () => {
  const s = { ...(await load()) };
  if (body.type !== 'command') await audit(requestUser(req), `action:${body.type}`, { list: s.mode, ...('drawId' in body ? { drawId: body.drawId } : {}), ...(body.type === 'hide' ? { personId: body.personId, hidden: body.hidden } : {}) });
  switch (body.type) {
    case 'replaceAbsent': {
      const result = await replaceAbsent(s, body.drawId, body.personId);
      return result ? NextResponse.json(result) : NextResponse.json({ error: 'Kết quả trên bảng đã thay đổi.' }, { status: 409 });
    }
    case 'absent': {
      // winner not present: prize goes back, person cannot win again
      const w = s.winners.find((x) => x.drawId === body.drawId);
      if (body.personId && w?.personId !== body.personId) return NextResponse.json(s);
      if (w) {
        if (s.winners.some(other => other.time === w.time && other.drawId !== w.drawId)) {
          await replaceAbsent(s, w.drawId, w.personId);
          return NextResponse.json(await load());
        }
        s.winners = s.winners.filter((x) => x.drawId !== body.drawId);
        if (!s.excluded.includes(w.personId)) s.excluded = [...s.excluded, w.personId];
        // the lotus winner of a one-person round is absent: that lotus goes back to the front of the queue, so the
        // re-draw gives the place to its department again
        const lotusDraw = s.settings.lotusDraw;
        if (lotusDraw && lotusDraw.drawId === w.drawId && lotusDraw.mode === s.mode) {
          const queue = lotusEntries(s.settings).filter((e) => !(e.mode === s.mode && e.key === lotusDraw.key));
          s.settings = { ...s.settings, lotus: [{ key: lotusDraw.key, mode: lotusDraw.mode }, ...queue], lotusDraw: null };
        }
      }
      break;
    }
    case 'deleteWinner': {
      // The result is removed, but a person who has won is never drawn again.
      const w = s.winners.find((x) => x.drawId === body.drawId && (!body.personId || x.personId === body.personId));
      if (w) {
        s.winners = s.winners.filter((x) => x.drawId !== w.drawId);
        if (!s.excluded.includes(w.personId)) s.excluded = [...s.excluded, w.personId];
      }
      break;
    }
    case 'hide': {
      // Eye icon in the admin list: take a person out of the draw, or put them back.
      if (typeof body.personId !== 'string' || typeof body.hidden !== 'boolean' || !s.people.some((p) => p.id === body.personId)) {
        return NextResponse.json({ error: 'Người này không có trong danh sách.' }, { status: 400 });
      }
      const hidden = new Set(s.hidden);
      if (body.hidden) hidden.add(body.personId);
      else hidden.delete(body.personId);
      s.hidden = [...hidden].sort();
      // a hidden person cannot win: their dragon goes too
      if (body.hidden && s.settings.dragon?.personId === body.personId && s.settings.dragon.mode === s.mode) s.settings = { ...s.settings, dragon: null };
      break;
    }
    case 'resetWinners':
      s.winners = [];
      s.excluded = [];
      s.drawCount = 0;
      break;
    case 'resetSettings':
      return NextResponse.json(await resetSettings());
    case 'command':
      s.command = { id: crypto.randomUUID(), type: body.command, at: Date.now() };
      break;
    default:
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }
  return NextResponse.json(await save(s));
  });
}
