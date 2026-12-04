'use client';

// The two side LEDs of a three-LED wall (lib/screen.ts, Wall), driven by this machine together with the centre one:
// the show sits on the centre LED (applyScreen) and these panels fill the narrow LEDs at its sides with the texts set
// in Admin (Tiêu đề màn chiếu), or the title and the subtitle when a side has none. A panel is laid out at the side
// LED's own shape and squeezed like the show, so on a stretched signal the letters still come out right.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { fitScreen, type ScreenFit } from '@/lib/screen';
import styles from './led-sides.module.css';

export function LedSides({ left, right }: { left: string; right: string }) {
  const [fit, setFit] = useState<ScreenFit | null>(null);
  useEffect(() => {
    const update = () => setFit(fitScreen(window.innerWidth, window.innerHeight));
    update();
    // a wall saved in Admin reaches this tab as a resize (screen-check.tsx passes its storage event on)
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  if (!fit || fit.side <= 0) return null;
  const panel = (x: number): CSSProperties => ({ left: `${x}px`, width: `${fit.side}px`, transform: `scaleX(${fit.scaleX})` });
  return (
    <>
      <Panel text={left} style={panel(0)} />
      <Panel text={right} style={panel((fit.width - fit.side) * fit.scaleX)} />
    </>
  );
}

// A word never breaks: each line starts at its designed size and shrinks until its longest word fits the panel.
function fitLines(panel: HTMLElement) {
  panel.querySelectorAll<HTMLElement>('p').forEach((line) => {
    const base = Number(line.dataset.size);
    let size = base;
    line.style.fontSize = `${size}cqw`;
    while (line.scrollWidth > line.clientWidth + 1 && size > base * 0.35) {
      size -= base * 0.04;
      line.style.fontSize = `${size}cqw`;
    }
  });
}

function Panel({ text, style }: { text: string; style: CSSProperties }) {
  const [first, ...rest] = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    fitLines(panel);
    // again once the show's fonts are in (the fallback font has other widths)
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fitLines(panel); });
    return () => { live = false; };
  }, [text, style.width]);
  return (
    <aside ref={ref} className={styles.panel} style={style} aria-hidden="true">
      <div className={styles.glow} />
      <div className={styles.inner}>
        <span className={styles.rule} />
        <div className={styles.text}>
          {first && <p className={styles.main} data-size={15}>{first}</p>}
          {rest.map((line, i) => <p key={i} className={styles.sub} data-size={8.5}>{line}</p>)}
        </div>
        <span className={styles.rule} />
      </div>
    </aside>
  );
}
