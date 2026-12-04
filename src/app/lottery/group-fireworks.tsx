'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { FX } from '@/engine/fx';
import { flagGap } from '@/engine/timing';
import type { RevealTiming } from '@/lib/types';
import { brandUrl } from '@/lib/brand';
import { playFolkSound, prepareFolkSound } from './folk-sound';
import styles from './folk.module.css';

type Props = {
  scrollRef: RefObject<HTMLDivElement | null>;
  total: number;
  onLand: (count: number) => void;
  muted: boolean;
  timing?: RevealTiming;
};

// The designed wait before the next pair of rockets (the first waits a little longer for the board to settle).
export const FLAG_GAP = .28;
export const FLAG_NAME_DELAY = 1.5;

export function GroupFireworks({ scrollRef, total, onLand, muted, timing }: Props) {
  // Apply timing changes starting with the next pair.
  const timingRef = useRef(timing);
  useEffect(() => { timingRef.current = timing; }, [timing]);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const departmentRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLElement>(null);
  const silent = useRef(muted);
  const sounds = useRef<HTMLAudioElement[]>([]);
  useEffect(() => {
    silent.current = muted;
    for (const audio of sounds.current) audio.muted = muted;
  }, [muted]);

  useEffect(() => {
    const stage = stageRef.current!, canvas = canvasRef.current!, popup = popupRef.current!;
    const department = departmentRef.current!, name = nameRef.current!;
    const scroll = scrollRef.current!;
    const targets = scroll.querySelectorAll<HTMLElement>('[data-target]');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const ctx = canvas.getContext('2d');
    if (motion.matches || !ctx || targets.length !== total) { onLand(total); return; }

    const departmentWhistle = prepareFolkSound('launch', .45);
    const nameWhistle = prepareFolkSound('launch', .33);
    const departmentBoom = prepareFolkSound('burst', .63);
    const nameBoom = prepareFolkSound('burst', .82);
    const departmentFlight = .66, nameFlight = .72;
    nameWhistle.preservesPitch = false;
    // A Tết lion-dance drum bed loops under the round: it starts with the first rockets and stops (on unmount) as the
    // finale's drum hits and gong take over.
    const drums = prepareFolkSound('drums', .42);
    drums.loop = true;
    drums.muted = silent.current;
    sounds.current = [departmentWhistle, nameWhistle, departmentBoom, nameBoom, drums];
    const fx = new FX(480);
    // Use the same 1920-wide coordinates as the clip and keep the DOM lettering at native resolution.
    const width = 1920;
    let height = 1080;
    function resize() {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      // the layout box's own shape (before the show's screen correction squeezes it), so bursts stay round on the wall
      height = width * (stage.offsetHeight || rect.height) / (stage.offsetWidth || rect.width);
      canvas.width = Math.min(width, Math.ceil(rect.width * window.devicePixelRatio));
      canvas.height = Math.round(canvas.width * height / width);
      ctx!.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);

    let frame = 0, previous = performance.now(), elapsed = 0, index = 0;
    let phase: 'wait' | 'launch' | 'department' | 'pair' | 'flight' | 'impact' = 'wait';
    let hold = 0;
    let nameShot: { x: number; duration: number; wait: number } | null = null;
    const colors = ['gold', 'pink', 'cyan', 'purple', 'green', 'red', 'blue', 'amber'];
    let previousColor = '';
    function enter(next: typeof phase) {
      phase = next;
      stage.dataset.phase = next;
      elapsed = 0;
    }
    function sound(audio: HTMLAudioElement) {
      if (silent.current) return;
      audio.currentTime = 0;
      void audio.play().catch(() => {});
    }
    function launchPair() {
      const target = targets[index];
      // Scroll just the board, including in the admin preview. Keep the sticky header clear.
      const row = target.closest('tr')!.getBoundingClientRect();
      const viewport = scroll.getBoundingClientRect();
      const top = viewport.top + scroll.querySelector('thead')!.getBoundingClientRect().height;
      if (row.top < top) scroll.scrollTop += row.top - top;
      else if (row.bottom > viewport.bottom) scroll.scrollTop += row.bottom - viewport.bottom;
      popup.style.removeProperty('transform');
      for (const [line, cell] of [[department, target], [name, targets[index + 1]]]) {
        const text = cell.textContent || '—';
        line.textContent = text;
        line.style.fontSize = `${Math.min(line === name ? 7 : 4.4, 30 / Math.sqrt(text.length))}cqw`;
      }
      hold = Math.min(2.5, 1.15 + (name.textContent!.length + department.textContent!.length) * .013);
      const left = width * (.025 + Math.random() * .15);
      const right = width * (.825 + Math.random() * .15);
      const departmentFromLeft = Math.random() < .5;
      const nameDelay = timingRef.current?.['flag.nameDelay']?.seconds ?? FLAG_NAME_DELAY;
      nameShot = {
        x: departmentFromLeft ? right : left,
        duration: Math.min(nameFlight, nameDelay),
        wait: Math.max(0, nameDelay - nameFlight),
      };
      enter('launch');
      if (!index) void drums.play().catch(() => {});
      shoot(department, departmentFromLeft ? left : right, departmentFlight, false);
    }
    function shoot(label: HTMLElement, x0: number, duration: number, isName: boolean) {
      const palette = colors.filter(color => color !== previousColor);
      const color = palette[Math.floor(Math.random() * palette.length)];
      previousColor = color;
      const bounds = stage.getBoundingClientRect();
      const line = label.getBoundingClientRect();
      const tx = (line.left + line.width / 2 - bounds.left) * width / bounds.width;
      const ty = (line.top + line.height / 2 - bounds.top) * height / bounds.height;
      function burst() {
        fx.shell(tx, ty, { c: color, c2: 'white', n: 135, spd: 580, s: [2, 3.5] });
        sound(isName ? nameBoom : departmentBoom);
        enter(isName ? 'pair' : 'department');
      }
      if (duration === 0) { burst(); return; }
      if (isName) nameWhistle.playbackRate = departmentFlight / Math.max(.33, duration);
      sound(isName ? nameWhistle : departmentWhistle);
      fx.rocket({ x0, y0: height * .99, tx, ty, dur: duration, seq: [color], onBurst: burst });
    }
    function fly(progress: number) {
      const rect = stage.getBoundingClientRect();
      const first = targets[index].getBoundingClientRect(), last = targets[index + 1].getBoundingClientRect();
      const dx = (first.left + last.right) / 2 - (rect.left + rect.width / 2);
      const dy = (first.top + last.bottom) / 2 - (rect.top + rect.height / 2);
      const scale = Math.min(.22, last.height / Math.max(1, name.offsetHeight));
      const t = progress ** 2.5;
      // dx, dy are on the screen; the popup moves in the layout box, which the screen correction may squeeze
      const sx = rect.width / (stage.offsetWidth || rect.width), sy = rect.height / (stage.offsetHeight || rect.height);
      popup.style.transform = `translate(${dx * t / sx}px, ${dy * t / sy}px) scale(${1 + (scale - 1) * t})`;
      if (progress < 1) return;
      fx.ring(width / 2 + dx * width / rect.width, height / 2 + dy * height / rect.height, 'amber', 58, .28);
      onLand(index + 1);
      enter('impact');
    }
    // the wait before the pair at index: the first is fixed; the rest follow flag.gap and its pace over the list
    function wait() {
      if (!index) return .65;
      const set = timingRef.current?.['flag.gap'];
      return flagGap(set?.seconds ?? FLAG_GAP, set?.curve, index / 2 - 1, total / 2 - 1);
    }
    function tick(now: number) {
      if (motion.matches) { onLand(total); return; }
      const dt = Math.min(.08, Math.max(0, now - previous) / 1000);
      previous = now;
      elapsed += dt;
      if (phase === 'wait' && elapsed >= wait()) launchPair();
      else if (phase === 'pair' && elapsed >= hold) enter('flight');
      else if (phase === 'flight') fly(Math.min(1, elapsed / .38));
      else if (phase === 'impact' && elapsed >= .1) {
        index += 2;
        if (index === total && !silent.current) playFolkSound('gong', .8);
        onLand(index);
        enter('wait');
      }
      fx.update(dt);
      // Keep the name rocket's flight short even when the department stays on screen longer.
      if (phase === 'department' && nameShot && elapsed >= nameShot.wait) {
        shoot(name, nameShot.x, nameShot.duration, true);
        nameShot = null;
      }
      ctx!.clearRect(0, 0, width, height);
      fx.draw(ctx, true);
      if (index < total) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); fx.clear();
      for (const audio of sounds.current) audio.pause();
      sounds.current = [];
    };
  }, [scrollRef, total, onLand]);

  return <div className={styles.fireworks} ref={stageRef} aria-hidden="true">
    <canvas ref={canvasRef} />
    <div ref={popupRef} className={styles.popup} style={{ backgroundImage: `url(${brandUrl('/brand/dong-ho-ruoc-rong-flag-v1.webp')})` }}>
      <div className={styles.popupDepartment}><span>Phòng ban</span><strong ref={departmentRef} /></div>
      <div className={styles.popupName}><span>Người trúng</span><strong ref={nameRef} /></div>
    </div>
  </div>;
}
