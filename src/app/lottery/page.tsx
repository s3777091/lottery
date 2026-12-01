'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { ArrowRightIcon, GearIcon, SpeakerLoudIcon, SpeakerOffIcon, EnterFullScreenIcon, ExitFullScreenIcon } from '@radix-ui/react-icons';
import type { DrawPlan, EffectId, ShowState, VideoQuality, Winner } from '@/lib/types';
import { EFFECT_IDS, SINGLE_DRAW_CHOICES, plannedEffect, plannedWinnerCount, usesFolkPrint } from '@/lib/types';
import { loadWinnerCardAssets } from '@/engine/winner-card';
import { loadCanvasFonts } from '@/engine/fonts';
import { ASSET_V, clipUrl, downloadClip, storedClip } from '@/lib/clips';
import { preloadBrand } from '@/lib/brand';
import { QUALITY_KEY, machineQuality } from '@/lib/quality';
import { printUrl } from './folk-scene';
import { GroupResults } from './group-results';

type Phase = 'idle' | 'loading' | 'playing' | 'print' | 'result';
type Pick = EffectId | 'random' | null;
type EffectData = { id: EffectId; video: string; vortex: number; moon: number; duration: number; fps: number; columns: unknown[] };
type Playback = { clipAbort: AbortController; video?: HTMLVideoElement; finishClip?: () => void; hasPrint?: boolean };
type OverlayApi = {
  resize(w: number, h: number, renderWidth?: number): void;
  setup(d: EffectData, p: DrawPlan, title: string, hideWinnerName?: boolean): void;
  start(video: HTMLVideoElement, onReveal: (needsWinnerList: boolean) => void, onClipEnd: () => void): void;
  skipTo(time: number): void;
  replayWaterAt(clientX: number, clientY: number): void;
  clear(): void;
  destroy(): void;
  perfStart(meta: Record<string, unknown>): void;
  perfReport(stop?: boolean): Record<string, unknown> | null;
};

/* ---------- playback trace, sent to the server log ---------- */
// Stutter and freezes happen only on show machines, so each draw is measured there, from the moment
// QUAY is pressed: the steps of the start (with their times), every frame's interval and long tasks,
// and the overlay's own numbers. A part is sent every 2 s, so even a page that freezes leaves data.
type Trace = { id: string; t0: number; marks: [string, number][]; secs: Record<number, [number, number]>; lt: [number, number][]; part: number; raf: number; timer: number; obs?: PerformanceObserver; last: number };
let trace: Trace | null = null;
const traceMark = (name: string) => { if (trace) trace.marks.push([name, Math.round(performance.now() - trace.t0)]); };
const traceSend = (engine: OverlayApi | null, final: boolean) => {
  const tr = trace;
  if (!tr) return;
  const body = JSON.stringify({
    trace: tr.id, part: tr.part++, final, ms: Math.round(performance.now() - tr.t0), marks: tr.marks,
    // per second since QUAY: [frames, longest frame ms]
    secs: tr.secs, longTasks: tr.lt.slice(-40), overlay: engine?.perfReport(final) ?? null,
  });
  if (body.length < 30_000) void fetch('/api/perf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  if (final) {
    cancelAnimationFrame(tr.raf);
    clearInterval(tr.timer);
    tr.obs?.disconnect();
    trace = null;
  }
};
const traceStart = (engine: OverlayApi | null) => {
  if (trace) traceSend(engine, true);
  const tr: Trace = { id: Math.random().toString(36).slice(2, 8), t0: performance.now(), marks: [], secs: {}, lt: [], part: 0, raf: 0, timer: 0, last: performance.now() };
  trace = tr;
  const tick = (now: number) => {
    const sec = Math.floor((now - tr.t0) / 1000), iv = now - tr.last;
    tr.last = now;
    const b = tr.secs[sec] || (tr.secs[sec] = [0, 0]);
    b[0]++;
    if (iv > b[1]) b[1] = Math.round(iv);
    tr.raf = requestAnimationFrame(tick);
  };
  tr.raf = requestAnimationFrame(tick);
  try {
    tr.obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) tr.lt.push([Math.round(e.startTime - tr.t0), Math.round(e.duration)]); });
    tr.obs.observe({ type: 'longtask' });
  } catch { /* not supported */ }
  tr.timer = window.setInterval(() => traceSend(engine, false), 2000);
  // stop by itself after 60 s
  window.setTimeout(() => { if (trace === tr) traceSend(engine, true); }, 60000);
};
const sendPerf = (engine: OverlayApi | null) => traceSend(engine, true);

async function withTimeout<T>(operation: Promise<T>, ms: number): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('Effect startup timed out')), ms);
    })]);
  } finally {
    window.clearTimeout(timer);
  }
}

function releaseClip(video: HTMLVideoElement, src: string) {
  const assigned = video.getAttribute('src');
  if (!assigned || assigned === src) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  if (src.startsWith('blob:')) URL.revokeObjectURL(src);
}

export default function LotteryPage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const idleVideoRef = useRef<HTMLVideoElement>(null);
  const overlay = useRef<OverlayApi | null>(null);
  const effects = useRef<Record<string, EffectData>>({});
  const refreshPending = useRef<Promise<ShowState | null> | null>(null);
  const lastCmd = useRef<string | null | undefined>(undefined);
  const phaseRef = useRef<Phase>('idle');
  const playback = useRef<Playback | null>(null);
  const absentPending = useRef(false);

  const [show, setShow] = useState<ShowState | null>(null);
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [plan, setPlan] = useState<DrawPlan | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [effectFailed, setEffectFailed] = useState(false);
  const [absentIds, setAbsentIds] = useState<string[]>([]);
  const [markingAbsent, setMarkingAbsent] = useState(false);
  const [mainClipEnded, setMainClipEnded] = useState(false);
  const [idleLoopPlaying, setIdleLoopPlaying] = useState(false);
  const [active, setActive] = useState<EffectId>('effect1-female');
  const [toast, setToast] = useState('');
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const [videoQuality, setVideoQuality] = useState<VideoQuality>('2k');
  const qualityRef = useRef<VideoQuality>('2k');
  useEffect(() => {
    if (phase !== 'idle' || !show) return;
    qualityRef.current = machineQuality() || show.settings.videoQuality || '2k';
    setVideoQuality(qualityRef.current);
  }, [show, phase]);
  useEffect(() => { window.dispatchEvent(new Event('resize')); }, [videoQuality]);
  // the quality chosen for this machine in Admin (another tab) applies at once while idle
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      const q = e.key === QUALITY_KEY ? machineQuality() : null;
      if (q && phaseRef.current === 'idle') { qualityRef.current = q; setVideoQuality(q); }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /* ---------- effect for the next draw ---------- */
  // Optimistic copy of settings.nextEffect while the PUT is in flight; spin() waits for it.
  const [pendingPick, setPendingPick] = useState<{ value: Pick } | null>(null);
  const pickSaving = useRef<Promise<unknown> | null>(null);
  const liveSettings = show ? { ...show.settings, nextEffect: pendingPick ? pendingPick.value : show.settings.nextEffect ?? null } : null;
  const nextPlan = liveSettings && show ? plannedEffect(liveSettings, show.drawCount) : null;
  const nextCount = show ? Math.min(plannedWinnerCount(show.settings, show.drawCount), show.eligible) : 0;

  const setPhase = (p: Phase) => { phaseRef.current = p; setPhaseState(p); };
  const flash = (m: string) => { setToast(m); window.setTimeout(() => setToast(''), 3200); };
  const reveal = useCallback(() => { setRevealed(true); setPhase('result'); }, []);
  const finishPrint = useCallback(() => {
    if (phaseRef.current !== 'print') return;
    reveal();
  }, [reveal]);
  const revealWithoutEffect = useCallback(() => {
    const hasPrint = playback.current?.hasPrint;
    playback.current?.video?.pause();
    playback.current = null;
    sendPerf(overlay.current);
    overlay.current?.clear();
    setMainClipEnded(true);
    if (hasPrint) { setPhase('print'); return; }
    setEffectFailed(true);
    reveal();
  }, [reveal]);

  /* ---------- engine + layout ---------- */
  useEffect(() => {
    let alive = true;
    const fit = () => {
      const el = stageRef.current;
      if (!el) return;
      const vw = window.innerWidth, vh = window.innerHeight;
      const w = Math.min(vw, (vh * 16) / 9), h = (w * 9) / 16;
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      // the sparks and cards are soft glows: 1920 px is plenty, and a 2560 px canvas over a 2K clip
      // 60 times a second is more than many show machines can fill
      overlay.current?.resize(w, h, 1920);
    };
    import('@/engine/overlay').then(({ Overlay }) => {
      if (!alive || !canvasRef.current) return;
      overlay.current = new Overlay(canvasRef.current) as OverlayApi;
      fit();
    });
    fit();
    // Warm shared artwork and fonts while idle, before a winner is selected.
    Promise.all([loadCanvasFonts(), loadWinnerCardAssets()]).catch(() => {});
    // and the scene films and sounds (/brand), so no scene waits on the network
    void preloadBrand();
    window.addEventListener('resize', fit);
    EFFECT_IDS.forEach((id) =>
      fetch(`/effects/${id}.json?v=${ASSET_V}`).then((r) => r.json()).then((d) => { if (d.id === id) effects.current[id] = d; }).catch(() => {}),
    );
    return () => {
      alive = false;
      playback.current?.clipAbort.abort();
      playback.current?.video?.pause();
      playback.current = null;
      sendPerf(overlay.current);
      window.removeEventListener('resize', fit);
      overlay.current?.destroy();
      overlay.current = null;
    };
  }, []);

  /* ---------- state polling + remote commands ---------- */
  const refresh = useCallback(() => {
    if (refreshPending.current) return refreshPending.current;
    refreshPending.current = (async () => {
      try {
        const r = await fetch('/api/state?view=show', { cache: 'no-cache' });
        if (!r.ok) return null;
        const s = await r.json() as ShowState;
        setShow((previous) => previous?.version === s.version && previous.drawCount === s.drawCount ? previous : s);
        return s;
      } catch {
        return null;
      } finally {
        refreshPending.current = null;
      }
    })();
    return refreshPending.current;
  }, []);

  const choose = useCallback((value: Pick) => {
    if (phaseRef.current !== 'idle') return;
    setPendingPick({ value });
    const req: Promise<void> = fetch('/api/state', { method: 'PUT', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: { nextEffect: value } }) })
      .then(async (r) => { if (!r.ok) throw new Error(); await refresh(); })
      .catch(() => flash('Không lưu được hiệu ứng, thử lại.'))
      .finally(() => { if (pickSaving.current === req) { pickSaving.current = null; setPendingPick(null); } });
    pickSaving.current = req;
  }, [refresh]);

  /* ---------- whole clips, played from disk or memory ---------- */
  const nextConcrete = nextPlan && nextPlan.effect !== 'random' ? nextPlan.effect : null;
  const storedMain = useRef<{ file: string; blob: Promise<Blob | null> } | null>(null);
  const [playingSrc, setPlayingSrc] = useState<string | null>(null);
  useEffect(() => {
    if (phase !== 'idle') return;
    if (usesFolkPrint(nextCount)) {
      const image = new Image();
      image.src = printUrl('ruoc-rong');
    }
    const file = nextConcrete && `${nextConcrete}-${videoQuality}.mp4`;
    storedMain.current = file ? { file, blob: storedClip(file) } : null;
  }, [nextConcrete, nextCount, phase, videoQuality]);
  useEffect(() => {
    if (!playingSrc) return;
    const video = videoRefs.current[active];
    if (video) return () => releaseClip(video, playingSrc);
  }, [active, playingSrc]);

  // The clip and reveal finish in either order. Select one source for the ending loop after both.
  const loopFile = phase === 'result' && mainClipEnded && plan && !usesFolkPrint(plan.winners.length) ? `${plan.effect}-${videoQuality}-idle.mp4` : null;
  useEffect(() => {
    const idleVideo = idleVideoRef.current;
    if (!loopFile || !idleVideo) return;
    let cancelled = false;
    let src: string | undefined;
    void withTimeout(storedClip(loopFile), 3000).catch(() => null).then((blob) => {
      if (cancelled) return;
      src = blob ? URL.createObjectURL(blob) : clipUrl(loopFile);
      idleVideo.src = src;
      void idleVideo.play().catch(() => {});
    });
    return () => {
      cancelled = true;
      if (src) releaseClip(idleVideo, src);
    };
  }, [loopFile]);

  const spin = useCallback(async () => {
    if (phaseRef.current !== 'idle') return;
    const run: Playback = { clipAbort: new AbortController() };
    playback.current = run;
    setPhase('loading');
    traceStart(overlay.current);
    traceMark('spin');
    if (pickSaving.current) await pickSaving.current;
    if (playback.current !== run) return;
    let p: DrawPlan;
    try {
      const res = await fetch('/api/draw', { method: 'POST' });
      const body = await res.json();
      if (playback.current !== run) return;
      if (!res.ok) throw new Error(body.error || 'Không quay được.');
      p = body;
      traceMark(`draw:${p.effect}`);
    } catch (error) {
      if (playback.current !== run) return;
      playback.current = null;
      sendPerf(overlay.current);
      flash((error as Error).message || 'Không quay được.');
      setPhase('idle');
      return;
    }
    setActive(p.effect);
    setPlan(p);
    void refresh();
    run.hasPrint = usesFolkPrint(p.winners.length);
    try {
      const engine = overlay.current;
      const video = videoRefs.current[p.effect];
      if (!engine || !video) throw new Error('Effect unavailable');
      run.video = video;
      const tracking = effects.current[p.effect] || fetch(`/effects/${p.effect}.json?v=${ASSET_V}`).then(async (response) => {
        if (!response.ok) throw new Error('Effect unavailable');
        return effects.current[p.effect] = await response.json() as EffectData;
      });
      const artwork = p.winners.length === 1 ? loadWinnerCardAssets() : null;
      const [data] = await withTimeout(Promise.all([tracking, loadCanvasFonts(), artwork]), 10000);
      if (playback.current !== run) return;
      traceMark('assets');
      // Group rounds can start streaming immediately when the machine has no saved clip.
      const file = `${p.effect}-${videoQuality}.mp4`;
      const stored = storedMain.current?.file === file ? storedMain.current.blob : storedClip(file);
      storedMain.current = null;
      const whole = run.hasPrint ? stored : stored.then((hit) => hit ?? downloadClip(file, run.clipAbort.signal));
      const blob = await withTimeout(whole, run.hasPrint ? 1500 : 30000).catch(() => null);
      run.clipAbort.abort();
      if (playback.current !== run) return;
      traceMark(blob ? 'clip:blob' : 'clip:stream');
      const src = blob ? URL.createObjectURL(blob) : clipUrl(file);
      flushSync(() => { setActive(p.effect); setPlayingSrc(src); });
      traceMark(`ready:${video.readyState}`);
      engine.setup(data, p, show?.settings.title || '', Boolean(show?.settings.hideWinnerName));
      traceMark('setup');
      video.currentTime = 0;
      video.muted = muted;
      await withTimeout(video.play().catch((error) => {
        if (playback.current !== run || error?.name !== 'NotAllowedError' || video.muted) throw error;
        video.muted = true;
        setMuted(true);
        return video.play();
      }), 8000);
      if (playback.current !== run) return;
      const finishClip = () => {
        if (playback.current !== run || !run.finishClip) return;
        run.finishClip = undefined;
        video.pause();
        setMainClipEnded(true);
        sendPerf(engine);
        if (run.hasPrint) {
          engine.clear();
          setPhase('print');
        }
      };
      run.finishClip = finishClip;
      traceMark('playing');
      setPhase('playing');
      engine.start(video, (needsWinnerList) => {
        if (playback.current !== run) return;
        if (needsWinnerList) revealWithoutEffect();
        else reveal();
      }, finishClip);
      engine.perfStart({ effect: p.effect, winners: p.winners.length, source: video.src.startsWith('blob:') ? 'package' : 'stream', page: 'lottery' });
      if (video.ended) finishClip();
    } catch {
      if (playback.current === run) revealWithoutEffect();
    }
  }, [show, muted, refresh, reveal, revealWithoutEffect, videoQuality]);

  const next = useCallback(() => {
    if (absentPending.current) return;
    if (phaseRef.current !== 'result' && phaseRef.current !== 'playing') return;
    if (phaseRef.current === 'playing' && !revealed) return;
    playback.current = null;
    // Rewind every clip so none keeps its last frame (e.g. the previous draw's ending) around for the next spin.
    Object.values(videoRefs.current).forEach((v) => { if (v) { v.pause(); v.currentTime = 0; } });
    idleVideoRef.current?.pause();
    setMainClipEnded(false);
    setIdleLoopPlaying(false);
    sendPerf(overlay.current);
    overlay.current?.clear();
    setPlayingSrc(null);
    setPlan(null);
    setRevealed(false);
    setEffectFailed(false);
    setAbsentIds([]);
    setPhase('idle');
    refresh();
  }, [revealed, refresh]);

  const commandHandlers = useRef({ spin, next });
  useEffect(() => { commandHandlers.current = { spin, next }; }, [spin, next]);
  useEffect(() => {
    let stopped = false;
    let timer: number;
    const poll = async () => {
      const s = await refresh();
      if (stopped) return;
      if (s) {
        const cmd = s.command;
        if (lastCmd.current === undefined) lastCmd.current = cmd?.id ?? null;
        else if (cmd && cmd.id !== lastCmd.current) {
          lastCmd.current = cmd.id;
          if (cmd.type === 'spin') commandHandlers.current.spin();
          if (cmd.type === 'continue') commandHandlers.current.next();
        }
      }
      timer = window.setTimeout(poll, document.hidden ? 5000 : 1500);
    };
    poll();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [refresh]);

  const skip = useCallback(() => {
    if (phaseRef.current === 'print') { finishPrint(); return; }
    if (phaseRef.current !== 'playing' || !plan) return;
    if (usesFolkPrint(plan.winners.length)) { playback.current?.finishClip?.(); return; }
    const d = effects.current[plan.effect];
    if (d) overlay.current?.skipTo(d.vortex - 0.6);
  }, [plan, finishPrint]);

  const absent = async (winner: Winner) => {
    if (!plan || phaseRef.current !== 'result' || absentPending.current || absentIds.includes(winner.drawId)) return;
    absentPending.current = true;
    setMarkingAbsent(true);
    try {
      const response = await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'absent', drawId: winner.drawId }) });
      if (!response.ok) throw new Error('Unable to mark winner absent');
    } catch {
      flash('Không lưu được trạng thái vắng mặt. Vui lòng thử lại.');
      return;
    } finally {
      absentPending.current = false;
      setMarkingAbsent(false);
    }
    setAbsentIds((ids) => [...ids, winner.drawId]);
    if (plan.winners.length === 1) {
      flash(`${winner.name} vắng mặt, hãy quay người tiếp theo.`);
      next();
    } else {
      void refresh();
    }
  };

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        if (e.target instanceof HTMLElement && e.target.closest('button, a, .batch-winner-list, [data-winner-scroll]')) return;
        e.preventDefault();
        if (phaseRef.current === 'idle') spin();
        else next();
      } else if (e.key === 's' || e.key === 'S') skip();
      else if (/^[0-7]$/.test(e.key) && phaseRef.current === 'idle') choose(e.key === '0' ? null : SINGLE_DRAW_CHOICES[Number(e.key) - 1]);
      else if (e.key === 'f' || e.key === 'F') fullscreen();
      else if (e.key === 'm' || e.key === 'M') setMuted((m) => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [spin, next, skip, choose]);

  useEffect(() => {
    Object.values(videoRefs.current).forEach((v) => { if (v) v.muted = muted; });
  }, [muted]);

  const groupDraw = Boolean(plan && plan.winners.length > 1);
  const showWinnerList = groupDraw || effectFailed;
  return (
    <div className={`show phase-${phase}${revealed ? ' revealed' : ''}`}>
      {show?.mode === 'test' && show.settings.showModeBadge !== false && <div className="mode-badge">CHẾ ĐỘ THỬ</div>}
      <div className="stage" ref={stageRef} onDoubleClick={(event) => {
        if (phase === 'result' && !showWinnerList && event.target instanceof Element && !event.target.closest('button, a')) {
          overlay.current?.replayWaterAt(event.clientX, event.clientY);
        }
      }}>
        {EFFECT_IDS.map((id) => (
          <video
            key={id}
            ref={(el) => { videoRefs.current[id] = el; }}
            className={`fx-video${active === id && (phase === 'playing' || phase === 'print' || phase === 'result') ? ' on' : ''}`}
            src={active === id && playingSrc ? playingSrc : undefined}
            preload="auto"
            playsInline
            onError={(event) => {
              const run = playback.current;
              if (run?.video !== event.currentTarget || !event.currentTarget.error) return;
              if (phaseRef.current === 'playing') revealWithoutEffect();
              else if (phaseRef.current === 'result') run.finishClip?.();
            }}
            onEnded={(event) => {
              const run = playback.current;
              if (run?.video === event.currentTarget && event.currentTarget.ended) run.finishClip?.();
            }}
          />
        ))}
        <video
          ref={idleVideoRef}
          className={`fx-video idle-loop${idleLoopPlaying && phase !== 'idle' ? ' on' : ''}`}
          preload="auto"
          playsInline
          muted
          loop
          onPlaying={() => {
            if (phaseRef.current === 'result') setIdleLoopPlaying(true);
            else idleVideoRef.current?.pause();
          }}
        />
        <canvas ref={canvasRef} className="fx-canvas" />

        <div className="idle-screen" style={{ backgroundImage: `url(/videos/effect1-female.jpg?v=${ASSET_V})` }}>
          <div className="idle-veil" />
          <div className="idle-title">
            <h1>{show?.settings.title ?? 'YEAR END PARTY 2026'}</h1>
            <p>{show?.settings.subtitle ?? 'Tất niên · Đón Xuân Đinh Mùi 2027'}</p>
          </div>
          <div className="dock">
            <button className="spin" disabled={!show?.eligible || phase !== 'idle'} onClick={() => spin()}>
              <span>{phase === 'loading' ? 'Đang tải…' : 'QUAY'}</span>
              {nextCount > 1 && <small>{nextCount} người</small>}
            </button>
          </div>
        </div>

        {plan && revealed && !showWinnerList && (
          <div className="result-bar">
            <button className="btn gold" disabled={markingAbsent} onClick={next}>Quay tiếp</button>
            <button className="btn gold" disabled={markingAbsent} onClick={() => absent(plan.winners[0])}>Vắng mặt</button>
          </div>
        )}
      </div>

      {plan && groupDraw && phase !== 'idle' &&
        <GroupResults key={plan.drawId} plan={plan} absentIds={absentIds} pending={markingAbsent}
          onAbsent={absent} onNext={next} printPhase={phase === 'result' ? 'result' : phase === 'print' ? 'print' : 'preload'} onPrintEnd={finishPrint}
          muted={muted} />}

      {plan && revealed && !groupDraw && effectFailed && (
        <section className="batch-result" aria-labelledby="batch-result-title">
          <header className="batch-result-header">
            <div>
              <p className="batch-result-eyebrow">Kết quả lượt quay</p>
              <h2 id="batch-result-title">Chúc mừng người trúng giải!</h2>
            </div>
            <span className="batch-result-count">{plan.winners.length} người</span>
          </header>

          <ol className={`batch-winner-list${plan.winners.length > 6 ? ' batch-winner-list-wide' : ''}`} role="list" tabIndex={0} aria-label="Danh sách người trúng">
            {plan.winners.map((winner, index) => {
              const isAbsent = absentIds.includes(winner.drawId);
              const department = winner.department?.trim();
              // the department shows first on every row; the names follow once every department is up
              return <li key={winner.drawId} style={{ '--i': index, '--n': plan.winners.length } as CSSProperties}>
                <span className="batch-winner-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <div className="batch-winner-identity">
                  <span className="batch-winner-dept">{department || '—'}</span>
                  <span className="batch-winner-name">
                    <strong>{winner.name}</strong>
                    {winner.englishName && <small>{winner.englishName}</small>}
                  </span>
                </div>
                {isAbsent ? <span className="batch-winner-absent">Đã báo vắng</span> :
                  <button type="button" className="btn ghost small batch-winner-action" aria-label={`Báo vắng ${winner.name}`} disabled={markingAbsent} onClick={() => absent(winner)}>Vắng mặt</button>}
              </li>;
            })}
          </ol>

          <footer className="batch-result-footer">
            <span className="batch-result-status" aria-live="polite">{absentIds.length > 0 && `${absentIds.length} người đã báo vắng`}</span>
            <button type="button" className="btn gold" disabled={markingAbsent} onClick={next}>
              Quay tiếp <ArrowRightIcon aria-hidden="true" />
            </button>
          </footer>
        </section>
      )}

      <div className="show-controls" role="group" aria-label="Điều khiển màn chiếu">
        <button type="button" className="show-admin-link" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Bật loa' : 'Tắt loa'} title={muted ? 'Bật loa (M)' : 'Tắt loa (M)'} aria-pressed={muted}>
          {muted ? <SpeakerOffIcon width={23} height={23} aria-hidden="true" /> : <SpeakerLoudIcon width={23} height={23} aria-hidden="true" />}
        </button>
        <button type="button" className="show-admin-link" onClick={fullscreen} aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'} title={isFullscreen ? 'Thoát toàn màn hình (F)' : 'Toàn màn hình (F)'} aria-pressed={isFullscreen}>
          {isFullscreen ? <ExitFullScreenIcon width={23} height={23} aria-hidden="true" /> : <EnterFullScreenIcon width={23} height={23} aria-hidden="true" />}
        </button>
        <Link href="/admin" className="show-admin-link" aria-label="Quay về Admin" title="Quay về Admin">
          <GearIcon width={23} height={23} aria-hidden="true" />
        </Link>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
