'use client';

import { useEffect, useMemo, useRef } from 'react';
import styles from './folk.module.css';

type Props = {
  // The group results show the winner only when the reel stops.
  names: string[];
  winnerName: string;
  duration: number;
  // the height of one name on the reel: the cell's own content height, so the cell does not change size
  height: number;
  // each name passing the window; slow: 0 while it races, towards 1 as it comes to rest
  onTick: (slow: number) => void;
  onStop: () => void;
};

// Keep the same split between the spin and the bounce at any duration.
const SPIN_SHARE = 2.3 / 2.68, OVERSHOOT = .42, EASE = 2.2;

/** The name cell spins and bounces to a stop before the group results reveal the winner. */
export function NameReel({ names, winnerName, duration, height, onTick, onStop }: Props) {
  const strip = useRef<HTMLSpanElement>(null);
  const tick = useRef(onTick), stop = useRef(onStop);
  useEffect(() => { tick.current = onTick; stop.current = onStop; }, [onTick, onStop]);
  const items = useMemo(() => {
    const pool = names.filter(name => name !== winnerName);
    const list = pool.length ? pool : ['—'];
    // every name once when there are enough of them, round again when there are few
    const count = Math.max(20, Math.min(list.length, 26));
    return Array.from({ length: count + 1 }, (_, i) => list[i % list.length]);
  }, [names, winnerName]);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const end = items.length - 1;
    const spin = duration * SPIN_SHARE;
    const start = performance.now();
    let frame = 0, passed = 0;
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      if (t >= duration) { stop.current(); return; }
      let y: number, speed: number;
      if (t < spin) {
        // Start fast, then slow to a little past the stopping point.
        const k = t / spin;
        y = (end + OVERSHOOT) * (1 - (1 - k) ** EASE);
        speed = EASE * (end + OVERSHOOT) * (1 - k) ** (EASE - 1) / spin;
      } else {
        // Bounce back to the stopping point.
        const k = (t - spin) / (duration - spin);
        y = end + OVERSHOOT * Math.cos(k * Math.PI * 1.5) * (1 - k);
        speed = 0;
      }
      el.style.transform = `translateY(${-y * height}px)`;
      // the faster it goes the more the names smear
      el.style.filter = speed > 4 ? `blur(${Math.min(2.5, (speed - 4) * .12)}px)` : '';
      const at = Math.floor(y + .5);
      if (at > passed) { passed = at; tick.current(Math.min(1, 1 - speed / 25)); }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [items, height, duration]);

  return <span className={styles.reel} style={{ height }} aria-hidden="true">
    <span className={styles.reelStrip} ref={strip}>
      {items.map((name, i) => <span key={i} className={styles.reelItem} style={{ height }}><span>{name}</span></span>)}
    </span>
  </span>;
}
