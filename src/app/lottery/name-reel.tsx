'use client';

import { useEffect, useMemo, useRef } from 'react';
import styles from './folk.module.css';

type Props = {
  // the names that roll past (they repeat round the reel), and the winner it stops on
  names: string[];
  final: { label: string; sub?: string };
  // the height of one name on the reel: the cell's own content height, so the cell does not change size
  height: number;
  // each name passing the window; slow: 0 while it races, towards 1 as it comes to rest
  onTick: (slow: number) => void;
  onStop: () => void;
};

// seconds: the reel racing and slowing to the winner, then its little bounce back as it locks
const SPIN = 2.3, SETTLE = .38, OVERSHOOT = .42, EASE = 2.2;

/** The name cell as a lottery reel: names race past, slow, overshoot the winner a little and lock on it. */
export function NameReel({ names, final, height, onTick, onStop }: Props) {
  const strip = useRef<HTMLSpanElement>(null);
  const tick = useRef(onTick), stop = useRef(onStop);
  useEffect(() => { tick.current = onTick; stop.current = onStop; }, [onTick, onStop]);
  const items = useMemo(() => {
    const pool = names.filter(name => name !== final.label);
    const list = pool.length ? pool : [final.label];
    // every name once when there are enough of them, round again when there are few
    const count = Math.max(20, Math.min(list.length, 26));
    return Array.from({ length: count }, (_, i) => list[i % list.length]);
  }, [names, final.label]);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const end = items.length;
    const start = performance.now();
    let frame = 0, passed = 0;
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      let y: number, speed: number;
      if (t < SPIN) {
        // fast off the mark, then a long slowdown that runs a little past the winner
        const k = t / SPIN;
        y = (end + OVERSHOOT) * (1 - (1 - k) ** EASE);
        speed = EASE * (end + OVERSHOOT) * (1 - k) ** (EASE - 1) / SPIN;
      } else {
        // and springs back onto it
        const k = Math.min(1, (t - SPIN) / SETTLE);
        y = end + OVERSHOOT * Math.cos(k * Math.PI * 1.5) * (1 - k);
        speed = 0;
      }
      el.style.transform = `translateY(${-y * height}px)`;
      // the faster it goes the more the names smear
      el.style.filter = speed > 4 ? `blur(${Math.min(2.5, (speed - 4) * .12)}px)` : '';
      const at = Math.floor(y + .5);
      if (at > passed) { passed = at; tick.current(Math.min(1, 1 - speed / 25)); }
      if (t >= SPIN + SETTLE) { el.style.transform = `translateY(${-end * height}px)`; stop.current(); return; }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [items, height]);

  return <span className={styles.reel} style={{ height }} aria-hidden="true">
    <span className={styles.reelStrip} ref={strip}>
      {items.map((name, i) => <span key={i} className={styles.reelItem} style={{ height }}><span>{name}</span></span>)}
      <span className={styles.reelItem} data-final style={{ height }}><span>{final.label}</span>{final.sub && <small>{final.sub}</small>}</span>
    </span>
  </span>;
}
