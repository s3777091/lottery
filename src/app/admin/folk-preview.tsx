'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrawPlan, EffectId, Person, RevealTiming, Winner } from '@/lib/types';
import { selectReplacement } from '@/lib/eligibility';
import { GroupResults } from '../lottery/group-results';
import type { PrintPhase } from '../lottery/folk-scene';

// Sample names for the preview only; nothing here is drawn or saved.
const SAMPLE: [string, string, string][] = [
  ['Nguyễn Văn An', 'Alex', 'Kỹ thuật'], ['Trần Thị Bình', 'Bella', 'Kinh doanh'], ['Lê Minh Châu', 'Chloe', 'Nhân sự'],
  ['Phạm Quốc Dũng', 'Daniel', 'Tài chính'], ['Hoàng Thu Hà', 'Helen', 'Vận hành'], ['Võ Đức Huy', 'Henry', 'Kỹ thuật'],
  ['Đặng Ngọc Lan', 'Lily', 'Kinh doanh'], ['Bùi Thanh Long', 'Leo', 'Nhân sự'],
];
type Character = 'female' | 'male';

/**
 * Double-click plays the group reveal the projector shows after Pháo Hoa Đêm Xuân: the throw into the Rước rồng
 * print, the dragon's spin, the flag laid flat, then departments and names drawn onto it.
 */
// timing: Settings.revealTiming for the names on the flag; replay: a change plays the reveal once.
export default function FolkPreview({ timing, replay, seal = true }: { timing?: RevealTiming; replay?: number; seal?: boolean }) {
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<PrintPhase>('still');
  const [character, setCharacter] = useState<Character>('female');
  const effect: EffectId = `effect3-${character}`;
  const finish = useCallback(() => setPhase('result'), []);
  const play = useCallback(() => { setRun((n) => n + 1); setPhase('print'); }, []);
  useEffect(() => { if (replay) play(); }, [replay, play]);
  const pick = (next: Character) => { setCharacter(next); setRun((n) => n + 1); setPhase('still'); };
  const plan = useMemo<DrawPlan>(() => {
    const winners: Winner[] = SAMPLE.map(([name, englishName, department], i) => ({
      drawId: `preview-${i}`, personId: `preview-${i}`, name, englishName, department, effect, time: 0,
    }));
    const person = { id: winners[0].personId, name: winners[0].name, englishName: winners[0].englishName, department: winners[0].department };
    return { drawId: 'preview-ruoc-rong', cardColor: 'water', folkPrint: 'ruoc-rong', winner: person, winners, candidates: [], effect, poolSize: 0 };
  }, [effect]);
  const samplePool = useRef<{ run: number; people: Person[]; winners: Winner[]; excluded: string[]; settings: {} } | null>(null);
  async function replaceSample(winner: Winner) {
    if (samplePool.current?.run !== run) {
      const reserves: Person[] = [
        { id: 'reserve-1', name: 'Lê Mai Anh', englishName: 'Alice', department: 'Nhân sự' },
        { id: 'reserve-2', name: 'Trần Minh Khôi', englishName: 'Kevin', department: 'Kỹ thuật' },
        { id: 'reserve-3', name: 'Vũ Thanh Tâm', englishName: 'Tammy', department: 'Tài chính' },
      ];
      samplePool.current = { run, people: [...plan.winners.map(w => ({ ...w, id: w.personId })), ...reserves], winners: plan.winners, excluded: [], settings: {} };
    }
    const { next, result } = selectReplacement(samplePool.current, winner, max => Math.floor(Math.random() * max));
    samplePool.current = next;
    return result;
  }
  return <figure className="award-preview folk-preview">
    <figcaption>Tranh Rước rồng<span className="folk-preview-note">Lượt nhiều người · nối từ Pháo Hoa Đêm Xuân</span>
      <span className="folk-preview-pick" role="group" aria-label="Nhân vật Pháo Hoa Đêm Xuân">
        {(['female', 'male'] as const).map((c) => <button key={c} type="button" className="btn ghost small"
          aria-pressed={character === c} onClick={() => pick(c)}>{c === 'female' ? 'Nữ' : 'Nam'}</button>)}
      </span>
    </figcaption>
    <div className="folk-preview-stage" onDoubleClick={event => { if (!(event.target as Element).closest('button')) play(); }} title="Nhấp đúp để xem hiệu ứng">
      <GroupResults key={run} plan={plan} onReplace={replaceSample} onNext={play}
        printPhase={phase} onPrintEnd={finish} timing={timing} seal={seal} />
    </div>
  </figure>;
}
