'use client';

import { useCallback, useMemo, useState } from 'react';
import type { DrawPlan, EffectId, Winner } from '@/lib/types';
import { GroupResults } from '../lottery/group-results';
import type { PrintPhase } from '../lottery/folk-scene';

// Sample names for the preview only; nothing here is drawn or saved.
const SAMPLE: [string, string][] = [
  ['Nguyễn Văn An', 'Kỹ thuật'], ['Trần Thị Bình', 'Kinh doanh'], ['Lê Minh Châu', 'Nhân sự'],
  ['Phạm Quốc Dũng', 'Tài chính'], ['Hoàng Thu Hà', 'Vận hành'], ['Võ Đức Huy', 'Kỹ thuật'],
  ['Đặng Ngọc Lan', 'Kinh doanh'], ['Bùi Thanh Long', 'Nhân sự'],
];
type Character = 'female' | 'male';

/**
 * Double-click plays the group reveal the projector shows after Pháo Hoa Đêm Xuân: the throw into the Rước rồng
 * print, the dragon's spin, the flag laid flat, then departments and names drawn onto it.
 */
export default function FolkPreview() {
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<PrintPhase>('still');
  const [character, setCharacter] = useState<Character>('female');
  const effect: EffectId = `effect3-${character}`;
  const finish = useCallback(() => setPhase('result'), []);
  const play = useCallback(() => { setRun((n) => n + 1); setPhase('print'); }, []);
  const pick = (next: Character) => { setCharacter(next); setRun((n) => n + 1); setPhase('still'); };
  const plan = useMemo<DrawPlan>(() => {
    const winners: Winner[] = SAMPLE.map(([name, department], i) => ({
      drawId: `preview-${i}`, personId: `preview-${i}`, name, englishName: '', department, effect, time: 0,
    }));
    const person = { id: winners[0].personId, name: winners[0].name, englishName: '', department: winners[0].department };
    return { drawId: 'preview-ruoc-rong', cardColor: 'water', folkPrint: 'ruoc-rong', winner: person, winners, candidates: [], effect, poolSize: 0 };
  }, [effect]);
  return <figure className="award-preview folk-preview">
    <figcaption>Tranh Rước rồng<span>Lượt nhiều người · nối từ Pháo Hoa Đêm Xuân</span>
      <span className="folk-preview-pick" role="group" aria-label="Nhân vật Pháo Hoa Đêm Xuân">
        {(['female', 'male'] as const).map((c) => <button key={c} type="button" className="btn ghost small"
          aria-pressed={character === c} onClick={() => pick(c)}>{c === 'female' ? 'Nữ' : 'Nam'}</button>)}
      </span>
    </figcaption>
    <div className="folk-preview-stage" onDoubleClick={play} title="Nhấp đúp để xem hiệu ứng">
      <GroupResults key={run} plan={plan} absentIds={[]} pending={false} onAbsent={() => {}} onNext={play}
        printPhase={phase} onPrintEnd={finish} />
    </div>
  </figure>;
}
