'use client';

// Screen test for the rehearsal at the venue (key C on the show page).
//
// "Đo màn hình" (click, or D): the show goes fullscreen and a ball flies out to each of the four corners of the real
// screen and back, leaving a glowing trail drawn the way the show draws its cards and sparks. Meanwhile the page
// measures what the browser can know: the signal it is given, the refresh rate and how fast this machine draws. From
// that it sets how sharp the cards and names are drawn on this machine (lib/screen.ts, overlayWidth).
//
// What no browser can know is what the LED processor does with the signal afterwards (stretch it, cut its edges). So
// the last step asks the person looking at the wall: are all four corner numbers there, and is the ball round? The
// buttons (or the arrow keys) reshape the show until it is, and the show keeps that shape on this machine.
import { useEffect, useRef, useState } from 'react';
import { OVERLAY_KEY, SCREEN_KEY, WALL_KEY, fitScreen, screenAspect, setOverlayWidth, setScreenAspect, storedOverlayWidth, type ScreenFit } from '@/lib/screen';
import { machineQuality } from '@/lib/quality';
import { exactResolution, hzText, refreshRate } from '@/lib/display-advice';
import styles from './screen-check.module.css';

type Info = { fit: ScreenFit; vw: number; vh: number; dpr: number; stored: boolean };
const read = (): Info => ({
  fit: fitScreen(window.innerWidth, window.innerHeight), vw: window.innerWidth, vh: window.innerHeight,
  dpr: window.devicePixelRatio || 1, stored: screenAspect() !== null,
});
const ratio = (a: number) => {
  // a familiar name for the common shapes
  const known: [number, string][] = [[16 / 9, '16:9'], [16 / 10, '16:10'], [4 / 3, '4:3'], [21 / 9, '21:9'], [32 / 9, '32:9'], [2, '2:1'], [3, '3:1'], [4, '4:1']];
  const hit = known.find(([k]) => Math.abs(k - a) / k < 0.006);
  return `${a.toFixed(3)}${hit ? ` (${hit[1]})` : ''}`;
};

export type Measure = {
  vw: number; vh: number; dpr: number; screenW: number; screenH: number; fullscreen: boolean;
  /** refresh rate from the frame timestamps (lib/display-advice.ts): exact to a few thousandths of a hertz */
  hz: number; hzErr: number; hzNominal: number | null; frameMs: number; slow: number; workMs: number; canvasW: number;
  /** the run's surface in device pixels, as the GPU draws it (fullscreen: the whole signal) */
  pxW: number; pxH: number;
  /** null: the run cannot be trusted (the page was hidden, or frames came far too slowly), nothing is changed */
  overlay: number | null;
};
type Mode = 'pattern' | 'measure' | 'result';

export function ScreenCheck() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('pattern');
  const [info, setInfo] = useState<Info | null>(null);
  const [result, setResult] = useState<Measure | null>(null);

  useEffect(() => {
    const update = () => setInfo(read());
    // a shape saved in Admin (another tab) applies at once
    const onStorage = (e: StorageEvent) => { if (e.key === SCREEN_KEY || e.key === OVERLAY_KEY || e.key === WALL_KEY) window.dispatchEvent(new Event('resize')); };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('storage', onStorage); };
  }, []);

  const nudge = (step: number) => setScreenAspect((screenAspect() ?? window.innerWidth / window.innerHeight) * step);
  const startMeasure = () => {
    setResult(null);
    if (!document.fullscreenElement) {
      // The measurement must see the whole output, so it asks for fullscreen (the click allows the request). It starts
      // on a timer, not on the request: a browser may leave it pending, and a late switch only restarts the run.
      document.documentElement.requestFullscreen?.().catch(() => {});
      window.setTimeout(() => setMode('measure'), 450);
    } else setMode('measure');
  };

  useEffect(() => {
    // Capture phase: while the test is open its keys never reach the show (no spin on Space, no effect on 0-7).
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (!open) {
        if (key === 'c' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setMode('pattern'); setOpen(true); }
        return;
      }
      if (key === 'f') return; // fullscreen still works
      e.preventDefault();
      e.stopImmediatePropagation();
      if (mode === 'measure') return; // let the run finish
      if (key === 'c' || key === 'escape') setOpen(false);
      else if (key === 'd') startMeasure();
      else if (key === 'r') setScreenAspect(null);
      else if (key === 'arrowleft' || key === 'arrowright') {
        const step = e.shiftKey ? 1.002 : 1.01;
        nudge(key === 'arrowright' ? step : 1 / step);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, mode]);

  if (!open || !info) return null;
  const { fit, vw, vh, dpr, stored } = info;

  if (mode === 'measure') return <div className={styles.check} role="dialog" aria-label="Đang đo màn hình">
    <BallRun fit={fit} onDone={(m) => { if (m.overlay) setOverlayWidth(m.overlay); setResult(m); setMode('result'); }} />
  </div>;

  if (mode === 'result' && result) return <div className={styles.check} role="dialog" aria-label="Kết quả đo màn hình">
    <Corners fit={fit} />
    {/* the ball to judge, beside the panel so nothing covers it */}
    <div className={styles.circle} style={{ width: fit.height * 0.5, height: fit.height * 0.5, left: Math.min(fit.width * 0.25, fit.height * 0.45) }} />
    <MeasureResult m={result} fit={fit} stored={stored}
      onNudge={nudge} onReset={() => setScreenAspect(null)} onAgain={startMeasure} onClose={() => setOpen(false)} />
  </div>;

  const stage = { width: fit.stageW, height: fit.stageH, left: (fit.width - fit.stageW) / 2, top: (fit.height - fit.stageH) / 2 };
  const tile = fit.stageH / 9;
  return <div className={styles.check} role="dialog" aria-label="Kiểm tra tỷ lệ màn hình">
    <div className={styles.edge} />
    <div className={styles.stage} style={{ ...stage, backgroundSize: `${tile}px ${tile}px` }}>
      <div className={styles.circle} style={{ width: fit.stageH * 0.8, height: fit.stageH * 0.8 }} />
      {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => (
        <div key={`${x}${y}`} className={styles.dot} style={{ width: tile * 1.6, height: tile * 1.6, left: x ? fit.stageW - tile * 1.9 : tile * 0.3, top: y ? fit.stageH - tile * 1.9 : tile * 0.3 }} />
      ))}
      <div className={styles.panel}>
        <strong>Kiểm tra tỷ lệ màn hình</strong>
        <p>Các hình tròn phải tròn đều, các ô lưới phải vuông. Viền xanh là mép màn hình thật, viền vàng là khung hình 16:9.</p>
        <dl>
          <dt>Cửa sổ trình duyệt</dt><dd>{vw}×{vh} · {Math.round(vw * dpr)}×{Math.round(vh * dpr)} điểm ảnh</dd>
          <dt>Tỷ lệ màn hình thật</dt><dd>{ratio(fit.aspect)} · {stored ? 'đã chỉnh' : 'theo cửa sổ'}</dd>
          <dt>Bù kéo giãn ngang</dt><dd>{fit.corrected ? `×${fit.scaleX.toFixed(3)}` : 'không'}</dd>
        </dl>
        <button type="button" className={`btn gold ${styles.measure}`} onClick={startMeasure}>Đo màn hình</button>
        <p className={styles.keys}>
          <kbd>D</kbd> đo tự động · Tròn bè ngang: <kbd>→</kbd> · Tròn cao hơn rộng: <kbd>←</kbd> · giữ <kbd>Shift</kbd> để chỉnh nhỏ<br />
          <kbd>R</kbd> về theo cửa sổ · <kbd>C</kbd> đóng
        </p>
      </div>
    </div>
  </div>;
}

/* ---------- the corner numbers: the edge of the real screen ---------- */
export function Corners({ fit }: { fit: ScreenFit }) {
  const s = fit.height * 0.1;
  return <>{[[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y], i) => (
    <div key={i} className={styles.corner} style={{ width: s, height: s, fontSize: s * 0.62, left: x ? fit.width - s : 0, top: y ? fit.height - s : 0 }}>{i + 1}</div>
  ))}</>;
}

/* ---------- the run: a ball out to each corner and back, drawn like the show draws ---------- */
const LEG = 0.62, LEGS = 8, INTRO = 0.35;
export function BallRun({ fit, onDone }: { fit: ScreenFit; onDone: (m: Measure) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext('2d')!;
    const rect = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    // The exact device pixels under the canvas: no rounding of a fractional scale (125%, 175%) or a page zoom.
    let pxW = Math.round(rect.width * dpr), pxH = Math.round(rect.height * dpr);
    const box = new ResizeObserver(([e]) => {
      const d = e.devicePixelContentBoxSize?.[0];
      if (d) { pxW = d.inlineSize; pxH = d.blockSize; }
    });
    try { box.observe(canvas, { box: 'device-pixel-content-box' }); } catch { /* a browser without it keeps the estimate */ }
    // the same size the show's overlay would use at most (2560), in the layout box's own shape
    const W = fit.width, H = fit.height;
    canvas.width = Math.max(1, Math.round(Math.min(2560, rect.width * dpr)));
    canvas.height = Math.max(1, Math.round(canvas.width * H / W));
    const k = canvas.width / W;
    // a card-sized texture blitted every frame, as the show blits the winner card
    const tex = document.createElement('canvas');
    tex.width = Math.round(fit.stageW * k * 0.7); tex.height = Math.round(fit.stageH * k * 0.5);
    {
      const t = tex.getContext('2d')!, g = t.createLinearGradient(0, 0, tex.width, tex.height);
      g.addColorStop(0, '#5b1d0c'); g.addColorStop(0.5, '#f6c96a'); g.addColorStop(1, '#3b1206');
      t.fillStyle = g; t.fillRect(0, 0, tex.width, tex.height);
    }
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 64;
    {
      const s = sprite.getContext('2d')!, g = s.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, '#fff8e0'); g.addColorStop(0.3, '#ffc65acc'); g.addColorStop(1, '#ff7a1a00');
      s.fillStyle = g; s.fillRect(0, 0, 64, 64);
    }
    const R = H * 0.06;
    const corners = [[R, R], [W - R, R], [W - R, H - R], [R, H - R]];
    const center = [W / 2, H / 2];
    const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    type P = { x: number; y: number; vx: number; vy: number; life: number; s: number };
    const ps: P[] = [];
    const hits: number[] = [];
    const iv: number[] = [], work: number[] = [], stamps: number[] = [];
    let t0 = 0, last = 0, frame = 0, hitFlash = -1, hidden = document.hidden;
    const onHide = () => { if (document.hidden) hidden = true; };
    document.addEventListener('visibilitychange', onHide);
    // The run always ends: a frame that throws, or a browser that stops drawing (a hidden or covered window), ends
    // it as a measurement that changed nothing, never as a black screen that stays.
    let ended = false;
    const end = (m: Measure) => { if (!ended) { ended = true; cancelAnimationFrame(frame); window.clearTimeout(watchdog); done.current(m); } };
    const failed = (): Measure => ({
      vw: window.innerWidth, vh: window.innerHeight, dpr, screenW: screen.width, screenH: screen.height,
      fullscreen: Boolean(document.fullscreenElement), hz: 0, hzErr: 0, hzNominal: null, frameMs: 0, slow: 0, workMs: 0,
      canvasW: canvas.width, pxW, pxH, overlay: null,
    });
    const watchdog = window.setTimeout(() => end(failed()), (INTRO + LEGS * LEG) * 1000 + 6000);
    const safe = (now: number) => { try { draw(now); } catch { end(failed()); } };
    const draw = (now: number) => {
      const w0 = performance.now();
      if (!t0) t0 = last = now;
      const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000);
      if (last !== now && t > INTRO) iv.push(now - last);
      if (t > INTRO) stamps.push(now);
      last = now;
      const run = Math.max(0, t - INTRO), leg = Math.min(LEGS - 1, Math.floor(run / LEG)), p = Math.min(1, (run - leg * LEG) / LEG);
      const corner = corners[leg >> 1], out = leg % 2 === 0;
      const [ax, ay] = out ? center : corner, [bx, by] = out ? corner : center;
      const e = ease(p), x = ax + (bx - ax) * e, y = ay + (by - ay) * e;
      // the ball reached the corner as its way back begins
      if (!out && !hits.includes(leg >> 1)) { hits.push(leg >> 1); hitFlash = t; }
      // trail: glowing sparks, like the show's
      for (let i = 0; i < 14; i++) ps.push({ x, y, vx: (Math.random() - .5) * R * 6, vy: (Math.random() - .5) * R * 6, life: 0.7, s: R * (0.25 + Math.random() * 0.5) });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.globalAlpha = 0.16;
      ctx.drawImage(tex, (W - tex.width / k) / 2, (H - tex.height / k) / 2, tex.width / k, tex.height / k);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      for (let i = ps.length - 1; i >= 0; i--) {
        const q = ps[i];
        q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt;
        if (q.life <= 0) { ps.splice(i, 1); continue; }
        ctx.globalAlpha = q.life / 0.7;
        ctx.drawImage(sprite, q.x - q.s, q.y - q.s, q.s * 2, q.s * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // corner flash on each hit
      if (hitFlash >= 0 && t - hitFlash < 0.4) {
        const [cx, cy] = corners[hits[hits.length - 1]], a = 1 - (t - hitFlash) / 0.4;
        ctx.strokeStyle = `rgba(56,198,255,${a})`; ctx.lineWidth = R * 0.15;
        ctx.beginPath(); ctx.arc(cx, cy, R * (1 + (1 - a) * 2.5), 0, Math.PI * 2); ctx.stroke();
      }
      // the ball
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#38c6ff'; ctx.lineWidth = R * 0.12; ctx.stroke();
      if (t > INTRO) work.push(performance.now() - w0);
      if (run < LEGS * LEG + 0.15) { frame = requestAnimationFrame(safe); return; }
      // ---- the numbers ----
      const sorted = [...iv].sort((a, b) => a - b), median = sorted[sorted.length >> 1] || 16.7;
      const rate = refreshRate(stamps);
      const slow = iv.filter((v) => v > median * 1.6).length / Math.max(1, iv.length);
      const ws = [...work].sort((a, b) => a - b), workMs = ws[Math.floor(ws.length * 0.95)] || 0;
      // A run the page did not show smoothly (hidden, in the background, or under 25 frames a second) says nothing
      // about the show: it changes nothing (40 ms still lets a 30 Hz signal through). Otherwise: sharp when the machine
      // keeps its frames at the screen's own rate, smaller when it drops them.
      const valid = !hidden && iv.length >= 30 && median <= 40 && rate !== null;
      const overlay = !valid ? null : slow <= 0.05 && workMs < 8 ? 2560 : slow <= 0.15 ? 1920 : 1280;
      end({
        vw: window.innerWidth, vh: window.innerHeight, dpr, screenW: screen.width, screenH: screen.height,
        fullscreen: Boolean(document.fullscreenElement), hz: rate?.hz ?? 0, hzErr: rate?.err ?? 0, hzNominal: rate?.nominal ?? null,
        frameMs: Math.round(median * 100) / 100, slow: Math.round(slow * 1000) / 10, workMs: Math.round(workMs * 10) / 10,
        canvasW: canvas.width, pxW, pxH, overlay,
      });
    };
    frame = requestAnimationFrame(safe);
    return () => {
      ended = true; cancelAnimationFrame(frame); window.clearTimeout(watchdog); box.disconnect();
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [fit]);
  return <>
    <Corners fit={fit} />
    <canvas ref={ref} className={styles.run} />
    <p className={styles.running}>Đang đo màn hình…</p>
  </>;
}

/* ---------- what was measured, and the question only the person at the wall can answer ---------- */
function MeasureResult({ m, fit, stored, onNudge, onReset, onAgain, onClose }: {
  m: Measure; fit: ScreenFit; stored: boolean;
  onNudge: (step: number) => void; onReset: () => void; onAgain: () => void; onClose: () => void;
}) {
  const quality = machineQuality() || '2k';
  // the window, not the run's canvas: on a corrected wall the show (and the canvas in it) is squeezed
  const { width: devW, height: devH, name } = exactResolution(m.vw * m.dpr, m.vh * m.dpr);
  const sharp = Math.min(storedOverlayWidth() ?? 2560, quality === '2k' ? 2560 : 1920, Math.round(fit.stageW * m.dpr));
  const machine = m.overlay === null ? 'không đo được' : m.overlay === 2560 ? 'Tốt' : m.overlay === 1920 ? 'Khá' : 'Yếu';
  return <div className={`${styles.panel} ${styles.result}`}>
    <strong>Kết quả đo màn hình</strong>
    <dl>
      <dt>Tín hiệu máy xuất ra</dt><dd>{devW}×{devH} điểm ảnh{name ? ` · ${name}` : ''} · {ratio(devW / devH)}</dd>
      <dt>Màn hình hệ điều hành báo</dt><dd>{m.screenW}×{m.screenH} · DPR {m.dpr}</dd>
      <dt>Toàn màn hình</dt><dd>{m.fullscreen ? 'có' : 'không (nhấn F rồi đo lại)'}</dd>
      <dt>Tần số quét</dt><dd>{m.overlay === null ? '—' : `${hzText(m.hz)} Hz ±${hzText(Math.max(0.01, m.hzErr * 2))}${m.hzNominal ? ` (chuẩn ${hzText(m.hzNominal, 3)} Hz)` : ''}`}</dd>
      <dt>Tốc độ vẽ của máy</dt><dd>{machine} · {m.frameMs} ms/khung · {m.slow}% khung chậm</dd>
      <dt>Thẻ và tên vẽ ở</dt><dd>{sharp} px {sharp >= 2560 ? '(nét nhất)' : ''}</dd>
      <dt>Tỷ lệ đang dùng</dt><dd>{ratio(fit.aspect)} · {stored ? 'đã chỉnh' : 'theo tín hiệu'}{fit.corrected ? ` · bù ×${fit.scaleX.toFixed(3)}` : ''}</dd>
    </dl>
    {m.overlay === null && <p className={styles.warn}>Trang không được vẽ liên tục trong lúc đo (cửa sổ bị ẩn, bị che hoặc máy quá chậm), nên chưa đổi gì. Hãy để trang hiện toàn màn hình rồi đo lại.</p>}
    {m.overlay !== null && m.overlay < 2560 && quality === '2k' && <p className={styles.warn}>Máy này vẽ chậm: nên chọn gói hiệu ứng 1080p trong Admin.</p>}
    <p className={styles.ask}>Bây giờ hãy nhìn lên màn LED:</p>
    <ol className={styles.steps}>
      <li>Thấy đủ 4 số <b>1 2 3 4</b> ở 4 góc? Nếu thiếu, màn LED đang cắt mép hình: nhờ kỹ thuật tắt chế độ overscan hoặc chỉnh lại scaling của bộ xử lý.</li>
      <li>Quả cầu ở giữa có tròn đều không?</li>
    </ol>
    <div className={styles.actions}>
      <button type="button" className="btn ghost" onClick={() => onNudge(1 / 1.03)}>Cao hơn rộng</button>
      <button type="button" className="btn gold" onClick={onClose}>Tròn đều, xong</button>
      <button type="button" className="btn ghost" onClick={() => onNudge(1.03)}>Bè ngang</button>
    </div>
    <p className={styles.keys}>
      Bấm đến khi quả cầu tròn đều · chỉnh nhỏ bằng <kbd>←</kbd> <kbd>→</kbd> (giữ <kbd>Shift</kbd> nhỏ hơn nữa)<br />
      <button type="button" className={styles.link} onClick={onAgain}>Đo lại</button> · <button type="button" className={styles.link} onClick={onReset}>Về theo tín hiệu</button>
    </p>
  </div>;
}
