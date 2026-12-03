'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { brandUrl } from '@/lib/brand';
import { sealStamp } from './folk-sound';
import styles from './folk.module.css';

// ms: a beat after the last name lands (the gong is ringing), the seal drops; it hits the cloth this long into its fall
const WAIT = 700, FALL = 430, SETTLE = 600;

/** The imperial seal 中獎名單 ("list of prize winners", read right column first) stamped onto the board. */
export function ImperialSeal({ muted }: { muted: boolean }) {
  const [stage, setStage] = useState<'wait' | 'drop' | 'hit' | 'rest'>('wait');
  // a few specks of ink thrown out by the blow, the same on every render
  const specks = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2 + Math.sin(i * 7.3) * .3, r = 7 + (i * 37 % 9);
    return { '--x': `${Math.cos(a) * r}cqh`, '--y': `${Math.sin(a) * r * .8}cqh`, '--s': `${.35 + (i * 13 % 5) * .12}cqh` } as CSSProperties;
  }), []);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setStage('rest'); return; }
    const timers = [
      window.setTimeout(() => setStage('drop'), WAIT),
      window.setTimeout(() => { setStage('hit'); if (!muted) sealStamp(.9); }, WAIT + FALL),
      window.setTimeout(() => setStage('rest'), WAIT + FALL + SETTLE),
    ];
    return () => timers.forEach(clearTimeout);
    // the seal falls once: muting later does not restart it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div className={styles.seal} data-stage={stage === 'wait' ? undefined : stage} role="img" aria-label="Ấn son Danh sách trúng thưởng">
    <img src={brandUrl('/brand/imperial-seal-v1.webp')} alt="" draggable={false} />
    {specks.map((style, i) => <span key={i} className={styles.sealSpeck} style={style} />)}
  </div>;
}
