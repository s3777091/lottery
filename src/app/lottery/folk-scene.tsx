'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { EffectId, FolkPrint } from '@/lib/types';
import { brandUrl } from '@/lib/brand';
import { ImperialSeal } from './imperial-seal';
import styles from './folk.module.css';

// v2: the source photo's logo is painted out of the paper margin.
export const printUrl = (art: FolkPrint) => brandUrl(`/brand/dong-ho-${art}-v2.webp`);
// 'still' shows the print at rest (the admin preview, before it is played).
export type PrintPhase = 'preload' | 'still' | 'print' | 'result';
type Stage = 'hold' | 'move' | 'zoom' | 'open' | 'done';

/**
 * AI films that carry Pháo Hoa Đêm Xuân straight into the print (tools/ai-folk-show.cjs):
 * bridge — starts on the clip's last frame; the character throws the firework spark and its trail repaints the
 *          town as the print, ending on the spark as the pearl. One per character, since the clips end differently.
 * spin   — the lottery spin: the dragon circles the pearl, snaps it (a held beat is baked in), the flag bearer
 *          whips the flag and the camera dives into it until the cloth lies flat: the winner board's background.
 * Sound is baked into both. `reveal` is the spin time (s) at which the cloth has settled.
 */
export type FolkFilm = { bridge: string; spin: string; flag: string; reveal: number };
export function folkFilm(art: FolkPrint, effect: EffectId): FolkFilm | null {
  if (art !== 'ruoc-rong' || !effect.startsWith('effect3-')) return null;
  const character = effect.endsWith('-male') ? 'male' : 'female';
  return {
    bridge: brandUrl(`/brand/dong-ho-${art}-bridge-${character}-v1.mp4`),
    spin: brandUrl(`/brand/dong-ho-${art}-spin-v1.mp4`),
    flag: brandUrl(`/brand/dong-ho-${art}-flag-v1.webp`),
    reveal: 6.3,
  };
}

// Where the camera enters each print (percent of the print) and how far it pushes in.
// Rước rồng: the seam between the two panels of the 清河 scroll.
const FOCUS: Record<FolkPrint, { x: number; y: number; zoom: number }> = {
  'ruoc-rong': { x: 43.3, y: 63.4, zoom: 5 },
};
// Look at the print, let the procession move, push in, then open the results (ms from the start of the scene).
const TIMELINE = { move: 1300, zoom: 2900, open: 4700, end: 7500 };
// The films never hold up the results longer than this, whatever the network or decoder does.
const FILM_LIMIT_MS = 20000;

type Props = {
  art: FolkPrint; effect: EffectId; phase: PrintPhase; muted?: boolean; onFinish: () => void; children: ReactNode;
  // every name is on the board: the imperial seal comes down by the foot of the flag
  sealed?: boolean;
};

export function FolkScene(props: Props) {
  const film = folkFilm(props.art, props.effect);
  return film ? <FilmScene {...props} film={film} /> : <PrintScene {...props} />;
}

/* ---------- after Pháo Hoa Đêm Xuân: bridge film → spin film → board on the flag ---------- */
function FilmScene({ art, phase, muted = false, onFinish, children, film, sealed = false }: Props & { film: FolkFilm }) {
  const bridgeRef = useRef<HTMLVideoElement>(null);
  const spinRef = useRef<HTMLVideoElement>(null);
  const mutedRef = useRef(muted);
  const [showing, setShowing] = useState<'none' | 'bridge' | 'spin'>('none');
  const ready = phase === 'result';

  // Fetch both films while the effect clip plays, so the bridge can start on its very next frame.
  useEffect(() => {
    bridgeRef.current?.load();
    spinRef.current?.load();
  }, [film.bridge, film.spin]);

  useEffect(() => {
    mutedRef.current = muted;
    for (const video of [bridgeRef.current, spinRef.current]) if (video) video.muted = muted;
  }, [muted]);

  useEffect(() => {
    if (phase !== 'print') return;
    const bridge = bridgeRef.current, spin = spinRef.current;
    if (!bridge || !spin || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onFinish(); return; }
    let finished = false;
    const finish = () => { if (!finished) { finished = true; onFinish(); } };
    // A film is only shown once it has a frame on screen; until then the frame under it (the effect clip's
    // last frame, then the bridge's last frame) stays visible, and the two are the same picture.
    const reveal = (video: HTMLVideoElement, which: 'bridge' | 'spin') => {
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => setShowing(which));
      else video.addEventListener('playing', () => setShowing(which), { once: true });
    };
    const start = async (video: HTMLVideoElement, which: 'bridge' | 'spin') => {
      reveal(video, which);
      video.currentTime = 0;
      video.muted = mutedRef.current;
      try {
        await video.play();
      } catch (error) {
        // Without a recent click the browser may refuse sound: play the film silently rather than not at all.
        if ((error as Error)?.name !== 'NotAllowedError' || video.muted) throw error;
        video.muted = true;
        await video.play();
      }
    };
    const onBridgeEnded = () => { start(spin, 'spin').catch(finish); };
    const onSpinTime = () => { if (spin.currentTime >= film.reveal) finish(); };
    bridge.addEventListener('ended', onBridgeEnded);
    bridge.addEventListener('error', finish);
    spin.addEventListener('timeupdate', onSpinTime);
    spin.addEventListener('ended', finish);
    spin.addEventListener('error', finish);
    const limit = window.setTimeout(finish, FILM_LIMIT_MS);
    start(bridge, 'bridge').catch(finish);
    // The spin keeps playing under the board after `finish`: its gong rings on over the flag's still frame.
    return () => {
      bridge.removeEventListener('ended', onBridgeEnded);
      bridge.removeEventListener('error', finish);
      spin.removeEventListener('timeupdate', onSpinTime);
      spin.removeEventListener('ended', finish);
      spin.removeEventListener('error', finish);
      window.clearTimeout(limit);
    };
  }, [phase, onFinish, film.reveal]);

  return <div className={styles.frame} hidden={phase === 'preload'}>
    <section className={`${styles.procession} ${styles.filmMode}`} data-art={art} aria-labelledby="group-heading">
      <div className={styles.cinema}>
        <video ref={bridgeRef} className={styles.reel16} src={film.bridge} preload="auto" playsInline
          data-on={showing !== 'none' || phase === 'still' || undefined} aria-label="Tranh Đông Hồ Rước rồng" />
        <video ref={spinRef} className={styles.reel16} src={film.spin} preload="auto" playsInline
          data-on={showing === 'spin' || undefined} aria-hidden="true" />
        {ready && <div className={styles.flagBoard} style={{ backgroundImage: `url(${film.flag})` }}>
          <div className={styles.flagPaper}>{children}</div>
          {sealed && <ImperialSeal muted={muted} />}
        </div>}
      </div>
    </section>
  </div>;
}

/* ---------- every other round: the print, the procession, the push-in, then the board ---------- */
function PrintScene({ art, phase, muted = false, onFinish, children, sealed = false }: Props) {
  const film = useRef<HTMLVideoElement>(null);
  const [stage, setStage] = useState<Stage>('hold');
  const shown: Stage = phase === 'result' ? 'done' : stage;
  const ready = shown === 'done';
  const opening = shown === 'open' || ready;

  useEffect(() => {
    if (phase !== 'print') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onFinish(); return; }
    const video = film.current;
    if (video) video.currentTime = 0;
    setStage('hold');
    // Timers drive the scene, so a film that stalls or fails to decode never holds up the results.
    const timers = [
      window.setTimeout(() => { setStage('move'); void video?.play().catch(() => {}); }, TIMELINE.move),
      window.setTimeout(() => setStage('zoom'), TIMELINE.zoom),
      window.setTimeout(() => setStage('open'), TIMELINE.open),
      window.setTimeout(onFinish, TIMELINE.end),
    ];
    return () => { timers.forEach(clearTimeout); video?.pause(); };
  }, [phase, onFinish]);

  const focus = FOCUS[art];
  const camera = {
    '--fx': `${focus.x}%`, '--fy': `${focus.y}%`,
    '--fxn': focus.x / 100, '--fyn': focus.y / 100, '--zoom': focus.zoom,
  } as CSSProperties;

  return <div className={styles.frame} hidden={phase === 'preload'}><section className={styles.procession} style={camera}
    data-art={art} data-stage={shown} aria-labelledby="group-heading">
    <div className={styles.scenery} style={{ backgroundImage: `url(${printUrl(art)})` }} />
    <div className={styles.painting}>
      <video ref={film} className={styles.film} src={brandUrl(`/brand/dong-ho-${art}-flag-v1.mp4`)}
        poster={printUrl(art)} preload="auto" muted playsInline
        aria-label="Tranh Đông Hồ Rước rồng" />
      {/* The v1 films were rendered from the print with the logo. That corner never moves, so the clean print covers it. */}
      <div className={styles.margin} style={{ backgroundImage: `url(${printUrl(art)})` }} aria-hidden="true" />
    </div>
    <div className={styles.vignette} aria-hidden="true" />
    {opening && <div className={styles.board}>
      <div className={styles.paper} inert={!ready} aria-hidden={!ready}>{children}</div>
      {ready && sealed && <ImperialSeal muted={muted} />}
    </div>}
    {shown === 'open' && <div className={styles.scrollArt} aria-hidden="true">
      <div className={styles.half}><span>清</span></div>
      <div className={styles.half}><span>河</span></div>
    </div>}
  </section></div>;
}
