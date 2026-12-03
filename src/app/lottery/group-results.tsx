'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRightIcon } from '@radix-ui/react-icons';
import type { DrawPlan, Replacement, RevealTiming, ShowState, Winner } from '@/lib/types';
import { FolkScene, type PrintPhase } from './folk-scene';
import { GroupFireworks } from './group-fireworks';
import { playFolkSound, reelStop, reelTick } from './folk-sound';
import { cellFireworks, rowBurn } from '@/engine/row-burn';
import { NameReel } from './name-reel';
import styles from './folk.module.css';

type Props = {
  plan: DrawPlan;
  onReplace: (winner: Winner) => Promise<Replacement | null>;
  onBusyChange?: (busy: boolean) => void;
  flag?: ShowState['flag'];
  onNext: () => void;
  printPhase: PrintPhase;
  onPrintEnd: () => void;
  muted?: boolean;
  /** Settings.revealTiming: how fast the names come onto the flag. */
  timing?: RevealTiming;
  /** Settings.groupSeal: stamp the imperial seal once every name is on the flag. */
  seal?: boolean;
};

export function GroupResults({ plan, flag, onReplace, onBusyChange, onNext, printPhase, onPrintEnd, muted = false, timing, seal = true }: Props) {
  const [landed, setLanded] = useState(0);
  const [slots, setSlots] = useState<Record<string, Winner | null>>({});
  const [pending, setPending] = useState(false);
  const [change, setChange] = useState<{ id: string; result: Replacement } | null>(null);
  // the name cell spinning as a lottery reel (its content height, kept while it spins)
  const [reel, setReel] = useState<{ height: number } | null>(null);
  const landReel = useRef<(() => void) | null>(null);
  const locked = useRef(false);
  const burnAudio = useRef<HTMLAudioElement | null>(null);
  const burning = useRef<ReturnType<typeof rowBurn> | null>(null);
  const silent = useRef(muted);
  useEffect(() => {
    silent.current = muted;
    if (burnAudio.current) burnAudio.current.muted = muted;
  }, [muted]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const total = plan.winners.length * 2;
  const done = landed === total;

  // An administrator can report an absence from another screen while this flag is on stage.
  useEffect(() => {
    if (!done || !flag || flag.time !== plan.winners[0]?.time || locked.current) return;
    const excluded = new Set(flag.excluded);
    for (const original of plan.winners) {
      const id = original.drawId;
      const current = Object.hasOwn(slots, id) ? slots[id] : original;
      if (!current || !excluded.has(current.personId)) continue;
      const winner = flag.winners.find(w => w.drawId === id) || null;
      if (winner?.personId === current.personId) continue;
      locked.current = true;
      setPending(true);
      onBusyChange?.(true);
      setChange({ id, result: { winner, names: flag.passingNames?.[id] || [] } });
      break;
    }
  }, [done, flag, slots, plan.winners, onBusyChange]);

  async function report(winner: Winner) {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    onBusyChange?.(true);
    const result = await onReplace(winner).catch(() => null);
    if (result) setChange({ id: winner.drawId, result });
    else { locked.current = false; setPending(false); onBusyChange?.(false); }
  }

  useEffect(() => {
    if (!change) return;
    const { id, result } = change;
    const row = scrollRef.current?.querySelector<HTMLElement>(`[data-slot="${CSS.escape(id)}"]`);
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const finish = () => {
      setSlots(previous => ({ ...previous, [id]: result.winner }));
      setChange(null); setReel(null); setPending(false);
      locked.current = false;
      onBusyChange?.(false);
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
    if (!silent.current) burnAudio.current = playFolkSound('burn', .78);
    // the name burns off the board (heat 0.4 s, then the fire crosses the cell in 1.2 s); then the cell spins as a
    // reel of names that stops on the new winner, and fireworks burst out of it
    const cell = row?.querySelector<HTMLElement>('th');
    const fire = cell ? rowBurn(cell, { ignite: .4, run: 1.2 }) : null;
    burning.current = fire;
    const burnMs = 1700;
    landReel.current = () => {
      landReel.current = null;
      fire?.release(); burning.current = null;
      if (!silent.current) reelStop(.85);
      if (cell) cellFireworks(cell, (name: string) => {
        if (silent.current) return;
        if (name === 'launch') playFolkSound('launch', .38);
        else playFolkSound('burst', .62);
      });
      finish();
    };
    const timer = window.setTimeout(() => {
      if (!result.winner || !cell) { fire?.release(); burning.current = null; landReel.current = null; finish(); return; }
      const box = getComputedStyle(cell);
      const height = cell.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom);
      setReel({ height: Math.max(16, height) });
    }, burnMs);
    return () => {
      clearTimeout(timer); burnAudio.current?.pause(); burnAudio.current = null;
      landReel.current = null;
      // a finished fire keeps fading on its own; one cut short goes at once
      if (burning.current === fire) { fire?.stop(); burning.current = null; }
    };
  }, [change, onBusyChange]);

  // the reel shows over the scorch, no longer masked by the fire
  useLayoutEffect(() => {
    if (reel) burning.current?.unmask();
  }, [reel]);

  return <FolkScene art={plan.folkPrint ?? 'ruoc-rong'} effect={plan.effect} phase={printPhase} muted={muted} onFinish={onPrintEnd}
    sealed={seal && done && printPhase === 'result'}>
    <div className={styles.content} data-staged data-done={done || undefined}>
      <header className={styles.heading}>
        <h2 id="group-heading">Người trúng thưởng</h2>
        <span>{plan.winners.length} người</span>
      </header>
      <div className={styles.scroll} ref={scrollRef} role="region" tabIndex={0} aria-label="Danh sách người trúng" data-winner-scroll>
        <table><thead><tr><th scope="col">STT</th><th scope="col">Phòng ban</th><th scope="col">Người trúng</th><th scope="col" aria-label="Điểm danh" /></tr></thead>
          <tbody>{plan.winners.map((original, i) => {
            const id = original.drawId;
            const winner = Object.hasOwn(slots, id) ? slots[id] : original;
            const name = winner?.englishName?.trim() || winner?.name;
            const changing = change?.id === id;
            // as the reel starts, the department is drawn first: the new winner's department stamps into its cell
            const spinning = changing && reel && change.result.winner ? change.result.winner : null;
            const department = (spinning || winner)?.department?.trim() || '—';
            return <tr key={id} data-slot={id}>
              <td>{String(i + 1).padStart(2, '0')}</td>
              <td data-landed={landed > i * 2}><span data-target key={spinning || Object.hasOwn(slots, id) ? `new:${department}` : 'first'}
                className={spinning ? styles.replacementName : undefined}>{department}</span></td>
              <th scope="row" data-landed={landed > i * 2 + 1}>
                {changing && reel && change.result.winner ? <NameReel names={change.result.names} height={reel.height}
                  final={reelLabel(change.result.winner)} onTick={slow => { if (!silent.current) reelTick(.5, slow); }}
                  onStop={() => landReel.current?.()} /> : <>
                  <span data-target key={winner?.personId} className={Object.hasOwn(slots, id) ? styles.replacementName : undefined}>{name || 'Chưa có người thay thế'}</span>
                  {winner && name !== winner.name && <small>{winner.name}</small>}
                </>}
              </th>
              <td>{done && (winner ? <button type="button" className={styles.mark} aria-label={`Báo vắng ${winner.name}`} disabled={pending} onClick={() => report(winner)}>Vắng mặt</button> : <span className={styles.absent}>Đã báo vắng</span>)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <footer className={styles.footer} inert={!done}>
        <button className={styles.next} type="button" disabled={pending || !done} onClick={onNext}>Quay tiếp <ArrowRightIcon aria-hidden="true" /></button>
      </footer>
    </div>
    {printPhase === 'result' && !done && <GroupFireworks scrollRef={scrollRef} total={total} onLand={setLanded} muted={muted} timing={timing} />}
  </FolkScene>;
}

// how a winner shows in the name cell: the English name, with the full name under it when they differ
function reelLabel(winner: Winner) {
  const label = winner.englishName?.trim() || winner.name;
  return { label, sub: label !== winner.name ? winner.name : undefined };
}
