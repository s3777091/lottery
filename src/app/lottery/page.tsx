'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRightIcon, GearIcon, SpeakerLoudIcon, SpeakerOffIcon, EnterFullScreenIcon, ExitFullScreenIcon } from '@radix-ui/react-icons';
import type { DrawPlan, EffectId, ShowState, VideoQuality, Winner } from '@/lib/types';
import { EFFECT_IDS, SINGLE_DRAW_CHOICES, plannedEffect, plannedWinnerCount } from '@/lib/types';
import { loadWinnerCardAssets } from '@/engine/winner-card';
import { loadCanvasFonts } from '@/engine/fonts';
import { ASSET_V, clipUrl, fetchClip, storedClip } from '@/lib/clips';
import { QUALITY_KEY, machineQuality } from '@/lib/quality';

type Phase = 'idle' | 'loading' | 'playing' | 'result';
type Pick = EffectId | 'random' | null;
type EffectData = { id: EffectId; video: string; vortex: number; moon: number; duration: number; fps: number; columns: unknown[] };
type OverlayApi = {
  resize(w: number, h: number, renderWidth?: number): void;
  setup(d: EffectData, p: DrawPlan, title: string, hideWinnerName?: boolean): void;
  attach(v: HTMLVideoElement): void;
  clear(): void;
  destroy(): void;
  onReveal?: () => void;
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

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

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
  const absentPending = useRef(false);

  const [show, setShow] = useState<ShowState | null>(null);
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [plan, setPlan] = useState<DrawPlan | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [effectFailed, setEffectFailed] = useState(false);
  const [absentIds, setAbsentIds] = useState<string[]>([]);
  const [markingAbsent, setMarkingAbsent] = useState(false);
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
  const revealWithoutEffect = useCallback(() => {
    overlay.current?.clear();
    setEffectFailed(true);
    reveal();
  }, [reveal]);

  // Only the clip in use (and the idle loop after a draw) holds media: every loaded 2K <video> keeps a
  // decoder, and once Chrome runs out of hardware decoders it decodes 1440p on the CPU and the show stutters.
  useEffect(() => {
    const els = [...Object.entries(videoRefs.current).filter(([id]) => id !== active).map(([, v]) => v), phase === 'result' ? null : idleVideoRef.current];
    for (const v of els) if (v && !v.getAttribute('src') && v.readyState > 0) v.load();
  }, [active, phase]);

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
    window.addEventListener('resize', fit);
    EFFECT_IDS.forEach((id) =>
      fetch(`/effects/${id}.json?v=${ASSET_V}`).then((r) => r.json()).then((d) => { if (d.id === id) effects.current[id] = d; }).catch(() => {}),
    );
    return () => {
      alive = false;
      window.removeEventListener('resize', fit);
      overlay.current?.destroy();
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

  // While idle, point the preloading video at the effect the next draw will use.
  const nextConcrete = phase === 'idle' && nextPlan && nextPlan.effect !== 'random' ? nextPlan.effect : null;
  useEffect(() => { if (nextConcrete) setActive(nextConcrete); }, [nextConcrete]);

  /* ---------- whole clips, played from disk or memory ---------- */
  // A clip streamed while it plays stalls whenever the venue network dips below its bitrate (~20 Mbps).
  // Clips play whole: from the effects package stored on this machine (Admin > Cài đặt), else the drawn
  // clip alone is downloaded in full when the draw starts. Nothing is downloaded while the page sits idle.
  const [clipUrls, setClipUrls] = useState<Record<string, string>>({});
  const clipLoads = useRef<Record<string, Promise<string | null>>>({});
  // the source the running clip started with: nothing may reload it mid-show
  const playingSrc = useRef<string | null>(null);
  const loadFile = useCallback((file: string, download: boolean) => {
    const key = download ? `${file}|dl` : file;
    if (!clipLoads.current[key]) {
      clipLoads.current[key] = (download ? fetchClip(file) : storedClip(file))
        .then((b) => {
          if (!b) { delete clipLoads.current[key]; return null; }
          const url = URL.createObjectURL(b);
          setClipUrls((m) => ({ ...m, [file]: url }));
          return url;
        })
        .catch((error) => { delete clipLoads.current[key]; throw error; });
    }
    return clipLoads.current[key];
  }, []);
  const loadClip = useCallback((id: EffectId) => loadFile(`${id}-${videoQuality}.mp4`, true), [loadFile, videoQuality]);
  // while idle, point the clips at their stored copies (a local read, no network)
  useEffect(() => {
    if (phase !== 'idle') return;
    for (const id of EFFECT_IDS) {
      void loadFile(`${id}-${videoQuality}.mp4`, false).catch(() => {});
      void loadFile(`${id}-${videoQuality}-idle.mp4`, false).catch(() => {});
    }
  }, [phase, loadFile, videoQuality]);
  // the idle loop keeps its source while it plays after a draw
  const idleSrc = useRef('');
  if (phase !== 'result' || !idleSrc.current) {
    const file = `${active}-${videoQuality}-idle.mp4`;
    idleSrc.current = clipUrls[file] || clipUrl(file);
  }

  const spin = useCallback(async () => {
    if (phaseRef.current !== 'idle') return;
    setPhase('loading');
    traceStart(overlay.current);
    traceMark('spin');
    if (pickSaving.current) await pickSaving.current;
    let p: DrawPlan;
    try {
      const res = await fetch('/api/draw', { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Không quay được.');
      p = body;
      traceMark(`draw:${p.effect}`);
    } catch (error) {
      flash((error as Error).message || 'Không quay được.');
      setPhase('idle');
      return;
    }
    setActive(p.effect);
    setPlan(p);
    void refresh();
    try {
      const engine = overlay.current;
      const video = videoRefs.current[p.effect];
      if (!engine || !video) throw new Error('Effect unavailable');
      let data = effects.current[p.effect];
      if (!data) {
        const response = await fetch(`/effects/${p.effect}.json?v=${ASSET_V}`);
        if (!response.ok) throw new Error('Effect unavailable');
        data = effects.current[p.effect] = await response.json();
      }
      await loadCanvasFonts();
      traceMark('fonts');
      if (p.winners.length === 1) await loadWinnerCardAssets();
      traceMark('cardAssets');
      // play from memory: wait for the whole clip (if it does not arrive in time, stream it as before)
      const url = await Promise.race([loadClip(p.effect).catch(() => null), wait(30000).then(() => null)]);
      traceMark(url ? 'clip:blob' : 'clip:stream');
      if (url) {
        for (let i = 0; i < 120 && video.src !== url; i++) await wait(16);
        if (video.readyState < 3) await Promise.race([new Promise((r) => video.addEventListener('canplay', r, { once: true })), wait(3000)]);
      }
      traceMark(`ready:${video.readyState}`);
      engine.setup(data, p, show?.settings.title || '', Boolean(show?.settings.hideWinnerName));
      traceMark('setup');
      engine.attach(video);
      engine.onReveal = p.winners.length === 1 ? reveal : undefined;
      video.currentTime = 0;
      video.muted = muted;
      try {
        await video.play();
      } catch {
        video.muted = true;
        setMuted(true);
        await video.play();
      }
      playingSrc.current = video.src;
      traceMark('playing');
      engine.perfStart({ effect: p.effect, winners: p.winners.length, source: video.src.startsWith('blob:') ? 'package' : 'stream', page: 'lottery' });
      setPhase('playing');
    } catch {
      revealWithoutEffect();
    }
  }, [show, muted, refresh, reveal, revealWithoutEffect, loadClip]);

  const next = useCallback(() => {
    if (absentPending.current) return;
    if (phaseRef.current !== 'result' && phaseRef.current !== 'playing') return;
    if (phaseRef.current === 'playing' && !revealed) return;
    // Rewind every clip so none keeps its last frame (e.g. the previous draw's ending) around for the next spin.
    Object.values(videoRefs.current).forEach((v) => { if (v) { v.pause(); v.currentTime = 0; } });
    idleVideoRef.current?.pause();
    setIdleLoopPlaying(false);
    sendPerf(overlay.current);
    overlay.current?.clear();
    playingSrc.current = null;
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
    if (phaseRef.current !== 'playing' || !plan) return;
    const d = effects.current[plan.effect];
    const v = videoRefs.current[plan.effect];
    if (v && d && v.currentTime < d.vortex - 0.6) v.currentTime = d.vortex - 0.6;
  }, [plan]);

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
        if (e.target instanceof HTMLElement && e.target.closest('button, a, .batch-winner-list')) return;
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
      <div className="stage" ref={stageRef}>
        {EFFECT_IDS.map((id) => (
          <video
            key={id}
            ref={(el) => { videoRefs.current[id] = el; }}
            className={`fx-video${active === id && (phase === 'playing' || phase === 'result') ? ' on' : ''}`}
            src={active !== id ? undefined : (phase === 'playing' || phase === 'result') && playingSrc.current || clipUrls[`${id}-${videoQuality}.mp4`] || clipUrl(`${id}-${videoQuality}.mp4`)}
            preload="auto"
            playsInline
            onError={() => {
              if (phaseRef.current === 'playing' && active === id) revealWithoutEffect();
            }}
            onEnded={() => {
              if (active !== id) return;
              sendPerf(overlay.current);
              if (groupDraw && phaseRef.current === 'playing') reveal();
              if (phaseRef.current !== 'result') return;
              const idleVideo = idleVideoRef.current;
              if (!idleVideo) return;
              idleVideo.currentTime = 0;
              void idleVideo.play().catch(() => {});
            }}
          />
        ))}
        <video
          ref={idleVideoRef}
          className={`fx-video idle-loop${idleLoopPlaying && phase !== 'idle' ? ' on' : ''}`}
          src={phase === 'result' ? idleSrc.current : undefined}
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
              <span>{phase === 'loading' ? '...' : 'QUAY'}</span>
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

      {plan && revealed && showWinnerList && (
        <section className="batch-result" aria-labelledby="batch-result-title">
          <header className="batch-result-header">
            <div>
              <p className="batch-result-eyebrow">Kết quả lượt quay</p>
              <h2 id="batch-result-title">Chúc mừng người trúng giải!</h2>
              {!groupDraw && plan.description && <p className="batch-prize" title={plan.description}>{plan.description}</p>}
            </div>
            <span className="batch-result-count">{plan.winners.length} người</span>
          </header>

          <ol className={`batch-winner-list${plan.winners.length > 6 ? ' batch-winner-list-wide' : ''}`} role="list" tabIndex={0} aria-label="Danh sách người trúng">
            {plan.winners.map((winner, index) => {
              const isAbsent = absentIds.includes(winner.drawId);
              const details = [winner.englishName, winner.department].filter(Boolean).join(' · ');
              return <li key={winner.drawId}>
                <span className="batch-winner-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <div className="batch-winner-identity">
                  <strong>{winner.name}</strong>
                  {details && <small>{details}</small>}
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
