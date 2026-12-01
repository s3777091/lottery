'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowRightIcon } from '@radix-ui/react-icons';
import type { DrawPlan, Winner } from '@/lib/types';
import { FolkScene, folkFilm, type PrintPhase } from './folk-scene';
import { playFolkSound, preloadFolkSounds } from './folk-sound';
import styles from './folk.module.css';

type Props = {
  plan: DrawPlan;
  absentIds: string[];
  pending: boolean;
  onAbsent: (winner: Winner) => void;
  onNext: () => void;
  printPhase: PrintPhase;
  onPrintEnd: () => void;
  muted?: boolean;
};

export function GroupResults({ plan, pending, absentIds, onAbsent, onNext, printPhase, onPrintEnd, muted = false }: Props) {
  const art = plan.folkPrint ?? 'ruoc-rong';
  // On the flag the board is drawn like a lottery, row by row from the top: the department, then the name.
  const staged = folkFilm(art, plan.effect) !== null;
  const reveal = useStagedReveal(plan.winners.length, staged && printPhase === 'result', staged, muted);
  const scrollRef = useRef<HTMLDivElement>(null);
  const reels = useMemo(() => departmentReels(plan), [plan]);
  const nameReels = useMemo(() => personReels(plan), [plan]);

  // Keep the row being drawn in view when the list is longer than the flag.
  const focusRow = reveal.depts - 1;
  useEffect(() => {
    if (!staged || focusRow < 0) return;
    scrollRef.current?.querySelector(`[data-row="${focusRow}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [staged, focusRow]);

  const action = (winner: Winner) => absentIds.includes(winner.drawId)
    ? <span className={styles.absent}>Đã báo vắng</span>
    : <button type="button" className={styles.mark} aria-label={`Báo vắng ${winner.name}`} disabled={pending} onClick={() => onAbsent(winner)}>Vắng mặt</button>;
  return <FolkScene art={art} effect={plan.effect} phase={printPhase} muted={muted} onFinish={onPrintEnd}>
    <div className={styles.content} data-staged={staged || undefined} data-done={reveal.done || undefined}
      style={{ '--roll': `${reveal.rollMs}ms`, '--land': `${reveal.landMs}ms` } as CSSProperties}>
      <header className={styles.heading}>
        <h2 id="group-heading">Người trúng thưởng</h2>
        <span>{plan.winners.length} người</span>
      </header>
      <div className={styles.scroll} ref={scrollRef} role="region" tabIndex={0} aria-label="Danh sách người trúng" data-winner-scroll>
        <table><thead><tr><th scope="col">STT</th><th scope="col">Phòng ban</th><th scope="col">Họ và tên</th><th scope="col" aria-label="Điểm danh" /></tr></thead>
          <tbody>{plan.winners.map((winner, i) => {
            const department = winner.department || '—';
            const named = i < reveal.named;
            return <tr key={winner.drawId} data-row={i} style={{ '--i': Math.min(i, 12) } as CSSProperties}>
              <td>{String(i + 1).padStart(2, '0')}</td>
              <td className={styles.department}>{i < reveal.landed ? department
                : i < reveal.depts ? <span className={styles.reel} aria-hidden="true">
                    <span className={styles.reelStrip}>{reels[i].map((d, k) => <span key={k}>{d}</span>)}<span>{department}</span></span>
                  </span>
                : <span className={styles.pending} aria-hidden="true">· · ·</span>}</td>
              <th scope="row" className={styles.name} data-covered={!named || undefined}>
                <span className={styles.nameText} aria-hidden={!named || undefined}>{winner.name}{winner.englishName && <small>{winner.englishName}</small>}</span>
                {staged && !named && <span className={styles.nameReel} aria-hidden="true">
                  {i < reveal.names
                    // a run of other names that slows down and stops on the winner
                    ? <span className={styles.reelStrip}>{nameReels[i].map((n, k) => <span key={k}>{n}</span>)}<span>{winner.name}</span></span>
                    : <span className={styles.pending}>? ? ?</span>}
                </span>}
              </th>
              <td>{reveal.done && action(winner)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <footer className={styles.footer} inert={!reveal.done}>
        <span role="status">{absentIds.length > 0 && `${absentIds.length} người đã báo vắng`}</span>
        <button className={styles.next} type="button" disabled={pending || !reveal.done} onClick={onNext}>Quay tiếp <ArrowRightIcon aria-hidden="true" /></button>
      </footer>
    </div>
  </FolkScene>;
}

/** Other people's names for each row's reel to run through before it stops on the winner. */
function personReels(plan: DrawPlan): string[][] {
  const pool = [...new Set([...plan.candidates, ...plan.winners].map((p) => p.name).filter(Boolean))];
  return plan.winners.map((winner, i) => {
    const others = pool.filter((name) => name !== winner.name);
    const from = others.length ? others : [winner.name];
    return Array.from({ length: 8 }, (_, k) => from[(i * 7 + k * 5 + k * k) % from.length]);
  });
}

/** A few other departments for each row's reel to run through before it stops on the real one. */
function departmentReels(plan: DrawPlan): string[][] {
  const pool = [...new Set([...plan.candidates, ...plan.winners].map((p) => p.department).filter(Boolean))];
  if (pool.length === 0) pool.push('—');
  return plan.winners.map((_, i) => Array.from({ length: 8 }, (_, k) => pool[(i * 5 + k * 3 + k * k) % pool.length]));
}

// depts / landed: department reels started / stopped. names / named: name reels started / stopped on the winner.
type Reveal = { depts: number; landed: number; names: number; named: number; done: boolean; rollMs: number; landMs: number };

/**
 * The lottery pace of the board, one row at a time from the top: the row's department spins and stops with a drum hit,
 * then its name spins and stops on the winner with a louder hit, then the next row. A drum roll opens it, a gong closes it.
 * The rows share about 18 s, however many there are (each row between 0.8 s and 2.6 s).
 */
function useStagedReveal(count: number, active: boolean, staged: boolean, muted: boolean): Reveal {
  const rowStep = Math.round(Math.min(2600, Math.max(800, 18000 / Math.max(1, count))));
  const rollMs = Math.round(Math.min(900, rowStep * .35));
  const landMs = Math.round(Math.min(1200, rowStep * .45));
  const gap = Math.round(rowStep * .06);
  const [state, setState] = useState({ depts: 0, landed: 0, names: 0, named: 0, done: false });
  const mutedRef = useRef(muted);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { if (staged) preloadFolkSounds(); }, [staged]);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setState({ depts: count, landed: count, names: count, named: count, done: true });
      return;
    }
    const sound = (name: 'tung' | 'roll' | 'gong', volume: number) => mutedRef.current ? null : playFolkSound(name, volume);
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    // The flag's gong rings first while the heading is stamped, then a drum roll leads into the first row.
    let roll: HTMLAudioElement | null = null;
    at(900, () => { roll = sound('roll', .8); });
    const start = 2100;
    for (let i = 0; i < count; i++) {
      const row = start + i * rowStep;
      at(row, () => setState((s) => ({ ...s, depts: i + 1 })));
      at(row + rollMs, () => {
        if (i === 0) roll?.pause();
        setState((s) => ({ ...s, landed: i + 1 }));
        sound('tung', .4);
      });
      at(row + rollMs + gap, () => setState((s) => ({ ...s, names: i + 1 })));
      at(row + rollMs + gap + landMs, () => { setState((s) => ({ ...s, named: i + 1 })); sound('tung', .85); });
    }
    at(start + (count - 1) * rowStep + rollMs + gap + landMs + 450, () => { sound('gong', .9); setState((s) => ({ ...s, done: true })); });
    return () => { timers.forEach(clearTimeout); roll?.pause(); };
  }, [active, count, rowStep, rollMs, landMs, gap]);

  if (!staged) return { depts: count, landed: count, names: count, named: count, done: true, rollMs, landMs };
  return { ...state, rollMs, landMs };
}
