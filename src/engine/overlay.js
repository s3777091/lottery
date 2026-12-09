// @ts-nocheck
/*
 * Draws name cards ("thiệp") on top of the tracked gold-calligraphy columns of the effect video.
 * Every column of the original video gets one card; the card unrolls as the original text is
 * written, follows the camera, and dissolves into gold dust exactly when the original text does.
 * A single winner's card returns at the end, zooming out over the moon.
 */
import { winnerCard, drawWinnerCardEffect, drawWinnerCardBackground, drawWinnerCardForeground, drawNameSweep, LIVE_REVEALS, liveReveal, TIGER_REVEAL, tigerFlame, tigerMouth, tigerRoarStrength } from './winner-card';
import { L } from './util';
import { FX, M, COLORS } from './fx';
import { cardBurn, cinders } from './card-burn';

const { rand, TAU } = L;

const TIER = {
  rooster: { rgb: '120,197,187', css: '#78c5bb', fx: 'gold' },
  tiger: { rgb: '255,106,74', css: '#ff8a5c', fx: 'gold' },
  water: { rgb: '128,232,245', css: '#80e8f5', fx: 'blue' },
};

const FONT = {
  brush: '"Dancing Script", "Segoe Script", cursive',
  serif: '"Playfair Display", Georgia, serif',
  sans: '"Be Vietnam Pro", "Segoe UI", sans-serif',
};


function goldFill(x, y0, y1) {
  const g = x.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#fff8d8');
  g.addColorStop(0.45, '#ffd978');
  g.addColorStop(0.8, '#e9a53a');
  g.addColorStop(1, '#b8731c');
  return g;
}

// Vertical glowing gold calligraphy (no card) — words stacked like the original columns
// Points on the visible letters of a texture, normalised to -0.5..0.5 of its size (for dust)
function glyphPoints(canvas, max = 900) {
  const w = canvas.width, h = canvas.height;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let filled = 0;
  for (let i = 3; i < d.length; i += 64) if (d[i] > 150) filled++;
  const step = Math.max(1, Math.sqrt((filled * 16) / max));
  const pts = [];
  for (let y = 0; y < h; y += step) {
    const iy = y | 0;
    for (let x = 0; x < w; x += step) {
      const ix = x | 0;
      if (d[(iy * w + ix) * 4 + 3] > 150) pts.push(ix / w - 0.5, iy / h - 0.5);
    }
  }
  return pts;
}

// Where two renders of the winner card differ (the pixels of the name), as points normalised to 0..1
// of the card, plus the centre and width of that text. The renders share every other pixel.
function diffPoints(a, b, max = 1400) {
  const step = Math.max(2, Math.round(a.width / 520));
  const w = Math.ceil(a.width / step), h = Math.ceil(a.height / step);
  const ctx = L.canvas(w, h).getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  const pixels = (card) => {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(card, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  };
  const da = pixels(a), db = pixels(b);
  const hit = [];
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) + Math.abs(da[i + 3] - db[i + 3]) < 90) continue;
      hit.push(x, y);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (!hit.length) return null;
  const keep = Math.min(1, max / (hit.length / 2)), pts = [];
  for (let j = 0; j < hit.length; j += 2) if (keep >= 1 || Math.random() < keep) pts.push(hit[j] / w, hit[j + 1] / h);
  return { pts, cx: (x0 + x1) / 2 / w, cy: (y0 + y1) / 2 / h, w: (x1 - x0) / w };
}

// The winner card arrives showing only the department (the clip's final pick); the room then holds its
// breath while the card beats faster and faster, and only then does the name burst onto it.
// Seconds after the card arrives:
const REVEAL = { beats: 1.5, name: 4.4 };
// An absent winner's card burning and the replacement's card arriving, in seconds from the press:
// ignite: the card heats where the fire will catch, then the fire bursts on; burn: the fire has eaten the card;
// crackle: the fire sound again; side: the shells that light the sky first;
// launch, flight: the big shell that the new card bursts out of, at launch + flight.
const SWAP = {
  ignite: 0.5, burn: 2.9, crackle: 1.1, launch: 2.15, flight: 1.05,
  side: [{ at: 1.7, dur: 0.95, dx: -480, dy: -260, c: 'gold' }, { at: 1.95, dur: 1, dx: 470, dy: -320, c: 'red' }],
};
const FRAME_STALL_MS = 1000;
// the overlay's paint rate cap (Overlay.loop): one paint per PAINT_SLOT ms on displays faster than ~90 Hz
const PAINT_SLOT = 1000 / 60, PAINT_SLACK = 4, FAST_DISPLAY_MS = 11;

// The winner's name engraved on the glowing card the character touches (effect 2)
function engravedName(text, w, h, k) {
  const c = L.canvas(w * k, h * k), x = c.getContext('2d');
  x.scale(k, k);
  const words = text.trim().split(/\s+/).filter(Boolean);
  const n = Math.max(1, words.length);
  const top = h * 0.16, bottom = h * 0.7, innerW = w * 0.8;
  // dark ink veil so the name stays readable on the white-hot glow
  // soft ellipse that stays inside the card, so no box edge shows
  const ry = (bottom - top) * 0.62, rx = w * 0.46;
  x.save();
  x.translate(w / 2, (top + bottom) / 2);
  x.scale(rx / ry, 1);
  const veil = x.createRadialGradient(0, 0, 0, 0, 0, ry);
  veil.addColorStop(0, 'rgba(40,14,4,0.5)');
  veil.addColorStop(0.6, 'rgba(40,14,4,0.3)');
  veil.addColorStop(1, 'rgba(40,14,4,0)');
  x.fillStyle = veil;
  x.beginPath();
  x.arc(0, 0, ry, 0, Math.PI * 2);
  x.fill();
  x.restore();
  x.font = `900 100px ${FONT.serif}`;
  let fs = Math.min(...words.map((wd) => (innerW / Math.max(1, x.measureText(wd).width)) * 100), ((bottom - top) / n) * 0.78);
  fs = Math.max(10, fs);
  x.font = `900 ${fs}px ${FONT.serif}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  const slot = (bottom - top) / n;
  words.forEach((wd, i) => {
    const cy = top + slot * (i + 0.5);
    x.lineWidth = fs * 0.12;
    x.strokeStyle = 'rgba(60,18,2,0.95)';
    x.shadowColor = 'rgba(0,0,0,0.6)';
    x.shadowBlur = fs * 0.25;
    x.strokeText(wd, w / 2, cy);
    x.shadowColor = 'rgba(255,170,60,1)';
    x.shadowBlur = fs * 0.4;
    x.fillStyle = goldFill(x, cy - fs * 0.5, cy + fs * 0.5);
    x.fillText(wd, w / 2, cy);
    x.shadowBlur = 0;
    x.fillText(wd, w / 2, cy);
  });
  return c;
}

// Lay out names in a column. Each name stays compact (its words close together, never stretched to
// fill the column); a tall column is filled with several names instead of spreading one name out.
// `pool` supplies extra names; returns how many names were taken from it.
function nameStack(first, pool, w, h, family, single) {
  const m = L.canvas(4, 4).getContext('2d');
  const innerW = w * 0.9, innerH = h * 0.94;
  const wordsOf = (t) => t.trim().split(/\s+/).filter(Boolean);
  const fit = (names) => {
    m.font = `700 100px ${family}`;
    const widest = Math.max(...names.flatMap(wordsOf).map((wd) => m.measureText(wd).width), 1);
    return Math.max(8, Math.min((innerW / widest) * 100, w * 0.62));
  };
  const blockH = (name, fs) => wordsOf(name).length * fs * 1.0;
  const names = [first];
  let fs = fit(names);
  if (!single) {
    // add names while they fit; shrink a little if needed, never below 75% of the first size
    const minFs = fs * 0.75;
    for (let guard = 0; guard < 12 && pool.length; guard++) {
      const next = pool[guard % pool.length];
      const trial = [...names, next];
      let tfs = fit(trial);
      const total = (f) => trial.reduce((acc, n) => acc + blockH(n, f), 0) + (trial.length - 1) * f * 0.85;
      if (total(tfs) > innerH) tfs = Math.min(tfs, innerH / (total(tfs) / tfs));
      if (tfs < minFs) break;
      names.push(next);
      fs = tfs;
    }
  } else {
    fs = Math.min(fs, innerH / Math.max(1, blockH(first, 1) + 0.1));
  }
  const lines = [];
  names.forEach((n, i) => {
    if (i) lines.push(null);
    wordsOf(n).forEach((wd) => lines.push(wd));
  });
  const lineH = (l) => (l === null ? fs * 0.85 : fs);
  const total = lines.reduce((acc, l) => acc + lineH(l), 0);
  return { names, lines, fs, top: (h - total) / 2, lineH };
}

function verticalGold(text, w, h, k, family, pool = [], single = false) {
  const c = L.canvas(w * k, h * k), x = c.getContext('2d');
  x.scale(k, k);
  // Transparent texture: only gold lettering and its warm glow cover the video.
  const lay = nameStack(text, pool, w, h, family, single);
  const fs = lay.fs;
  x.font = `700 ${fs}px ${family}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  let y = lay.top;
  for (const wd of lay.lines) {
    const lh = lay.lineH(wd);
    if (wd !== null) {
      const cy = y + lh / 2;
      x.fillStyle = goldFill(x, cy - fs * 0.5, cy + fs * 0.5);
      x.shadowColor = 'rgba(255,150,40,1)';
      x.shadowBlur = fs * 0.45;
      x.fillText(wd, w / 2, cy);
      x.shadowBlur = fs * 0.1;
      x.shadowColor = 'rgba(255,220,140,0.9)';
      x.fillText(wd, w / 2, cy);
      x.shadowBlur = 0;
      x.fillText(wd, w / 2, cy);
    }
    y += lh;
  }
  c.used = lay.names.length - 1;
  return c;
}

export class Overlay {
  constructor(canvas) {
    this.canvas = canvas;
    // ?canvas=cpu (diagnosis): draw this canvas on the CPU instead of the GPU (willReadFrequently does that)
    this.cpuCanvas = typeof location !== 'undefined' && new URLSearchParams(location.search).get('canvas') === 'cpu';
    this.ctx = canvas.getContext('2d', this.cpuCanvas ? { willReadFrequently: true } : undefined);
    this.fx = new FX();
    // sparks of the name reveal fly over the winner card, so they are drawn after it
    this.fx2 = new FX();
    // the sparks are WebGL canvases of their own, layered with this one: fx under it (the winner card
    // covers them), fx2 over it; the compositor adds them onto the picture below
    const layer = (below) => (cv) => {
      cv.className = 'fx-canvas fx-sparks';
      if (below) canvas.before(cv); else canvas.after(cv);
    };
    this.fx.mount = layer(true);
    this.fx2.mount = layer(false);
    this.cards = [];
    this.final = null;
    this.data = null;
    this.startedAt = null;
    this.stamp = 0;
    this.scale = 1; this.dpr = 1;
    L.view.W = 1920; L.view.H = 1080; L.view.u = 1; L.view.dpr = 1;
    this.raf = null;
  }
  destroy() {
    this.detach();
    this.perfStop();
    for (const f of [this.fx, this.fx2]) f.gl?.dispose();
  }
  resize(cssW, cssH, renderWidth = 2560) {
    this.cssW = cssW; this.cssH = cssH; this.wantW = renderWidth;
    // Keep tracking in its original 1920x1080 space; scale every layer together.
    renderWidth = Math.max(1, Math.round(Math.min(renderWidth, this.capW || Infinity, cssW * Math.min(2, window.devicePixelRatio || 1))));
    if (this.canvas.width === renderWidth && this.scale === cssW / 1920) return;
    this.dpr = renderWidth / cssW;
    this.canvas.width = renderWidth;
    this.canvas.height = Math.round(renderWidth * 9 / 16);
    this.scale = cssW / 1920;
  }

  /* ---------- video sync ---------- */
  start(video, onReveal, onClipEnd) {
    this.detach();
    this.video = video;
    // a one-winner live reveal plays its card's own sound, on the card's beats
    const live = this.liveReveal();
    if (live && this.plan.winners.length === 1) this.revealSound = live.sound();
    const now = performance.now();
    this.startedAt = now - video.currentTime * 1000;
    this.mediaTime = video.currentTime;
    this.last = this.lastAnimation = this.stamp = now;
    this.triedFrameRecovery = false;
    this.onReveal = this.plan.winners.length === 1 ? onReveal : null;
    this.onClipEnd = onClipEnd;
    const onFrame = (now, meta) => {
      if (this.video !== video) return;
      const gap = now - this.stamp;
      const pf = this.perf;
      if (pf && this.stamp && pf.video === video) {
        pf.vFrames++;
        if (gap > pf.vGapMax) pf.vGapMax = gap;
        if (gap > 70) pf.vGaps.push([+meta.mediaTime.toFixed(2), Math.round(gap)]);
      }
      if (gap < 250 && Math.abs(this.time(now) - meta.mediaTime) < 0.25) this.triedFrameRecovery = false;
      this.mediaTime = meta.mediaTime;
      this.stamp = now;
      this.vfc = video.requestVideoFrameCallback(onFrame);
    };
    if (video.requestVideoFrameCallback) this.vfc = video.requestVideoFrameCallback(onFrame);
    this.raf = requestAnimationFrame(this.loop);
    this.timer = window.setInterval(this.advancePlayback, 1000 / this.data.fps);
  }
  detach() {
    cancelAnimationFrame(this.raf);
    clearInterval(this.timer);
    if (this.video && this.vfc != null) this.video.cancelVideoFrameCallback(this.vfc);
    this.revealSound?.stop();
    this.revealSound = null;
    this.video = null;
    this.raf = this.vfc = this.timer = null;
    this.onReveal = this.onClipEnd = null;
    this.startedAt = null;
  }
  time(now = performance.now()) {
    return this.startedAt === null ? 0 : (now - this.startedAt) / 1000;
  }
  skipTo(t) {
    if (!this.video || this.time() >= t) return;
    this.video.currentTime = t;
    this.stamp = performance.now();
    this.mediaTime = t;
    this.startedAt = this.stamp - t * 1000;
  }

  clear() {
    this.detach();
    this.data = null;
    this.cards = [];
    this.shots = [];
    this.final = null;
    this.swap = null;
    this.cinders = null;
    this.fx.clear();
    this.fx2.clear();
    this.winTex = null;
    this.winLayers = null;
    this.namePts = null;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /* ---------- show setup ---------- */
  // timing: Settings.revealTiming, for the reveals of the cards built from now on
  setTiming(timing) {
    this.timing = timing || null;
  }

  setup(data, plan, title) {
    const groupDraw = plan.winners?.length > 1;
    this.data = data;
    this.plan = plan;
    this.title = title;
    this.fx.clear();
    this.final = null;
    const k = Math.min(2, Math.max(1, this.scale * this.dpr * 1.2));
    const small = data.columns.filter((c) => c.kind !== 'brush');
    // winner hides among the candidates in one of the columns of the main shot
    const names = plan.candidates.map((p) => p.englishName || '—');
    const heroes = small.filter((c) => c.id.startsWith('B'));
    const winCol = groupDraw ? undefined : (heroes.length ? heroes[(Math.random() * heroes.length) | 0] : small[0]);
    let ni = 0;
    this.cards = data.columns.map((col) => {
      const peak = col.frames.find((f) => f[0] === col.peak) || col.frames[0];
      const g = this.geom(peak);
      const isBrush = col.kind === 'brush';
      const isTouch = col.kind === 'card';
      const isPanel = col.id.startsWith('P');
      const winnerName = plan.winner.englishName || '—';
      // the final pick (brush column, touched card) names only the winner's department: the name comes on the card
      const pickText = plan.winner.department?.trim() || winnerName;
      const cw =isTouch ? g.w : isPanel ? g.w * 0.95 : this.cardW(g.w, isBrush);
      const ch = isTouch ? g.h : this.cardH(g.h);
      const nameAt = (j) => (names.length ? names[j % names.length] : winnerName);
      let text, tex;
      if (isTouch) {
        text = pickText;
        tex = engravedName(text, cw, ch, k);
      } else if (isBrush) {
        text = pickText;
        tex = verticalGold(text, cw, ch, k, FONT.brush, [], true);
      } else {
        // a column holds as many compact names as fit; the winner hides in one of them
        const pool = [];
        for (let j = 1; j <= 12; j++) pool.push(nameAt(ni + j));
        if (col === winCol) pool.splice(Math.random() < 0.5 ? 0 : 1, 0, winnerName);
        text = col === winCol && Math.random() < 0.3 ? winnerName : nameAt(ni);
        if (text === winnerName) pool.splice(pool.indexOf(winnerName), 1);
        tex = verticalGold(text, cw, ch, k, FONT.brush, pool);
        ni += 1 + tex.used;
      }
      return {
        col, text, isBrush, isTouch, isPanel, f0: col.frames[0][0], cw, ch, tex,
        // Group results are revealed on the flag after the video.
        hidden: groupDraw && (isBrush || isTouch),
        prevI: 0, peakSeen: false, dust: 0, touched: false, pts: null,
      };
    });
    // the dust points come from the cards' pixels: read them now, not when a card starts to dissolve mid-clip
    for (const c of this.cards) if (!c.isTouch && !c.hidden && c.tex) c.pts = glyphPoints(c.tex);
    this.setupShots(data, plan, groupDraw);
    this.fx2.clear();
    this.swap = null;
    this.cinders = null;
    const win = groupDraw ? null : this.buildWinner(plan, title);
    this.winTex = win?.full ?? null;
    this.winLayers = win?.layers ?? null;
    this.namePts = win?.namePts ?? null;
    this.fx.prepare(this.ctx);
    this.fx2.prepare(this.ctx);
    if (this.gpu === undefined) {
      this.gpu = '';
      try {
        const gl = this.fx.gl?.gl;
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        if (ext) this.gpu = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      } catch { /* renderer details are optional */ }
    }
  }
  // The winner card is drawn twice: with only the department, and complete; the name is revealed on it later.
  // A LIVE_REVEALS card plays its reveal on the card itself (the tiger's fire, the water's name layer), so it is built for that.
  buildWinner(plan, title) {
    const card = { name: (plan.winner.englishName || '—'), vietnameseName: plan.winner.name, info: plan.winner.department, tier: plan.cardColor, title, live: Boolean(LIVE_REVEALS[plan.cardColor]) };
    const ks = Math.min(2, Math.max(1, this.scale * this.dpr));
    const full = winnerCard(card, ks);
    const layers = { blank: winnerCard({ ...card, name: '', vietnameseName: '' }, ks), full };
    // Sample the lettering now so the reveal only reads the prepared points.
    let namePts = null;
    try { namePts = diffPoints(layers.blank.canvas, full.canvas, 1600); } catch { namePts = null; }
    return { full, layers, namePts };
  }

  /* ---------- an absent winner: their card burns away and fireworks bring the replacement's ---------- */
  // plan: the same round with its new winner (same card design, so the new card lands at exactly the size and place
  // of the old one); onReveal: as for start(), once the new name is on the card; cue(name): 'burn' | 'launch' | 'burst'.
  // Returns false when there is no winner card on screen to burn.
  replaceWinner(plan, onReveal, cue) {
    const t = this.time();
    if (this.swap || !this.video || !this.final || !this.winLayers || t < this.final.t0 || plan.winners?.length !== 1) return false;
    // built before the fire starts, so the animation never waits on it
    const next = this.buildWinner(plan, this.title);
    const g = this.finalGeom(t);
    // the area that burns: the card and its glow, kept at the card's size when the fire caught
    const pad = 120, lw = g.w * g.sc + pad * 2, lh = g.h * g.sc + pad * 2;
    this.revealSound?.stop();
    this.revealSound = null;
    this.onReveal = null;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.swap = { t0: t, plan, next, onReveal, cue, lw, lh, reduce, burn: cardBurn(lh / lw), done: {} };
    this.cinders = cinders();
    cue?.('burn');
    return true;
  }

  swapSteps(ctx, t, dt) {
    const s = this.swap, age = t - s.t0, d = s.done, u = L.view.u, cp = this.cardPos();
    const burnFor = s.reduce ? 0.4 : SWAP.burn, ign = s.reduce ? 0 : SWAP.ignite, b = s.burn;
    if (!d.burnt) {
      // the card heats where the fire will catch, then the fire bursts onto it and runs faster and faster
      let p, heat = 0;
      if (age < ign) { p = b.start - 0.02; heat = (age / ign) ** 1.6; }
      else {
        const k = L.clamp((age - ign) / (burnFor - ign), 0, 1);
        p = b.start - 0.005 + (1.06 - b.start) * (0.3 * k + 0.7 * k * k);
      }
      if (p >= 1.05) { d.burnt = true; if (!s.reduce) this.burnOut(); }
      else this.drawBurning(ctx, t, dt, p, heat, age - ign);
    }
    if (!s.reduce && !d.crackle && age >= SWAP.crackle) { d.crackle = true; s.cue?.('burn'); }
    if (s.reduce) { if (age >= burnFor + 0.1) this.arrive(); return; }
    // two side shells light the sky, then the big one climbs to where the card was and the new card bursts out of it
    SWAP.side.forEach((r, i) => {
      if (d['side' + i] || age < r.at) return;
      d['side' + i] = true;
      const tx = cp.x + r.dx, ty = Math.max(140, cp.y + r.dy);
      s.cue?.('launch');
      this.fx2.rocket({ x0: tx + rand(-50, 50), y0: 1110, tx, ty, dur: r.dur, seq: [r.c], onBurst: (o) => {
        this.fx2.shell(o.x, o.y, { c: r.c, c2: 'white', n: 130, spd: 360 * u, glow: 40, life: [1.1, 1.7] });
        s.cue?.('burst');
      } });
    });
    if (!d.launch && age >= SWAP.launch) {
      d.launch = true;
      s.cue?.('launch');
      const tier = TIER[s.plan.cardColor] || TIER.tiger;
      this.fx2.rocket({ x0: cp.x + rand(-30, 30), y0: 1110, tx: cp.x, ty: cp.y, dur: SWAP.flight, seq: ['gold', tier.fx], onBurst: () => this.arrive() });
    }
    // in case the rocket is lost (sparks cleared, the page hidden), the card still comes
    if (age >= SWAP.launch + SWAP.flight + 0.8) this.arrive();
  }

  // The new winner's card bursts out of the last shell and plays its own reveal, as after the clip.
  arrive() {
    const s = this.swap;
    if (!s || this.swap !== s) return;
    this.swap = null;
    // the last of the smoke clears for the new card
    this.cinders?.hurry(0.5);
    this.plan = s.plan;
    this.winTex = s.next.full;
    this.winLayers = s.next.layers;
    this.namePts = s.next.namePts;
    this.final = { t0: this.time() };
    const live = this.liveReveal();
    this.revealSound = live ? live.sound() : null;
    this.onReveal = s.onReveal;
    const tier = TIER[this.plan.cardColor] || TIER.tiger, cp = this.cardPos(), u = L.view.u;
    this.fx.flash = 0.75;
    this.fx.flashRGB = '255,236,200';
    this.fx.ring(cp.x, cp.y, tier.fx, 700 * cp.s, 1.2, 6);
    this.fx.ring(cp.x, cp.y, 'white', 460 * cp.s, 0.9, 4);
    this.fx.burst(cp.x, cp.y, { c: tier.fx, c2: 'gold', n: 420, spd: 900 * cp.s, tw: 1, g: 60, life: [1.4, 2.6], s: [1.6, 3.2] });
    this.fx.willow(cp.x, cp.y, 'gold', 220);
    if (!s.reduce) this.fx2.shell(cp.x, cp.y, { c: 'gold', c2: tier.fx, mix: 0.4, n: 220, spd: 640 * u, glow: 80, life: [1.3, 2] });
    s.cue?.('burst');
  }

  // the old card, as it was on screen, eaten by the fire line up to p; heat: 0..1 before the fire catches;
  // since: seconds since the fire caught (below 0 before)
  drawBurning(ctx, t, dt, p, heat, since) {
    const s = this.swap, b = s.burn, g = this.finalGeom(t), k = this.scale * this.dpr, u = L.view.u;
    const cw = g.w * g.sc, motion = !s.reduce;
    // the card shudders as it heats, jolts when the fire bursts on, and trembles while it burns
    const sh = !motion ? 0 : since < 0 ? 2.5 * heat : 1.2 + 10 * Math.exp(-since * 5);
    const x0 = g.cx - s.lw / 2 + rand(-1, 1) * sh, y0 = g.cy - s.lh / 2 + rand(-1, 1) * sh * 0.7;
    s.gx = g.cx; s.gy = g.cy; s.cw = cw; s.ch = g.h * g.sc;
    const span = since >= 0 ? b.span(p) : 0;
    // the fire lights the room around the card, flickering
    if (motion) {
      const light = (since < 0 ? 0.14 * heat : 0.3 * Math.min(1.3, 0.45 + span)) * (0.82 + 0.12 * Math.sin(t * 17) + 0.06 * Math.sin(t * 43));
      const R = Math.max(s.lw, s.lh) * 1.15, lx0 = g.cx, ly0 = g.cy + s.lh * 0.12;
      const lg = ctx.createRadialGradient(lx0, ly0, 0, lx0, ly0, R);
      lg.addColorStop(0, `rgba(255,120,35,${light})`);
      lg.addColorStop(0.45, `rgba(255,78,18,${light * 0.45})`);
      lg.addColorStop(1, 'rgba(255,60,10,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = lg;
      ctx.fillRect(lx0 - R, ly0 - R, R * 2, R * 2);
      ctx.restore();
    }
    const pw = Math.ceil(s.lw * k), ph = Math.ceil(s.lh * k);
    if (!s.layer || s.layer.width !== pw || s.layer.height !== ph) {
      s.layer = L.canvas(pw, ph);
      // drawn on every frame, so on the GPU like the overlay itself
      s.lx = s.layer.getContext('2d', { willReadFrequently: false });
    }
    const lx = s.lx;
    lx.globalCompositeOperation = 'source-over';
    lx.globalAlpha = 1;
    lx.setTransform(1, 0, 0, 1, 0, 0);
    lx.clearRect(0, 0, pw, ph);
    lx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    this.drawFinal(lx, t, true);
    if (!s.covered) { s.covered = true; b.cover(s.layer); }
    // the whole card warms in the firelight
    const warm = 0.2 * heat + (since >= 0 ? 0.14 : 0);
    if (warm > 0) {
      lx.globalCompositeOperation = 'source-atop';
      lx.fillStyle = `rgba(255,70,10,${warm})`;
      lx.fillRect(x0, y0, s.lw, s.lh);
    }
    b.paint(p, t, since < 0 ? heat : Math.max(0, 1 - since * 3));
    lx.setTransform(1, 0, 0, 1, 0, 0);
    lx.globalCompositeOperation = 'source-atop';
    lx.drawImage(b.char, 0, 0, pw, ph);
    lx.globalCompositeOperation = 'destination-in';
    lx.drawImage(b.mask, 0, 0, pw, ph);
    lx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(s.layer, x0 * k, y0 * k, pw, ph);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(b.glow, x0 * k, y0 * k, pw, ph);
    // the rim lights the air around it: the same glow, wider and fainter
    ctx.globalAlpha = 0.5;
    ctx.drawImage(b.glow, (x0 - s.lw * 0.03) * k, (y0 - s.lh * 0.03) * k, pw * 1.06, ph * 1.06);
    ctx.globalAlpha = 0.22;
    ctx.drawImage(b.glow, (x0 - s.lw * 0.08) * k, (y0 - s.lh * 0.08) * k, pw * 1.16, ph * 1.16);
    ctx.restore();
    if (!motion || since < 0 || p >= 1) return;
    const C = this.cinders, at = (pts, i) => [x0 + pts[i] * s.lw, y0 + pts[i + 1] * s.lh];
    // the fire bursts onto the card: a flash, a spray of sparks and a gout of flame where it catches
    if (!s.caught) {
      s.caught = true;
      this.fx.flash = 0.42;
      this.fx.flashRGB = '255,130,50';
      const pts = b.front(b.start + 0.015, 18);
      for (let i = 0; i < pts.length; i += 2) {
        const [x, y] = at(pts, i);
        for (let q = 0; q < 4; q++) C?.flame(x + rand(-0.05, 0.05) * cw, y, cw * rand(0.3, 0.5), -cw * rand(0.6, 1.1));
        C?.smoke(x, y - cw * 0.06, cw * rand(0.14, 0.22), -cw * rand(0.25, 0.4), 0.4);
        for (let q = 0; q < 12; q++) {
          const a = -Math.PI / 2 + rand(-1.25, 1.25), v = rand(260, 720) * u;
          this.fx2.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: rand(1, 1.8), g: 260 * u, turb: 60, life: rand(0.6, 1.4), s: rand(1, 2.4) * u, c: Math.random() < 0.35 ? 'white' : Math.random() < 0.6 ? 'gold' : 'amber', tw: rand(4, 9) });
        }
      }
    }
    // flames, smoke, ash and sparks rise off the fire line, more of them the longer it is
    const n = Math.min(1.5, 0.35 + span) * dt, count = (r) => Math.floor(r * n + Math.random());
    let pts = b.front(p, count(300));
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y] = at(pts, i);
      C?.flame(x, y + cw * 0.02, cw * rand(0.12, 0.32), -cw * rand(0.35, 0.8));
    }
    pts = b.front(p, count(34));
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y] = at(pts, i);
      C?.smoke(x, y - cw * 0.08, cw * rand(0.1, 0.2), -cw * rand(0.2, 0.38), rand(0.2, 0.36));
    }
    pts = b.front(p - 0.01, count(60));
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y] = at(pts, i);
      C?.ash(x, y, cw * rand(0.007, 0.022), rand(-0.3, 0.3) * cw, -cw * rand(0.3, 0.85));
    }
    pts = b.front(p, count(220));
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y] = at(pts, i);
      this.fx2.add({ x, y, vx: rand(-80, 80) * u, vy: rand(-320, -120) * u, g: -25 * u, drag: 0.9, turb: 120, life: rand(0.9, 2.2), s: rand(0.7, 1.6) * u, c: Math.random() < 0.3 ? 'white' : Math.random() < 0.6 ? 'gold' : 'amber', tw: rand(5, 10) });
    }
  }

  // the last of the card goes up: a puff of smoke and ash, and a spray of embers where it was
  burnOut() {
    const s = this.swap, C = this.cinders, u = L.view.u;
    if (!s || s.gx === undefined) return;
    const { gx, gy, cw, ch } = s;
    this.fx.flash = 0.25;
    this.fx.flashRGB = '255,110,40';
    for (let i = 0; i < 16; i++) C?.smoke(gx + rand(-0.45, 0.45) * cw, gy + rand(-0.2, 0.45) * ch, cw * rand(0.16, 0.3), -cw * rand(0.12, 0.3), rand(0.25, 0.4));
    for (let i = 0; i < 55; i++) C?.ash(gx + rand(-0.4, 0.4) * cw, gy + rand(-0.4, 0.4) * ch, cw * rand(0.008, 0.024), rand(-0.6, 0.6) * cw, -cw * rand(0.3, 1));
    for (let i = 0; i < 10; i++) C?.flame(gx + rand(-0.35, 0.35) * cw, gy + rand(-0.1, 0.4) * ch, cw * rand(0.2, 0.36), -cw * rand(0.5, 0.9));
    for (let i = 0; i < 140; i++) {
      const a = -Math.PI / 2 + rand(-1.4, 1.4), v = rand(120, 560) * u;
      this.fx2.add({ x: gx + rand(-0.4, 0.4) * cw, y: gy + rand(-0.3, 0.4) * ch, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: rand(1, 2), g: 80 * u, turb: 90, life: rand(0.8, 1.9), s: rand(0.8, 2) * u, c: Math.random() < 0.25 ? 'white' : Math.random() < 0.6 ? 'gold' : 'amber', tw: rand(4, 9) });
    }
  }

  /* ---------- effect 3: fireworks that burst into names ---------- */
  // Every firework of the clip (or an extra canvas rocket in empty sky) explodes into one candidate's
  // name, written only with firework sparks (no text image): the sparks fly out of the burst, settle
  // into the letters, glitter, then fall away as embers. The big final firework spells the winner,
  // whose sparks then drift down into the character's hand.
  setupShots(data, plan, groupDraw) {
    this.shots = [];
    const fw = data.fireworks;
    if (!fw) return;
    const W = data.width || 1920, H = data.height || 1080;
    const names = plan.candidates.map((p) => p.englishName || p.name).filter(Boolean);
    // the big final firework spells the winner's department; the name comes on the card
    const winner = plan.winner.department?.trim() || plan.winner.englishName || plan.winner.name || '—';
    // a heavy sans keeps letters legible when they are drawn only with dots of light
    const font = { family: FONT.sans, weight: 800 };
    const make = (text, o) => {
      const size = L.fitSize(text, font, o.size, o.maxW);
      const { pts, tw } = L.samplePoints(text, font, size, o.pts);
      // keep the whole name on screen
      const half = tw / 2 + size * 0.25;
      const cx = (x) => L.clamp(x * W, half + 20, W - half - 20), cy = (y) => L.clamp(y * H, size, H - size);
      // a name can drift with its firework while the camera pans ("to": where it is at time to.t)
      const to = o.to && { t: o.to.t, x: cx(o.to.x), y: cy(o.to.y) };
      return { text, pts, size, x: cx(o.x), y: cy(o.y), to };
    };
    // the haze the burning letters light around themselves: one blurred copy of the name per shot,
    // drawn once at half resolution, instead of a glow around each of its thousands of stars
    const glow = (shot, c) => {
      if (!shot.text) return null;
      const k = 0.5, fs = shot.size * k, pad = fs * 0.8;
      const m = L.canvas(1, 1).getContext('2d');
      m.font = `800 ${fs}px ${FONT.sans}`;
      const w = Math.ceil(m.measureText(shot.text).width + pad * 2), h = Math.ceil(fs * 2.1 + pad);
      const cv = L.canvas(w, h), x = cv.getContext('2d');
      x.font = m.font;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.filter = `blur(${(fs * 0.12).toFixed(1)}px)`;
      x.fillStyle = `rgb(${COLORS[c] || COLORS.gold})`;
      x.fillText(shot.text, w / 2, h / 2);
      return { img: cv, w: w / k, h: h / k };
    };
    fw.shots.forEach((s, i) => {
      if (!names.length) return;
      const shot = make(names[i % names.length], { x: s.x, y: s.y, to: s.to, size: s.size || 84, maxW: 640, pts: 900 });
      // "at": where the clip's own shell breaks, when the name hangs beside it rather than on top of it
      this.shots.push({ ...s, ...shot, glow: glow(shot, s.c), at: s.at && { x: s.at.x * W, y: s.at.y * H }, grp: 100 + i, hold: s.hold || 1.5 });
    });
    const w = fw.winner;
    const win = groupDraw ? { text: '', pts: [], x: w.x * W, y: w.y * H }
      // a department is longer than a name: more stars keep its smaller letters readable
      : make(winner, { x: w.x, y: w.y, size: 140, maxW: 1300, pts: Math.max(2200, Math.min(4000, winner.length * 170)) });
    this.shots.push({ ...w, ...win, glow: glow(win, 'gold'), c: w.c || 'cyan', grp: 99, hold: (w.release ?? w.t + 1.5) - w.t, isWinner: true, hand: w.hand && { x: w.hand.x * W, y: w.hand.y * H } });
  }

  // where a shot's name is at time t (it may drift with the camera)
  shotPos(s, t) {
    if (!s.to) return { x: s.x, y: s.y };
    const k = L.ease.inOutSine(L.clamp((t - s.t) / Math.max(0.01, s.to.t - s.t), 0, 1));
    return { x: L.lerp(s.x, s.to.x, k), y: L.lerp(s.y, s.to.y, k) };
  }

  fireworks(t, dt) {
    const u = L.view.u;
    // move the sparks of drifting names along with their firework
    const shift = {};
    for (const s of this.shots || []) {
      if (!s.fired || s.done) continue;
      let dx = 0, dy = 0;
      if (s.to) {
        const p = this.shotPos(s, t);
        if (s.px !== undefined) { dx = p.x - s.px; dy = p.y - s.py; }
        s.px = p.x; s.py = p.y;
      }
      // a real shaped shell never hangs still: its stars slowly droop under gravity
      const age = t - s.t - 0.3;
      if (age > 0) {
        const sag = (s.isWinner ? 5 : 11) * u * Math.min(1, age) * dt;
        s.sag = (s.sag || 0) + sag;
        dy += sag;
      }
      if (dx || dy) shift[s.grp] = [dx, dy];
    }
    for (const p of Object.keys(shift).length ? this.fx.ps : []) {
      const d = shift[p.grp];
      if (!d) continue;
      p.x += d[0]; p.y += d[1];
      if (p.tx !== undefined) { p.tx += d[0]; p.ty += d[1]; }
      // the tail moves with the name too: only a star's own motion should streak
      if (p.hx) for (let j = 0; j < p.hx.length; j += 2) { p.hx[j] += d[0]; p.hx[j + 1] += d[1]; }
    }
    for (const s of this.shots || []) {
      if (s.rocket && !s.launched && t >= s.t - s.rocket.dur) {
        s.launched = true;
        if (t - s.t < 0.2) {
          this.fx.rocket({ x0: s.rocket.x0 * (this.data.width || 1920), y0: (s.rocket.y0 ?? 1.02) * (this.data.height || 1080), tx: s.x, ty: s.y, dur: Math.max(0.15, s.t - t), seq: [s.c] });
        }
      }
      if (!s.fired && t >= s.t) {
        s.fired = true;
        // after a skip, old shots are dropped instead of all bursting at once
        if (t - s.t > 0.6) { s.done = s.dropped = true; continue; }
        const win = s.isWinner;
        // the shell itself: streaking stars thrown out over a sphere, then the stars that spell the name
        // the stars leave from the clip's own shell, so the name is born out of a real explosion
        const o = s.at || s;
        this.fx.shell(o.x, o.y, { c: s.c, c2: 'white', n: win ? 200 : 85, spd: (win ? 520 : 290) * u, glow: win ? 70 : 34, life: win ? [1.3, 2] : [1, 1.6] });
        if (win) { this.fx.flash = 0.1; this.fx.flashRGB = '170,240,255'; }
        if (s.pts.length) {
          this.fx.textBurst(o.x, o.y, s.pts, s.x, s.y, { c: win ? 'gold' : s.c, c2: 'white', grp: s.grp, size: win ? 1.35 : 1.15, mix: s.mix ?? (win ? 0.1 : 0.15),
            // snap into the letters quickly, like a shaped shell, so the name reads while it hangs;
            // the stars streak on their way out and burn unevenly once they are in place
            spd: win ? 620 : 420, seekAt: [0.1, 0.24], ks: [2.4, 3.4], trail: 3, heat: 0.12, tw: 0, glit: 0.1 });
        }
        s.sag = 0;
      }
      // while the name hangs in the sky its letters crackle and shed tiny falling sparks
      if (s.fired && !s.done && s.pts.length && t > s.t + 0.45) {
        const pos = this.shotPos(s, t), np = s.pts.length / 2;
        let n = np * (s.isWinner ? 0.05 : 0.03) * dt * 30;
        while (n > 0 && (n >= 1 || Math.random() < n)) {
          n -= 1;
          const j = ((Math.random() * np) | 0) * 2;
          const p = this.fx.spawn();
          if (!p) break;
          p.x = pos.x + s.pts[j]; p.y = pos.y + (s.sag || 0) + s.pts[j + 1];
          p.vx = rand(-25, 25) * u; p.vy = rand(-10, 40) * u; p.g = 120 * u; p.drag = 1.2;
          p.life = rand(0.35, 0.9); p.s = rand(0.6, 1.2) * u; p.c = Math.random() < 0.6 ? 'white' : s.isWinner ? 'gold' : s.c;
          p.glit = 0.35; p.trail = 3; p.ember = true;
        }
      }
      if (s.fired && !s.done && t >= s.t + s.hold) {
        s.done = true;
        if (s.isWinner && s.hand) {
          // the name's sparks drift down into the open hand with the rest of the firework
          const dx = s.hand.x - s.x, dy = s.hand.y - s.y;
          this.fx.fadeGroup(s.grp, 1.8, { vx: dx * 0.9, vy: dy * 0.9, g: 10 * u, turb: 40 });
        } else {
          // the letters break up and rain down like the embers of a real shell
          this.fx.fadeGroup(s.grp, 1.1, { vx: 0, vy: 40 * u, g: 150 * u, turb: 25 });
        }
      }
    }
  }

  // the soft glow under each hanging name: rises as the stars settle, dies quickly once they fall
  drawShotGlows(ctx, t) {
    let on = false;
    for (const s of this.shots || []) {
      if (!s.glow || !s.fired || s.dropped) continue;
      const age = t - s.t;
      const a = (s.isWinner ? 0.55 : 0.45) * L.clamp((age - 0.2) / 0.4, 0, 1) * L.clamp(1 - (age - s.hold) / 0.5, 0, 1);
      if (a <= 0.01) continue;
      if (!on) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; on = true; }
      const p = this.shotPos(s, t), g = s.glow;
      ctx.globalAlpha = a;
      ctx.drawImage(g.img, p.x - g.w / 2, p.y + (s.sag || 0) - g.h / 2, g.w, g.h);
    }
    if (on) ctx.restore();
  }

  cardW(w, brush) { return brush ? w * 1.1 + 16 : w * 1.7 + 18; }
  cardH(h) { return h * 1.05 + 14; }
  // where the winner card lands; each effect can override it (e.g. beside the character)
  cardPos() {
    const c = (this.data && this.data.card) || {};
    return { x: c.x ?? 960, y: c.y ?? 700, s: c.s ?? 1 };
  }
  geom(fr) {
    const [, x0, y0, x1, y1, x2, y2, x3, y3] = fr;
    const ux = x1 - x0, uy = y1 - y0, vx = x3 - x0, vy = y3 - y0;
    return { cx: (x0 + x2) / 2, cy: (y0 + y2) / 2, w: Math.hypot(ux, uy), h: Math.hypot(vx, vy), ang: Math.atan2(uy, ux) };
  }
  sample(card, t) {
    const fr = card.col.frames, fp = t * this.data.fps;
    const i = Math.floor(fp) - card.f0;
    if (i < 0 || i >= fr.length) return null;
    const a = fr[i], b = fr[Math.min(fr.length - 1, i + 1)], u = fp - Math.floor(fp);
    const m = a.map((v, j) => (j === 0 ? v : v + (b[j] - v) * u));
    return { g: this.geom(m), i: m[9], rev: m[10] };
  }

  /* ---------- per frame ---------- */
  // Display callbacks can stop together while ordinary timers still run. Deliver the
  // result on the show clock, including draws whose name lands after the clip ends.
  advancePlayback = () => {
    const video = this.video;
    if (!video || !this.data) return;
    const now = performance.now(), t = this.time(now);
    const duration = Number.isFinite(video.duration) ? video.duration : this.data.duration;
    const animationGap = now - this.lastAnimation;
    const videoGap = now - this.stamp;
    const framesStalled = animationGap >= FRAME_STALL_MS && (!video.requestVideoFrameCallback || videoGap >= FRAME_STALL_MS);

    // the card arrives at the moon, or later when a replacement's card bursts in
    if (this.onReveal && t >= (this.final ? this.final.t0 : this.data.moon) + this.revealName()) {
      const reveal = this.onReveal;
      this.onReveal = null;
      reveal((framesStalled && !document.hidden) || this.ctx.isContextLost?.() === true);
      if (this.video !== video) return;
    }
    if (this.onClipEnd && (video.ended || t >= duration + 0.25)) {
      const end = this.onClipEnd;
      this.onClipEnd = null;
      end();
    }
    if (document.hidden) return;
    // Ask for a fresh frame once if the player stops presenting. Seeking the existing
    // source preserves the draw and avoids reloading the clip from the beginning.
    const mediaBehind = t - video.currentTime >= FRAME_STALL_MS / 1000;
    if ((mediaBehind || (video.requestVideoFrameCallback && videoGap >= FRAME_STALL_MS)) && !this.triedFrameRecovery &&
        !video.paused && !video.seeking && video.readyState >= 1 && t < duration - 0.25) {
      this.triedFrameRecovery = true;
      video.currentTime = t;
    }
    if (animationGap >= 100) this.paint(now);
  };
  loop = (frameTime) => {
    this.raf = requestAnimationFrame(this.loop);
    const now = this.lastAnimation = performance.now();
    if (document.hidden) return;
    // At most ~60 paints a second. Chrome on Windows runs animation frames at the primary display's rate: with a
    // 120–165 Hz laptop panel extending onto a 60 Hz projector or LED wall, every overlay frame would be drawn two
    // or three times for each one the wall shows, and those extra paints are what make the show stutter.
    // Displays of up to ~90 Hz (60, 72, 75 Hz projectors) are painted every frame as before; on a faster one a paint
    // is due once its slot (every 1/60 s) has come, give or take a few ms of frame-time jitter.
    const t = typeof frameTime === 'number' ? frameTime : now;
    const step = this.lastFrame ? t - this.lastFrame : 0;
    this.lastFrame = t;
    if (step > 0 && step < 100) this.frameStep = this.frameStep ? this.frameStep * 0.9 + step * 0.1 : step;
    if (!(this.frameStep < FAST_DISPLAY_MS)) { this.nextPaint = 0; this.paint(now); return; }
    if (this.nextPaint && t < this.nextPaint - PAINT_SLACK) return;
    this.nextPaint = this.nextPaint && t - this.nextPaint < PAINT_SLOT ? this.nextPaint + PAINT_SLOT : t + PAINT_SLOT;
    this.paint(now);
  };
  paint(now) {
    if (!this.data) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.adapt(now - this.last);
    this.last = now;
    const t = this.time(now);
    // Track the camera from the last presented frame during healthy playback.
    // Use the show clock through interruptions and across the end of the clip.
    const frameAge = (now - this.stamp) / 1000;
    const mediaTime = this.mediaTime + frameAge;
    const trackingTime = frameAge < 0.1 && Math.abs(mediaTime - t) < 0.25 ? mediaTime : t;
    const ctx = this.ctx;
    const pf = this.perf && this.video && !this.video.paused ? this.perf : null;
    if (pf && pf.lastNow) {
      const iv = now - pf.lastNow;
      pf.iv.push(iv);
      if (iv > 50) pf.slow.push([+t.toFixed(2), Math.round(iv)]);
    }
    if (this.perf) this.perf.lastNow = pf ? now : 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const s = this.scale * this.dpr;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    for (const c of this.cards) this.drawCard(ctx, c, trackingTime);
    this.fireworks(trackingTime, dt);
    this.finale(t, dt);
    this.fx.update(dt);
    this.drawShotGlows(ctx, trackingTime);
    const f0 = pf ? performance.now() : 0;
    this.fx.draw(ctx);
    if (pf) pf.fx.push(performance.now() - f0);
    if (this.swap) this.swapSteps(ctx, t, dt);
    else if (this.final && this.winTex) {
      this.revealSteps(t, dt);
      this.drawFinal(ctx, t);
    }
    // the flames, smoke and ash of a burning card, until the last of them is gone
    if (this.cinders && !this.cinders.step(ctx, dt) && !this.swap) this.cinders = null;
    this.fx2.update(dt);
    this.fx2.draw(ctx);
    this.fx.drawFlash(ctx);
    if (pf) {
      const w = performance.now() - now;
      pf.work.push(w);
      if (w > 20) pf.heavy.push([+t.toFixed(2), Math.round(w), this.fx.ps.length]);
    }
  }

  /* ---------- playback measurements (sent to the server after each draw) ---------- */
  perfStart(meta) {
    this.perfStop();
    const v = this.video, q = v && v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
    const pf = this.perf = {
      meta, video: v, t0: performance.now(), iv: [], work: [], fx: [], slow: [], heavy: [], lt: [], waits: [],
      vFrames: 0, vGapMax: 0, vGaps: [], q0: q ? [q.totalVideoFrames, q.droppedVideoFrames] : null, lastNow: 0,
    };
    try {
      pf.obs = new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (pf.lt.length < 60) pf.lt.push([+(this.time()).toFixed(2), Math.round(e.duration)]);
      });
      pf.obs.observe({ type: 'longtask' });
    } catch { /* not supported */ }
    pf.onWait = () => { if (pf.waits.length < 40) pf.waits.push(+v.currentTime.toFixed(2)); };
    if (v) v.addEventListener('waiting', pf.onWait);
  }
  perfStop() {
    const pf = this.perf;
    if (!pf) return null;
    this.perf = null;
    if (pf.obs) pf.obs.disconnect();
    if (pf.video) pf.video.removeEventListener('waiting', pf.onWait);
    return pf;
  }
  // stop = false: the numbers so far, and keep measuring
  perfReport(stop = true) {
    const pf = stop ? this.perfStop() : this.perf;
    if (!pf || !pf.iv.length) return null;
    const stat = (a) => {
      const s = [...a].sort((x, y) => x - y), n = s.length, r = (x) => Math.round(x * 10) / 10;
      return { n, avg: r(s.reduce((x, y) => x + y, 0) / n), p50: r(s[n >> 1]), p95: r(s[Math.floor(n * 0.95)]), max: r(s[n - 1]) };
    };
    const v = pf.video, q = v && v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
    const secs = (performance.now() - pf.t0) / 1000;
    return {
      ...pf.meta,
      seconds: Math.round(secs * 10) / 10,
      fps: Math.round((pf.iv.length / secs) * 10) / 10,
      frameMs: stat(pf.iv), overlayMs: stat(pf.work), sparksMs: pf.fx.length ? stat(pf.fx) : null, sparks: this.fx.ps.length,
      over34: pf.iv.filter((x) => x > 34).length, over50: pf.iv.filter((x) => x > 50).length, over100: pf.iv.filter((x) => x > 100).length,
      slowFrames: pf.slow.slice(0, 40), heavyOverlay: pf.heavy.slice(0, 40), longTasks: pf.lt, videoWaits: pf.waits,
      video: q && pf.q0 ? { decoded: q.totalVideoFrames - pf.q0[0], dropped: q.droppedVideoFrames - pf.q0[1], shown: pf.vFrames, gapMax: Math.round(pf.vGapMax), gaps: pf.vGaps.slice(0, 40), w: v.videoWidth, h: v.videoHeight } : null,
      canvas: [this.canvas.width, this.canvas.height], css: [Math.round(this.cssW || 0), Math.round(this.cssH || 0)],
      screen: [screen.width, screen.height], dpr: window.devicePixelRatio, cores: navigator.hardwareConcurrency, mem: navigator.deviceMemory,
      gpu: this.gpu, sparksGL: Boolean(this.fx.gl && !this.fx.gl.lost), cpuCanvas: this.cpuCanvas, ua: navigator.userAgent,
    };
  }

  // A slow machine cannot fill a 2560px canvas over a 2K clip 60 times a second, and both stutter.
  // When frames keep running long during a show, draw the overlay at a lower resolution (kept for the session).
  adapt(ms) {
    if (!this.video || this.video.paused || ms > 250) { this.slow = 0; this.frames = 0; return; }
    this.frames = (this.frames || 0) + 1;
    this.slow = (this.slow || 0) + (ms > 24 ? 1 : 0);
    if (this.frames < 90) return;
    const w = this.canvas.width;
    if (this.slow > 45 && w > 1300 && this.cssW) {
      this.capW = w > 1950 ? 1920 : 1280;
      this.resize(this.cssW, this.cssH, this.wantW);
    }
    this.frames = 0; this.slow = 0;
  }

  drawCard(ctx, card, t) {
    const sm = this.sample(card, t);
    if (!sm) return;
    const { g, i, rev } = sm;
    if (card.isTouch) return this.drawTouchCard(ctx, card, g, t);
    if (card.hidden) return;
    if (i >= 0.92) card.peakSeen = true;
    // after the peak the original text breaks apart quickly, so the card fades on a steeper curve
    let alpha = card.peakSeen ? L.clamp((i - 0.45) / 0.4, 0, 1) : L.clamp((i - 0.06) * 1.7, 0, 1);
    // dissolve over ~0.6s even when the source text vanishes in a couple of frames
    const fdt = card.lastT === undefined ? 0 : Math.max(0, t - card.lastT);
    card.lastT = t;
    if (card.peakSeen && fdt < 0.2) alpha = Math.max(alpha, card.prevI - fdt * 1.7);
    const cw = card.isPanel ? g.w * 0.95 : this.cardW(g.w, card.isBrush), ch = this.cardH(g.h);
    // dissolve: every drop in visibility after the peak turns into gold dust
    if (card.peakSeen && alpha < card.prevI) this.dust(card, g, cw, ch, card.prevI - alpha);
    card.prevI = alpha;
    if (alpha <= 0.01) return;
    const rv = L.clamp(rev, 0, 1);
    ctx.save();
    ctx.translate(g.cx, g.cy);
    ctx.rotate(g.ang);
    ctx.globalAlpha = alpha;
    const tex = card.tex, vis = Math.max(0.001, rv);
    ctx.drawImage(tex, 0, 0, tex.width, tex.height * vis, -cw / 2, -ch / 2, cw, ch * vis);
    // extra additive bloom so the names glow like the original light-writing
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.45;
    ctx.drawImage(tex, 0, 0, tex.width, tex.height * vis, -cw / 2, -ch / 2, cw, ch * vis);
    ctx.restore();
    // brush tip / unrolling edge sparkle
    if (rv > 0.02 && rv < 0.995 && alpha > 0.2) {
      const ey = -ch / 2 + ch * rv;
      const n = card.isBrush ? 6 : 2;
      for (let k = 0; k < n; k++) {
        const ex = rand(-cw / 2, cw / 2);
        const wx = g.cx + Math.cos(g.ang) * ex - Math.sin(g.ang) * ey;
        const wy = g.cy + Math.sin(g.ang) * ex + Math.cos(g.ang) * ey;
        this.fx.add({ x: wx, y: wy, vx: rand(-30, 30), vy: rand(-20, 60), g: 90, drag: 1.5, life: rand(0.3, 0.8), s: rand(0.8, 2), c: Math.random() < 0.3 ? 'white' : 'gold' });
      }
    }
  }

  // Effect 2: the touched card carries the winner's department and lights up when touched.
  drawTouchCard(ctx, card, g, t) {
    const local = t - card.f0 / this.data.fps;
    const touch = this.data.touch ?? Infinity;
    const write = L.clamp((local - 0.15) / 0.9, 0, 1);
    if (write <= 0) return;
    const glow = t >= touch ? Math.max(0, 1 - (t - touch) / 0.9) : 0;
    if (!card.hidden) this.drawTouchName(ctx, card, g, write, glow);
    // The touch still triggers a burst of light in group rounds.
    if (t >= touch && !card.touched) {
      card.touched = true;
      const tier = TIER[this.plan.cardColor] || TIER.tiger;
      this.fx.flash = 0.25;
      this.fx.ring(g.cx, g.cy, tier.fx, 620, 1.1, 6);
      this.fx.burst(g.cx, g.cy, { c: tier.fx, c2: 'gold', n: 360, spd: 820, tw: 1, g: 40, life: [1.2, 2.2], s: [1.6, 3] });
    }
  }

  drawTouchName(ctx, card, g, write, glow) {
    const cw = g.w, ch = g.h;
    ctx.save();
    ctx.translate(g.cx, g.cy);
    ctx.rotate(g.ang);
    const tex = card.tex;
    ctx.drawImage(tex, 0, 0, tex.width, tex.height * write, -cw / 2, -ch / 2, cw, ch * write);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.25 + glow * 0.75;
    ctx.drawImage(tex, 0, 0, tex.width, tex.height * write, -cw / 2, -ch / 2, cw, ch * write);
    ctx.restore();
    // writing sparkle at the reveal edge
    if (write < 1) {
      const ey = -ch / 2 + ch * (0.16 + 0.54 * write);
      for (let k = 0; k < 5; k++) {
        const ex = rand(-cw * 0.35, cw * 0.35);
        this.fx.add({ x: g.cx + Math.cos(g.ang) * ex - Math.sin(g.ang) * ey, y: g.cy + Math.sin(g.ang) * ex + Math.cos(g.ang) * ey, vx: rand(-40, 40), vy: rand(-30, 60), g: 80, drag: 1.4, life: rand(0.3, 0.8), s: rand(0.9, 2.2), c: Math.random() < 0.3 ? 'white' : 'gold' });
      }
    }
  }

  // the letters break apart into gold dust: particles start on the glyph strokes and drift up
  dust(card, g, cw, ch, drop) {
    if (!card.pts) card.pts = glyphPoints(card.tex);
    const pts = card.pts, np = pts.length / 2;
    if (!np) return;
    card.dust += drop * np * 1.4;
    const cos = Math.cos(g.ang), sin = Math.sin(g.ang);
    const size = Math.max(0.8, Math.min(2.2, Math.sqrt(cw * ch) / 160));
    while (card.dust >= 1) {
      card.dust -= 1;
      const j = ((Math.random() * np) | 0) * 2;
      const lx = pts[j] * cw + rand(-1.5, 1.5), ly = pts[j + 1] * ch + rand(-1.5, 1.5);
      this.fx.add({
        x: g.cx + cos * lx - sin * ly, y: g.cy + sin * lx + cos * ly,
        vx: rand(-15, 40), vy: rand(-60, -8), turb: rand(50, 120), drag: 0.8, g: -14,
        life: rand(1.2, 2.6), s: rand(0.6, 1.4) * size, c: Math.random() < 0.18 ? 'white' : Math.random() < 0.3 ? 'amber' : 'gold', fi: 0.05, tw: rand(4, 9),
      });
    }
  }

  finale(t, dt) {
    const d = this.data;
    // golden dust sucked into the centre during the vortex
    if (t > d.vortex - 0.4 && t < d.moon) {
      const n = Math.round(420 * dt);
      for (let k = 0; k < n; k++) {
        const a = rand(TAU), r = rand(380, 900);
        this.fx.add({ m: M.SPIRAL, x: this.cardPos().x + Math.cos(a) * r, y: this.cardPos().y - 140 + Math.sin(a) * r * 0.6, cx: this.cardPos().x, cy: this.cardPos().y - 100, pull: rand(160, 280), swirl: rand(260, 420), life: 3, s: rand(1, 2.4), c: Math.random() < 0.25 ? 'white' : 'gold' });
      }
    }
    if (t >= d.moon && !this.final) {
      const tier = TIER[this.plan.cardColor] || TIER.tiger;
      this.final = { t0: d.moon };
      this.fx.flash = 0.75;
      this.fx.flashRGB = '255,236,200';
      const cp = this.cardPos();
      this.fx.ring(cp.x, cp.y, tier.fx, 700 * cp.s, 1.2, 6);
      this.fx.ring(cp.x, cp.y, 'white', 460 * cp.s, 0.9, 4);
      this.fx.burst(cp.x, cp.y, { c: tier.fx, c2: 'gold', n: 420, spd: 900 * cp.s, tw: 1, g: 60, life: [1.4, 2.6], s: [1.6, 3.2] });
      this.fx.willow(cp.x, cp.y, 'gold', 220);
    }
  }

  // Size and place of the final card at time t: it zooms in, floats, and beats while the name is awaited
  replayWaterAt(clientX, clientY) {
    if (!this.final || this.swap || this.plan?.cardColor !== 'water' || !this.winLayers ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = this.time(), g = this.finalGeom(t), bounds = this.canvas.getBoundingClientRect();
    const x = (clientX - bounds.left) * L.view.W / bounds.width;
    const y = (clientY - bounds.top) * L.view.H / bounds.height;
    if (Math.abs(x - g.cx) <= g.w * g.sc / 2 && Math.abs(y - g.cy) <= g.h * g.sc / 2) {
      this.final.replayAt = t;
    }
  }
  finalGeom(t) {
    // real: seconds since the card arrived; age: the card's own clock, which a retimed reveal runs slower or faster
    const real = t - (this.final.replayAt ?? this.final.t0);
    const timed = this.liveReveal(), age = timed ? timed.clock(real) : real;
    const e = Math.min(1, (t - this.final.t0) / 1.25);
    const W = this.winTex, cp = this.cardPos();
    const fit = Math.min(0.86, 650 / W.h);
    const w = W.w * fit * cp.s, h = W.h * fit * cp.s;
    const r = this.final.r;
    // heartbeat: each beat swells the card a little; once the name is there it settles
    let pulse = 0;
    if (r && age < r.name + 0.4) for (const b of r.beats) if (age >= b) pulse += Math.exp(-(age - b) * 10) * (1 - Math.exp(-(age - b) * 60));
    // in the last moment before the name the card trembles
    // (a live reveal has its own camera instead: in on the action, with its own shake)
    const cam = r?.live ? r.live.camera(age) : null;
    const tremble = cam ? 1.6 * cam.shake : r && age < r.name ? L.clamp((age - (r.name - 0.9)) / 0.9, 0, 1) : 0;
    const entrance = this.plan.cardColor === 'tiger' ? 0.9 + 0.1 * L.ease.outCubic(e) : 0.06 + 0.94 * L.ease.outBack(e);
    let sc = entrance * (1 + 0.022 * Math.min(1.5, pulse));
    let cx = cp.x + (tremble ? rand(-1, 1) * 3.5 * tremble : 0);
    let cy = cp.y + Math.sin(t * 1.4) * 6 * e + (tremble ? rand(-1, 1) * 2.5 * tremble : 0);
    if (cam) {
      // zoom about the camera's focus: the card's centre moves away from it as the card grows
      cx += (0.5 - cam.fx) * w * sc * (cam.z - 1);
      cy += (0.5 - cam.fy) * h * sc * (cam.z - 1);
      sc *= cam.z;
    }
    return { age, real, e, w, h, sc, cx, cy, pulse };
  }

  // seconds after the card arrives when the name is complete on it
  revealName() {
    const live = this.liveReveal();
    return live ? live.realName : REVEAL.name;
  }

  // the card's live reveal (LIVE_REVEALS, timed for this card), when it plays one
  liveReveal() {
    const tier = this.plan?.cardColor;
    if (!this.winLayers || !LIVE_REVEALS[tier]) return null;
    if (this.liveFor !== this.winLayers) { this.liveFor = this.winLayers; this.live = liveReveal(tier, this.winLayers.full, this.timing); }
    return this.live;
  }

  // a point of the card (0..1 of its size) on screen
  cardPoint(g, nx, ny) {
    return { x: g.cx + (nx - 0.5) * g.w * g.sc, y: g.cy + (ny - 0.5) * g.h * g.sc };
  }

  // The name reveal on the winner card: a held breath, then the name
  revealSteps(t, dt) {
    const f = this.final;
    if (!f.r) {
      // heartbeats that come faster and faster until the name
      const beats = [];
      for (let b = REVEAL.beats, gap = 0.8; b < REVEAL.name - 0.15; b += gap, gap = Math.max(0.2, gap * 0.8)) beats.push(b);
      const live = this.liveReveal();
      f.r = live ? { name: live.name, beats: [], done: {}, live, tier: this.plan.cardColor, tiger: this.plan.cardColor === 'tiger' } : { name: REVEAL.name, beats, done: {} };
    }
    const r = f.r, d = r.done, g = this.finalGeom(t), age = g.age, u = L.view.u;
    const tier = TIER[this.plan.cardColor] || TIER.tiger;
    const np = this.namePts;
    const nameAt = np ? this.cardPoint(g, np.cx, np.cy) : { x: g.cx, y: g.cy - g.h * 0.08 };
    if (r.live) this.revealSound?.sync(age, this.video?.muted ? 0 : (this.video?.volume ?? 1), r.live.speed(g.real), g.real);
    if (r.tiger) return this.tigerSteps(t, dt, g, nameAt);
    if (r.tier === 'water' || r.tier === 'rooster') return; // these animate in card coordinates
    // while the name is still blank, gold dust spirals into its place, faster and faster
    const from = 1.1;
    if (age > from && age < r.name - 0.35) {
      const k = L.clamp((age - from) / (r.name - from), 0, 1);
      let n = (40 + 420 * k * k) * dt;
      const spread = np ? np.w * g.w * g.sc * 0.4 : 120;
      while (n > 0 && (n >= 1 || Math.random() < n)) {
        n -= 1;
        const a = rand(TAU), rr = rand(220, 520) * u;
        this.fx2.add({ m: M.SPIRAL, x: nameAt.x + Math.cos(a) * rr, y: nameAt.y + Math.sin(a) * rr * 0.55, cx: nameAt.x + rand(-1, 1) * spread, cy: nameAt.y, pull: rand(120, 220), swirl: rand(220, 380) * (Math.random() < 0.5 ? 1 : -1), life: 2.5, s: rand(0.8, 1.8) * u, c: Math.random() < 0.3 ? 'white' : 'gold', fi: 0.2 });
      }
    }
    for (let i = 0; i < r.beats.length; i++) {
      if (d['b' + i] || age < r.beats[i]) continue;
      d['b' + i] = true;
      const k = i / Math.max(1, r.beats.length - 1);
      this.fx.ring(nameAt.x, nameAt.y, tier.fx, (180 + 220 * k) * u, 0.55, 2 + 2 * k, 0.4);
    }
    // the sparks of the name burst from its centre and settle into the letters
    if (!d.gather && age >= r.name - 0.45) {
      d.gather = true;
      if (np) {
        for (let i = 0; i < np.pts.length; i += 2) {
          const p = this.fx2.spawn();
          if (!p) break;
          const tgt = this.cardPoint(g, np.pts[i], np.pts[i + 1]);
          const a = rand(TAU), rr = rand(10, 90) * u;
          p.m = M.SEEK; p.x = nameAt.x + Math.cos(a) * rr; p.y = nameAt.y + Math.sin(a) * rr * 0.7;
          p.vx = Math.cos(a) * rand(120, 320) * u; p.vy = Math.sin(a) * rand(120, 320) * u;
          p.tx = tgt.x; p.ty = tgt.y; p.seekAt = rand(0, 0.08); p.ks = rand(2.2, 3.4); p.life = Infinity;
          p.s = rand(1.1, 1.9) * u; p.c = Math.random() < 0.3 ? 'white' : 'gold';
          p.tw = rand(3, 8); p.grp = 98; p.fi = 0.15; p.trail = 3;
        }
      }
    }
    if (!d.name && age >= r.name) {
      d.name = true;
      this.fx2.fadeGroup(98, 1.2, { burst: { x: nameAt.x, y: nameAt.y, v: 320 * u }, vy: -20 * u, g: 40 * u, turb: 30 });
      this.fx.flash = 0.7;
      this.fx.flashRGB = '255,236,200';
      this.fx.ring(nameAt.x, nameAt.y, tier.fx, 760 * u, 1.2, 6);
      this.fx.ring(nameAt.x, nameAt.y, 'white', 480 * u, 0.9, 4);
      this.fx.burst(nameAt.x, nameAt.y, { c: tier.fx, c2: 'gold', n: 460, spd: 950 * u, tw: 1, g: 60, life: [1.4, 2.6], s: [1.6, 3.2] });
      this.fx.willow(nameAt.x, nameAt.y, 'gold', 240);
    }
  }

  // The tiger card: no heartbeat; the tiger looks around, roars, and its fire leaves the name behind.
  // Sparks and embers fly off the flame; the burst comes as the flame finishes uncovering the name.
  tigerSteps(t, dt, g, nameAt) {
    const r = this.final.r, d = r.done, age = g.age, u = L.view.u, st = tigerRoarStrength(age);
    const tier = TIER.tiger;
    // the first roar only coughs: a few embers and a wisp of smoke
    if (!d.cough && age >= TIGER_REVEAL.cough) {
      d.cough = true;
      const m = tigerMouth(), mp = this.cardPoint(g, m.x, m.y);
      for (let k = 0; k < 26; k++) {
        const a = m.ang - 0.4 + rand(-0.5, 0.5), v = rand(80, 260) * u;
        this.fx2.add({ x: mp.x, y: mp.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2, g: -40 * u, turb: 60, life: rand(0.5, 1.1), s: rand(0.8, 1.6) * u, c: Math.random() < 0.5 ? 'amber' : 'red', tw: 6 });
      }
    }
    if (!d.roar && age >= TIGER_REVEAL.roar) {
      d.roar = true;
      const m = tigerMouth(), mp = this.cardPoint(g, m.x, m.y);
      // the roar hits the whole room: an orange flash, a shockwave, sparks thrown far past the card
      this.fx.flash = 0.6;
      this.fx.flashRGB = '255,130,50';
      this.fx.ring(mp.x, mp.y, 'amber', 520 * u, 0.7, 6, 0.55);
      this.fx.ring(mp.x, mp.y, 'red', 900 * u, 1, 4, 0.45);
      for (let k = 0; k < 160; k++) {
        const a = m.ang + rand(-0.7, 0.7), v = rand(700, 1700) * u;
        this.fx2.add({ x: mp.x, y: mp.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: rand(0.8, 1.6), g: 120 * u, turb: 40, life: rand(0.8, 1.8), s: rand(1, 2.6) * u, c: Math.random() < 0.3 ? 'white' : Math.random() < 0.6 ? 'gold' : 'amber', tw: rand(4, 9) });
      }
    }
    if (st > 0.02) {
      const m = tigerMouth(), mp = this.cardPoint(g, m.x, m.y), front = this.cardPoint(g, tigerFlame(age), 0.42);
      let n = 260 * st * dt;
      while (n > 0 && (n >= 1 || Math.random() < n)) {
        n -= 1;
        const a = m.ang + rand(-0.3, 0.3), v = rand(500, 1100) * u * g.sc;
        this.fx2.add({ x: mp.x, y: mp.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: rand(1.2, 2.2), g: -60 * u, turb: 80, life: rand(0.5, 1.2), s: rand(0.9, 2.2) * u, c: Math.random() < 0.25 ? 'white' : Math.random() < 0.5 ? 'gold' : 'amber', tw: rand(4, 9) });
      }
      // embers shed at the flame's leading edge
      // embers shed at the flame's leading edge carry on past the card, out over the screen
      if (front.x > mp.x && age < r.name) for (let k = 0; k < 4; k++) this.fx2.add({ x: front.x + rand(-20, 20) * u, y: front.y + rand(-110, 110) * u * g.sc, vx: rand(200, 650) * u, vy: rand(-220, -30) * u, drag: 0.7, g: -30 * u, turb: 90, life: rand(0.9, 2), s: rand(1, 2.6) * u, c: Math.random() < 0.5 ? 'amber' : 'red', tw: 6 });
    }
    if (!d.name && age >= r.name) {
      d.name = true;
      this.fx.flash = 0.5;
      this.fx.flashRGB = '255,200,140';
      this.fx.ring(nameAt.x, nameAt.y, tier.fx, 760 * u, 1.2, 6);
      this.fx.ring(nameAt.x, nameAt.y, 'white', 480 * u, 0.9, 4);
      this.fx.burst(nameAt.x, nameAt.y, { c: 'amber', c2: 'gold', n: 420, spd: 900 * u, tw: 1, g: 60, life: [1.4, 2.6], s: [1.6, 3.2] });
      this.fx.willow(nameAt.x, nameAt.y, 'gold', 220);
    }
  }

  // bare: only the card (it is burning), without the darkened room or the sparkles around it
  drawFinal(ctx, t, bare = false) {
    const g = this.finalGeom(t), { age, e, w, h, sc, cx, cy } = g;
    const r = this.final.r, Ls = this.winLayers || { blank: this.winTex, full: this.winTex };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tier = TIER[this.plan.cardColor] || TIER.tiger;
    // the room darkens while everyone waits for the name, and brightens back once it is there
    if (r && !bare) {
      const dim = 0.5 * L.clamp((age - 0.8) / 1.5, 0, 1) * L.clamp(1 - (age - r.name) / 0.6, 0, 1);
      if (dim > 0.01) {
        ctx.save();
        const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.45, cx, cy, 1150);
        v.addColorStop(0, 'rgba(0,0,0,0)');
        v.addColorStop(1, `rgba(0,0,0,${dim})`);
        ctx.fillStyle = v;
        ctx.fillRect(0, 0, L.view.W, L.view.H);
        ctx.restore();
      }
    }
    // a live reveal uncovers the name itself (the tiger's fire burns it on from left to right)
    const front = reduce && r?.tier === 'rooster' ? Number(age >= r.name) : r?.live ? r.live.front(age) : null;
    const nameA = !r ? 1 : front !== null ? (front >= 1 ? 1 : 0) : L.clamp((age - r.name) / 0.18, 0, 1);
    ctx.save();
    ctx.translate(cx, cy);
    if (this.plan.cardColor !== 'tiger') ctx.rotate((1 - e) * -0.25);
    ctx.scale(sc, sc);
    const liveAge = r?.live && !reduce ? age : undefined;
    // The rooster's sun rises behind the upper cloud border.
    if (liveAge !== undefined) {
      ctx.save(); ctx.translate(-w / 2, -h / 2);
      drawWinnerCardBackground(ctx, this.plan.cardColor, t, w, h, liveAge);
      ctx.restore();
    }
    ctx.shadowColor = `rgba(${tier.rgb},0.9)`;
    ctx.shadowBlur = (60 + 50 * Math.min(1, g.pulse)) * this.scale * this.dpr;
    ctx.globalAlpha = Math.min(1, e * 2.5);
    ctx.drawImage((nameA >= 1 ? Ls.full : Ls.blank).canvas, -w / 2, -h / 2, w, h);
    ctx.shadowBlur = 0;
    // the burned part shows the name, with a soft edge just behind the flame
    if (front !== null && front < 1) drawNameSweep(ctx, Ls.full, front, -w / 2, -h / 2, w, h);
    // the name fades in over the card: both renders match everywhere else
    if (nameA > 0 && nameA < 1) {
      ctx.globalAlpha = nameA;
      ctx.drawImage(Ls.full.canvas, -w / 2, -h / 2, w, h);
    }
    ctx.globalAlpha = this.plan.cardColor === 'tiger' ? Math.min(1, e * 2.5) : 1;
    ctx.save();
    ctx.translate(-w / 2, -h / 2);
    if (!reduce) drawWinnerCardEffect(ctx, this.plan.cardColor, t, w, h, liveAge, Ls.full);
    drawWinnerCardForeground(ctx, this.plan.cardColor, reduce ? 0 : t, w, h, liveAge, reduce && nameA < 1 ? Ls.blank : Ls.full);
    ctx.restore();
    // the instant the name lands the card flares, then cools back
    if (r && r.tier !== 'water' && r.tier !== 'rooster' && nameA > 0 && age < r.name + 0.9) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, 1 - (age - r.name) / 0.9) * 0.6;
      ctx.drawImage(Ls.full.canvas, -w / 2, -h / 2, w, h);
    }
    ctx.restore();
    if (!bare && e >= 1 && Math.random() < 0.6) {
      const a = rand(TAU);
      this.fx.add({ x: cx + Math.cos(a) * w * 0.52, y: cy + Math.sin(a) * h * 0.56, vx: 0, vy: -rand(20, 60), life: rand(0.8, 1.6), s: rand(1, 2.2), c: 'gold', tw: 8 });
    }
  }
}
