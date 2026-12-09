'use client';

import { useEffect, useRef } from 'react';
import { winnerCard, loadWinnerCardAssets, drawWinnerCardEffect, drawWinnerCardBackground, drawWinnerCardForeground, drawNameSweep, LIVE_REVEALS, liveReveal, createRevealSound, CARD_STYLES, FALLBACK_TIER } from '@/engine/winner-card';
import { loadCanvasFonts } from '@/engine/fonts';
import type { RevealTiming, Tier } from '@/lib/types';

// All previews share one animation loop, and only those near the viewport are drawn in it.
const visible = new Set<(now: number) => void>();
let loop = 0;
// paused while a show page in this browser has a draw on screen (lib/show-busy.ts): the previews hold still
let paused = false;
function tick(now: number) {
  visible.forEach(draw => draw(now));
  loop = visible.size && !paused ? requestAnimationFrame(tick) : 0;
}
export function pausePreviews(pause: boolean) {
  paused = pause;
  if (pause) { cancelAnimationFrame(loop); loop = 0; }
  else if (!loop && visible.size) loop = requestAnimationFrame(tick);
}
// Double-click replays the show's name reveal on the preview. The replay starts as the card settles, so the
// department shows alone for a moment first. The LIVE_REVEALS cards play the show's own reveal (the tiger roars the
// name on, the water freezes, shatters and lets it rise); the other cards light it up after a short wait.
const REPLAY_FROM = 0.8, PLAIN_NAME = 2.2;
const isLive = (tier: Tier) => Boolean(LIVE_REVEALS[tier as keyof typeof LIVE_REVEALS]);
function show(draw: (now: number) => void) {
  visible.add(draw);
  if (!loop && !paused) loop = requestAnimationFrame(tick);
}

// timing: Settings.revealTiming for the replay (read when it starts); replay: a change plays the reveal once.
export default function CardPreview({ name, tier, timing, replay }: { name: string; tier: Tier; timing?: RevealTiming; replay?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const timingRef = useRef(timing);
  const replayRef = useRef<(() => void) | null>(null);
  useEffect(() => { timingRef.current = timing; }, [timing]);
  useEffect(() => { if (replay) replayRef.current?.(); }, [replay]);
  const style = CARD_STYLES[tier] || CARD_STYLES[FALLBACK_TIER];
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let active = true, card: ReturnType<typeof winnerCard> | null = null, scale = 0, onScreen = false;
    // the replay's two renders (without and with the name) and when it started
    // live: the card's live reveal, timed for the name it shows
    let replay: { t0: number; blank: ReturnType<typeof winnerCard>; full: ReturnType<typeof winnerCard>; live: ReturnType<typeof liveReveal> } | null = null;
    let voice: ReturnType<typeof createRevealSound> | undefined;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ctx = el.getContext('2d');
    const draw = (now: number) => {
      if (!card || !ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      // Card-space drawing, scaled down to the preview's on-screen pixels.
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const seconds = motion.matches ? 0 : now / 1000;
      // real: seconds into the reveal; age: the card's own clock, which a retimed reveal runs slower or faster
      const real = replay ? (now - replay.t0) / 1000 + (tier === 'water' ? 0 : REPLAY_FROM) : 0;
      const age = replay?.live ? replay.live.clock(real) : real;
      if (replay && real > (replay.live?.realEnd ?? PLAIN_NAME + 1)) { voice?.stop(); replay = null; update(); }
      if (replay) {
        voice?.sync(age, 1, replay.live?.speed(real) ?? 1, real);
        const { blank, full, live } = replay;
        // a live reveal uncovers the name itself; the other cards show it at once, with a flare
        const front = live ? live.front(age) : age >= PLAIN_NAME ? 1 : 0;
        if (live) {
          // the show's camera, with its shake
          const cam = live.camera(age), sh = cam.shake * 6;
          ctx.translate(cam.fx * card.w + (Math.random() - .5) * sh, cam.fy * card.h + (Math.random() - .5) * sh);
          ctx.scale(cam.z, cam.z);
          ctx.translate(-cam.fx * card.w, -cam.fy * card.h);
        }
        if (live) drawWinnerCardBackground(ctx, tier, now / 1000, card.w, card.h, age);
        ctx.drawImage((front >= 1 ? full : blank).canvas, 0, 0, card.w, card.h);
        if (front < 1) drawNameSweep(ctx, full, front, 0, 0, card.w, card.h);
        drawWinnerCardEffect(ctx, tier, now / 1000, card.w, card.h, live ? age : undefined, full);
        drawWinnerCardForeground(ctx, tier, seconds, card.w, card.h, live ? age : undefined, full);
        const landed = live ? live.name : PLAIN_NAME;
        if (tier !== 'water' && tier !== 'rooster' && age >= landed && age < landed + 0.9) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = (1 - (age - landed) / 0.9) * 0.6;
          ctx.drawImage(full.canvas, 0, 0, card.w, card.h);
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
        }
        return;
      }
      ctx.drawImage(card.canvas, 0, 0, card.w, card.h);
      if (!motion.matches) drawWinnerCardEffect(ctx, tier, now / 1000, card.w, card.h);
      drawWinnerCardForeground(ctx, tier, seconds, card.w, card.h, undefined, card);
    };
    const update = () => {
      if (!active || !card) return;
      if (motion.matches && replay) {
        voice?.stop(); replay = null;
      }
      if ((onScreen || replay) && !motion.matches) show(draw);
      else { visible.delete(draw); draw(performance.now()); }
    };
    // Rebuild the static card at the resolution the preview is displayed at.
    const make = (k: number, extra = {}) => winnerCard({ name: 'Ekko Huynh', vietnameseName: 'Huỳnh Đắc Tấn Đạt', info: 'AI', tier, ...extra }, k);
    // a live replay is built the way the show builds it (the tiger with its glowing letters, the water with its names apart)
    const replayAt = () => {
      if (!card || motion.matches) return;
      voice?.stop();
      const extra = { live: isLive(tier) }, full = make(scale, extra), live = liveReveal(tier, full, timingRef.current);
      voice = live?.sound() ?? undefined;
      replay = { t0: performance.now(), blank: make(scale, { ...extra, name: '', vietnameseName: '' }), full, live };
      show(draw);
    };
    el.addEventListener('dblclick', replayAt);
    replayRef.current = () => { if (card) replayAt(); };
    let width = 0;
    const build = () => {
      if (!active) return;
      if (!width) width = make(1).w;
      const next = Math.min(1, Math.ceil(el.getBoundingClientRect().width * devicePixelRatio) / width) || 1;
      if (card && next === scale) return;
      scale = next;
      voice?.stop();
      card = make(scale);
      replay = null;
      el.width = Math.round(card.w * scale);
      el.height = Math.round(card.h * scale);
      draw(motion.matches ? 0 : performance.now());
      update();
    };
    const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; update(); }, { rootMargin: '0px' });
    let resizeTimer = 0;
    const resized = new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = window.setTimeout(build, 150); });
    motion.addEventListener('change', update);
    Promise.all([loadCanvasFonts(), loadWinnerCardAssets()]).then(() => { build(); seen.observe(el); resized.observe(el); });
    return () => {
      voice?.stop();
      active = false; replayRef.current = null; visible.delete(draw); clearTimeout(resizeTimer); el.removeEventListener('dblclick', replayAt);
      seen.disconnect(); resized.disconnect(); motion.removeEventListener('change', update);
    };
  }, [name, tier]);
  return <figure className={`award-preview award-preview-${tier}`}><figcaption>{style.label}<span>{style.edition} / {style.rarity}</span></figcaption><canvas ref={canvas} className="card-preview" role="img" aria-label={`Xem trước thẻ ${name}`} title="Nhấp đúp để xem hiệu ứng hiện tên" /></figure>;
}
