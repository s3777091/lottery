// Crimson tiger edition: a gold-cloisonné tiger on the ember frame, over the reference fan's gilt lacquer,
// with a crimson fire that runs along the frame's edge. Lettering stays in the quiet centre.
// The canvas carries a small margin (OX, OY) for the edge glow; artwork uses the inner 1360×740 space.
const OX = 30, OY = 30;
export const TIGER_W = 1360 + OX * 2, TIGER_H = 740 + OY * 2;
const TAU = Math.PI * 2, CX = 745, CY = 335;
const FRAME = [8, 28, 1344, 672];
// Text box the fire must never reach.
const QUIET = { l: 510, r: 990, t: 195, b: 480 };
let frame, art, emitters = [], hull = null, outline = [], glow, wisps, pending;
export function loadTigerCardAssets() {
  if (!pending) pending = new Promise(resolve => {
    const image = new Image();
    image.onload = () => { frame = image; try { emitters = findEmitters(image); hull = findHull(image); outline = findOutline(image); art = armour(image); splitHead(); } catch { emitters = []; } resolve(); };
    image.onerror = () => { pending = undefined; resolve(); };
    image.src = '/brand/tiger-cloisonne-head-v9.webp';
  });
  return pending;
}
// Samples the ornament's outer silhouette so flames rise from the frame itself, never from the open centre.
function findEmitters(image) {
  const gw = 224, gh = 112, c = document.createElement('canvas'); c.width = gw; c.height = gh;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0, gw, gh);
  const a = x.getImageData(0, 0, gw, gh).data, solid = (i, j) => i >= 0 && j >= 0 && i < gw && j < gh && a[(j * gw + i) * 4 + 3] > 60;
  const out = [];
  for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) {
    if (!solid(i, j) || (solid(i - 1, j) && solid(i + 1, j) && solid(i, j - 1) && solid(i, j + 1))) continue;
    const px = FRAME[0] + (i + .5) / gw * FRAME[2], py = FRAME[1] + (j + .5) / gh * FRAME[3];
    let dx = px - 690, dy = (py - 370) * 1.7; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    // Keep only edges that face away from the centre.
    if (solid(Math.round(i + dx * 3), Math.round(j + dy * 3))) continue;
    if (px > QUIET.l - 30 && px < QUIET.r + 30 && py > QUIET.t && py < QUIET.b) continue;
    out.push({ x: px, y: py, dx, dy });
  }
  const pick = [];
  for (let k = 0; k < out.length; k += Math.max(1, Math.floor(out.length / 90))) pick.push(out[k]);
  return pick;
}
// Casts rays from the centre until they meet the ornament, so the lacquer fills exactly the frame's opening
// and tucks a little under its rails. Gaps in the ornament fall back to a soft oval.
function findHull(image) {
  const w = 680, h = 340, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0, w, h);
  const a = x.getImageData(0, 0, w, h).data, sx = w / FRAME[2], sy = h / FRAME[3], pts = [];
  for (let k = 0; k < 120; k++) {
    const ang = k / 120 * TAU, dx = Math.cos(ang), dy = Math.sin(ang), cap = 1 / Math.hypot(dx / 400, dy / 190);
    let r = 40;
    for (; r < cap; r += 2) {
      const i = Math.round((CX + dx * r - FRAME[0]) * sx), j = Math.round((CY + dy * r - FRAME[1]) * sy);
      if (i < 0 || j < 0 || i >= w || j >= h || a[(j * w + i) * 4 + 3] > 120) break;
    }
    r = Math.min(r, cap) + 10; pts.push([CX + dx * r, CY + dy * r]);
  }
  return pts;
}
// Outer silhouette of the whole ornament, found by casting rays inward from beyond the frame, then smoothed
// so the aura flows around it instead of tracing every crystal tip.
function findOutline(image) {
  const w = 444, h = 222, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0, w, h);
  const a = x.getImageData(0, 0, w, h).data, sx = w / FRAME[2], sy = h / FRAME[3], n = 160, ox = 680, oy = 370, radii = [];
  for (let k = 0; k < n; k++) {
    const ang = k / n * TAU, dx = Math.cos(ang), dy = Math.sin(ang);
    let r = 760;
    for (; r > 60; r -= 3) {
      const i = Math.round((ox + dx * r - FRAME[0]) * sx), j = Math.round((oy + dy * r - FRAME[1]) * sy);
      if (i >= 0 && j >= 0 && i < w && j < h && a[(j * w + i) * 4 + 3] > 60) break;
    }
    radii.push(r);
  }
  const pts = radii.map((_, k) => {
    let sum = 0; for (let d = -4; d <= 4; d++) sum += radii[(k + d + n) % n];
    const r = sum / 9, ang = k / n * TAU; return { x: ox + Math.cos(ang) * r, y: oy + Math.sin(ang) * r };
  });
  return pts.map((p, k) => {
    const a0 = pts[(k + n - 1) % n], a1 = pts[(k + 1) % n];
    let nx = a1.y - a0.y, ny = -(a1.x - a0.x); const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
    if (nx * (p.x - ox) + ny * (p.y - oy) < 0) { nx = -nx; ny = -ny; }
    return { x: p.x, y: p.y, nx, ny };
  });
}
function panel(x) {
  x.beginPath();
  if (hull) hull.forEach(([u, v], i) => i ? x.lineTo(u, v) : x.moveTo(u, v));
  else x.ellipse(CX, CY, 420, 200, 0, 0, TAU);
  x.closePath();
}
function linear(x, colors, ax, ay, bx, by) {
  const g = x.createLinearGradient(ax, ay, bx, by);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  return g;
}
function spiral(x, cx, cy, r, turns, dir, start) {
  for (let k = 0; k <= 36; k++) {
    const f = k / 36, a = start + dir * f * turns * TAU, rr = r * (1 - f * .8);
    k ? x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : x.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
}
// Auspicious cloud: maroon body on the ground, gold double rule on the gilt layer.
function cloud(fx, gx, cx, cy, s, flip) {
  for (const x of [fx, gx]) { x.save(); x.translate(cx, cy); x.scale(s * flip, s); x.lineCap = 'round'; x.lineJoin = 'round'; }
  const body = x => {
    x.beginPath(); x.moveTo(-70, 18); x.bezierCurveTo(-94, 14, -92, -24, -62, -22); x.bezierCurveTo(-58, -52, -14, -58, -6, -30);
    x.bezierCurveTo(6, -60, 54, -54, 50, -20); x.bezierCurveTo(80, -22, 86, 16, 58, 18); x.closePath();
  };
  const curls = x => {
    x.beginPath(); spiral(x, -60, -2, 17, 1.1, 1, Math.PI * .9); spiral(x, -10, -16, 20, 1.15, -1, Math.PI * .1); spiral(x, 44, -2, 15, 1.05, 1, Math.PI * 1.1);
    x.moveTo(58, 18); x.bezierCurveTo(100, 24, 132, 4, 176, 14); x.moveTo(40, 28); x.bezierCurveTo(80, 36, 118, 26, 150, 32);
  };
  body(fx); fx.fillStyle = '#240706'; fx.fill();
  gx.strokeStyle = '#f3cf7e'; gx.lineWidth = 7; body(gx); gx.stroke(); curls(gx); gx.stroke();
  gx.globalCompositeOperation = 'destination-out'; gx.lineWidth = 2; body(gx); gx.stroke(); curls(gx); gx.stroke();
  for (const x of [fx, gx]) x.restore();
}
// A bundle of parallel gold streams that ends in a tight curl, like the flowing lines across the fan leaf.
function streams(gx, y0, amp, phase, count, curlLeft) {
  for (let n = 0; n < count; n++) {
    const yy = y0 + n * 9; gx.beginPath();
    for (let px = 300; px <= 1160; px += 8) { const py = yy + Math.sin(px * .006 + phase) * amp + Math.sin(px * .017 + phase * 2) * amp * .25; px === 300 ? gx.moveTo(px, py) : gx.lineTo(px, py); }
    gx.strokeStyle = '#f0c873'; gx.lineWidth = n % 2 ? 1.6 : 2.6; gx.stroke();
  }
  const ex = curlLeft ? 360 : 1100, ey = y0 + Math.sin(ex * .006 + phase) * amp + count * 4;
  gx.beginPath(); spiral(gx, ex, ey, count * 7 + 8, 1.3, curlLeft ? -1 : 1, curlLeft ? 0 : Math.PI); gx.lineWidth = 2.6; gx.stroke();
}
let glitter;
function glitterPattern() {
  if (glitter) return glitter;
  glitter = document.createElement('canvas'); glitter.width = glitter.height = 96;
  const g = glitter.getContext('2d'), img = g.createImageData(96, 96), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = Math.random(), lit = r > .82 ? 1 : r > .45 ? .62 : .3;
    d[i] = 255 * Math.min(1, lit + .05); d[i + 1] = 214 * lit + 20; d[i + 2] = 120 * lit; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return glitter;
}
// Fan-leaf lacquer: oxblood-brown ground with diagonal folds, flowing gilt streams and dense clouds, all
// gilt dusted with glitter. A dark veil keeps the lettering readable.
function lacquer(x) {
  const ground = x.createLinearGradient(300, 160, 1140, 560);
  ground.addColorStop(0, '#4c1613'); ground.addColorStop(.45, '#36100d'); ground.addColorStop(.7, '#45140f'); ground.addColorStop(1, '#270908');
  x.fillStyle = ground; x.fillRect(0, 0, 1360, 740);
  for (let i = -12; i < 30; i++) {
    const px = i * 64; x.beginPath(); x.moveTo(px, 0); x.lineTo(px + 32, 0); x.lineTo(px + 32 - 380, 740); x.lineTo(px - 380, 740); x.closePath();
    x.fillStyle = i % 2 ? '#ffd0b00a' : '#0000001e'; x.fill();
  }
  const layer = document.createElement('canvas'); layer.width = 2720; layer.height = 1480;
  const gx = layer.getContext('2d'); gx.scale(2, 2);
  streams(gx, 196, 12, .4, 4, false); streams(gx, 300, 20, 2.1, 3, true); streams(gx, 420, 16, 4.2, 3, false); streams(gx, 520, 12, 1.3, 4, true);
  for (const [cx, cy, sc, fl] of [[440, 240, .72, -1], [640, 196, .5, 1], [905, 200, .55, 1], [1075, 270, .74, 1], [415, 470, .66, -1], [620, 528, .5, 1], [880, 522, .55, -1], [1080, 470, .72, 1]]) cloud(x, gx, cx, cy, sc, fl);
  gx.globalCompositeOperation = 'source-atop'; gx.setTransform(1, 0, 0, 1, 0, 0);
  gx.fillStyle = gx.createPattern(glitterPattern(), 'repeat'); gx.fillRect(0, 0, layer.width, layer.height);
  x.save(); x.shadowColor = '#00000099'; x.shadowBlur = 3; x.shadowOffsetY = 1; x.drawImage(layer, 0, 0, 1360, 740); x.restore();
  const veil = x.createRadialGradient(CX, 345, 40, CX, 345, 290); veil.addColorStop(0, '#1a0404e6'); veil.addColorStop(.6, '#1a0404a0'); veil.addColorStop(1, '#1a040400');
  x.save(); x.translate(CX, 345); x.scale(1, .62); x.translate(-CX, -345); x.fillStyle = veil; x.fillRect(0, 0, 1360, 740); x.restore();
}
/** @returns {{canvas: HTMLCanvasElement, w: number, h: number, heat?: HTMLCanvasElement}} */
export function tigerWinnerCard(o, scale = 1) {
  const canvas = document.createElement('canvas'); canvas.width = Math.round(TIGER_W * scale); canvas.height = Math.round(TIGER_H * scale);
  const x = canvas.getContext('2d'); x.scale(scale, scale); x.translate(OX, OY);
  panel(x);
  x.save(); x.clip(); lacquer(x);
  x.restore();
  // live: the show animates the head itself (tigerEffect with an age), so the card carries the frame without it
  drawFrame(x, o.live && body);
  function text(value, y, size, color, max = 440, weight = 700) {
    if (!value) return; x.textAlign = 'center'; x.textBaseline = 'middle';
    do { x.font = `${weight} ${size}px "Be Vietnam Pro", sans-serif`; if (x.measureText(String(value)).width <= max) break; size--; } while (size > 1);
    x.fillStyle = color; x.fillText(String(value), CX, y);
  }
  x.shadowColor = '#000000d8'; x.shadowBlur = 10;
  text(o.name, 309, 63, '#fff1ce', 440, 800); text(o.vietnameseName, 358, 30, '#edc77b');
  const words = String(o.description || '').trim().split(/\s+/).filter(Boolean); let lines = [], size = 22;
  do {
    lines = []; let line = ''; x.font = `600 ${size}px "Be Vietnam Pro", sans-serif`;
    for (const word of words) { const next = line ? line + ' ' + word : word; if (line && x.measureText(next).width > 420) { lines.push(line); line = word; } else line = next; }
    if (line) lines.push(line);
    if (lines.length <= 2 && lines.every(v => x.measureText(v).width <= 420)) break; size--;
  } while (size > 1);
  lines.forEach((v, i) => text(v, 401 + (i - (lines.length - 1) / 2) * 25, size, '#fff1ce', 420, 600));
  text(o.info, 446, 24, '#edc77b', 420, 600);
  x.shadowBlur = 0;
  // the show's reveal brands the name on in fire: the same lettering, white-hot with an ember glow, laid over it
  let heat;
  if (o.live && (o.name || o.vietnameseName)) {
    heat = document.createElement('canvas'); heat.width = canvas.width; heat.height = canvas.height;
    const hx = heat.getContext('2d'); hx.scale(scale, scale); hx.translate(OX, OY);
    const fit = (value, y, size, max, weight) => {
      if (!value) return; hx.textAlign = 'center'; hx.textBaseline = 'middle';
      do { hx.font = `${weight} ${size}px "Be Vietnam Pro", sans-serif`; if (hx.measureText(String(value)).width <= max) break; size--; } while (size > 1);
      hx.shadowColor = '#ff6a10'; hx.shadowBlur = size * .55; hx.fillStyle = '#ffb347'; hx.fillText(String(value), CX, y);
      hx.shadowColor = '#ffd27a'; hx.shadowBlur = size * .18; hx.fillStyle = '#fffbe8'; hx.fillText(String(value), CX, y);
    };
    fit(o.name, 309, 63, 440, 800); fit(o.vietnameseName, 358, 30, 440, 700);
  }
  return { canvas, w: TIGER_W, h: TIGER_H, heat };
}
// Hooked thorns cased in gold with a blood-dark underside; some carry a ruby at the root, like the fan's crown.
function thorn(x, px, py, dx, dy, len, w, bend, gem) {
  x.save(); x.translate(px, py); x.rotate(Math.atan2(dy, dx));
  x.beginPath(); x.moveTo(0, -w); x.quadraticCurveTo(len * .55, -w * .7 + bend * .5, len, bend); x.quadraticCurveTo(len * .5, w * .55 + bend * .4, 0, w); x.closePath();
  x.shadowColor = '#000000c0'; x.shadowBlur = 8;
  x.fillStyle = linear(x, ['#fff0b8', '#d49a3a', '#7a0010', '#2a0004'], 0, -w, 0, w); x.fill(); x.shadowBlur = 0;
  x.strokeStyle = '#ffd47a'; x.lineWidth = 1.4; x.stroke();
  x.beginPath(); x.moveTo(4, -w * .35); x.quadraticCurveTo(len * .5, -w * .3 + bend * .45, len * .92, bend * .95); x.strokeStyle = '#fff6d0aa'; x.lineWidth = 1; x.stroke();
  if (gem) {
    const gx = len * .2, r = w * .55;
    x.beginPath(); x.arc(gx, 0, r + 2.5, 0, TAU); x.fillStyle = '#c99436'; x.fill();
    const g = x.createRadialGradient(gx - r * .3, -r * .3, .5, gx, 0, r); g.addColorStop(0, '#ffe2c0'); g.addColorStop(.35, '#ff2a14'); g.addColorStop(1, '#5a0006');
    x.beginPath(); x.arc(gx, 0, r, 0, TAU); x.fillStyle = g; x.fill();
  }
  x.restore();
}
// The frame artwork plus its crown of thorns, composed once at 2x so both card and fire pass reuse it.
function armour(image) {
  const c = document.createElement('canvas'); c.width = 1360 * 2; c.height = 740 * 2;
  const x = c.getContext('2d'); x.scale(2, 2);
  const spots = [];
  for (const e of emitters) {
    const head = e.x < 560 && e.y < 330 && e.dy < .3, rail = e.x >= 560 && e.x < 1100 && e.y < 230 && e.dy < -.4;
    if (!head && !rail) continue;
    if (spots.some(p => Math.hypot(p.x - e.x, p.y - e.y) < (head ? 34 : 70))) continue;
    spots.push(e);
  }
  spots.forEach((e, i) => {
    let dx = e.dx, dy = e.dy - .5; const d = Math.hypot(dx, dy); dx /= d; dy /= d;
    const room = Math.max(24, (e.y - 6) / Math.max(.2, -dy));
    const len = Math.min(room, (e.x < 560 ? 46 : 34) + (i * 29) % 36), w = e.x < 560 ? 9 + i % 3 * 2 : 7;
    thorn(x, e.x - dx * 12, e.y - dy * 12, dx, dy, len + 12, w, (i % 2 ? 1 : -1) * len * .16, i % 3 === 0);
  });
  x.drawImage(image, FRAME[0], FRAME[1], FRAME[2], FRAME[3]);
  return c;
}
function drawFrame(ctx, headless) {
  if (headless) ctx.drawImage(headless, 0, 0, 1360, 740);
  else if (art) ctx.drawImage(art, 0, 0, 1360, 740);
  else if (frame) ctx.drawImage(frame, FRAME[0], FRAME[1], FRAME[2], FRAME[3]);
}
const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
let perimeter = 0;
// Point on the smoothed silhouette at u ∈ [0, 1), with its outward normal.
function at(u) {
  const n = outline.length, f = (((u % 1) + 1) % 1) * n, k = Math.floor(f) % n, q = f - Math.floor(f), a = outline[k], b = outline[(k + 1) % n];
  return { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, nx: a.nx + (b.nx - a.nx) * q, ny: a.ny + (b.ny - a.ny) * q };
}
// One flame streak: it runs along the silhouette like a current in the rim, hugging the edge rather than flaring out.
function wisp(j, time) {
  if (!perimeter) outline.forEach((p, i) => { const q = outline[(i + 1) % outline.length]; perimeter += Math.hypot(q.x - p.x, q.y - p.y); });
  const h1 = hash(j), h2 = hash(j + 50), life = (time * (.32 + h1 * .2) + h2) % 1, fade = Math.sin(Math.PI * life);
  const u0 = j / 46 + time * (.008 + h1 * .008) * (j % 3 ? 1 : -1), len = (60 + h2 * 90) * Math.pow(fade, .5), w0 = 4 + h1 * 6, pts = [];
  for (let t = 0; t <= 1.0001; t += 1 / 16) {
    const p = at(u0 + t * len / perimeter), off = 2 + Math.sin(t * 5 + time * 3 + j) * 4 * t;
    pts.push({ x: p.x + p.nx * off, y: p.y + p.ny * off, nx: p.nx, ny: p.ny, w: w0 * Math.pow(Math.sin(Math.PI * t), .7) });
  }
  return { pts, fade };
}
function ribbon(g, pts) {
  g.beginPath();
  pts.forEach((p, i) => i ? g.lineTo(p.x + p.nx * p.w, p.y + p.ny * p.w) : g.moveTo(p.x + p.nx * p.w, p.y + p.ny * p.w));
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; g.lineTo(p.x - p.nx * p.w, p.y - p.ny * p.w); }
  g.closePath();
}
// Crimson rim glow hugging the frame, painted at third resolution with a light blur.
function aura(g, time) {
  if (!outline.length) return;
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
  g.beginPath(); outline.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath();
  g.filter = 'blur(3px)'; g.strokeStyle = `rgba(200,0,14,${.5 + .1 * Math.sin(time * 1.4)})`; g.lineWidth = 18; g.stroke();
  g.filter = 'blur(1px)'; g.strokeStyle = 'rgba(255,40,22,.4)'; g.lineWidth = 5; g.stroke();
  // The wisps add up, so they are summed unblurred on a scratch layer and blurred once together.
  if (!wisps || wisps.width !== g.canvas.width || wisps.height !== g.canvas.height) { wisps = document.createElement('canvas'); wisps.width = g.canvas.width; wisps.height = g.canvas.height; }
  const w = wisps.getContext('2d');
  w.setTransform(1, 0, 0, 1, 0, 0); w.clearRect(0, 0, wisps.width, wisps.height); w.setTransform(g.getTransform()); w.globalCompositeOperation = 'lighter';
  for (let j = 0; j < 46; j++) {
    const { pts, fade } = wisp(j, time); if (fade < .02) continue;
    ribbon(w, pts); w.fillStyle = `rgba(255,30,18,${.85 * fade})`; w.fill();
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'blur(1.5px)'; g.drawImage(wisps, 0, 0);
  g.restore();
}
// Crisp silk threads inside the brightest wisps give the fire its streaked, satin look from the clip.
function threads(ctx, time) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (let j = 0; j < 46; j += 2) {
    const { pts, fade } = wisp(j, time); if (fade < .05) continue;
    for (const [width, color] of [[2.4, `rgba(255,70,40,${.45 * fade})`], [1, `rgba(255,210,180,${.4 * fade})`]]) {
      ctx.beginPath(); pts.slice(2, -2).forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
    }
  }
  ctx.restore();
}
// The aura sits behind the ornament: paint it, then repaint the frame on top.
// age (seconds since the card arrived in the show) animates the head and its roar; without it the frame is still.
// card: the full card (with its name) of a live reveal, whose white-hot name layer cools as the fire clears.
export function tigerEffect(ctx, time, width, height, age, card) {
  if (!glow) { glow = document.createElement('canvas'); glow.width = Math.round(TIGER_W / 3); glow.height = Math.round(TIGER_H / 3); }
  const g3 = glow.getContext('2d'); g3.setTransform(1, 0, 0, 1, 0, 0); g3.clearRect(0, 0, glow.width, glow.height); g3.scale(1 / 3, 1 / 3); g3.translate(OX, OY);
  aura(g3, time);
  ctx.save(); ctx.scale(width / TIGER_W, height / TIGER_H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(glow, 0, 0, TIGER_W, TIGER_H);
  ctx.restore();
  ctx.translate(OX, OY); threads(ctx, time);
  if (age === undefined || !head) drawFrame(ctx);
  else { drawFrame(ctx, body); branded(ctx, age, card?.heat); liveHead(ctx, age, time); }
  ctx.restore();
}
// Reduced motion: the head at rest, so the card is never missing it.
export function tigerStill(ctx, width, height) {
  if (!head) return;
  ctx.save(); ctx.scale(width / TIGER_W, height / TIGER_H); ctx.translate(OX, OY);
  ctx.drawImage(head, 0, 0, HEAD_BOX.w, HEAD_BOX.h); ctx.restore();
}

/* ---------- the reveal: the tiger stalks, fakes a roar, waits, then roars; its fire smothers the card and burns off to
   leave the name branded on it, white-hot, cooling to gold ---------- */
// Seconds after the card arrives. turn: the head starts to stalk; fake: it rears for a first roar that only coughs
// smoke (at `cough`); hold: a held, silent moment; windup: it rears for real; roar: the fire; name: the fire has
// burned off the name; calm: the head is at rest again.
export const TIGER_REVEAL = { turn: 1.3, fake: 3.0, cough: 3.4, hold: 3.85, windup: 4.3, roar: 4.85, name: 6.45, calm: 7.1 };
const R = TIGER_REVEAL;
// Head cut-out (inner coordinates), where it bends (still at NECK, fully at NOSE), its jaw line, mouth and eye.
const HEAD = [[-60, -60], [488, -60], [474, 104], [502, 200], [494, 286], [450, 354], [398, 398], [322, 376], [238, 290], [128, 220], [-60, 200]];
const HEAD_BOX = { w: 560, h: 440 };
const NECK = 150, NOSE = 470, JAW_Y = 292, STRIP = 8;
const MOUTH = { x: 458, y: 298 }, EYE = { x: 371, y: 168 };
// The jet leaves the mouth aimed at the name. FIRE_D is how far it carries; it gets most of the way at once.
const JET = .1, FIRE_D = 700, FIRE_K = 3.2, BLAZE = 1.15;
let head, body, hot, cool, smoke;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = k => { k = clamp01(k); return k * k * (3 - 2 * k); };
const easeOut = k => 1 - (1 - k) ** 3, easeInOut = k => k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
// Cuts the head (with its thorns) out of the composed frame along a feathered outline; `body` is the rest.
function splitHead() {
  const mask = document.createElement('canvas'); mask.width = art.width; mask.height = art.height;
  const m = mask.getContext('2d'); m.scale(2, 2); m.filter = 'blur(9px)';
  m.beginPath(); HEAD.forEach(([u, v], i) => i ? m.lineTo(u, v) : m.moveTo(u, v)); m.closePath(); m.fillStyle = '#000'; m.fill();
  body = document.createElement('canvas'); body.width = art.width; body.height = art.height;
  const b = body.getContext('2d'); b.drawImage(art, 0, 0); b.globalCompositeOperation = 'destination-out'; b.drawImage(mask, 0, 0);
  head = document.createElement('canvas'); head.width = HEAD_BOX.w * 2; head.height = HEAD_BOX.h * 2;
  const h = head.getContext('2d'); h.drawImage(art, 0, 0); h.globalCompositeOperation = 'destination-in'; h.drawImage(mask, 0, 0);
}
function sprite(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  stops.forEach(([o, col]) => g.addColorStop(o, col)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c;
}
function sprites() {
  if (hot) return;
  hot = sprite([[0, 'rgba(255,255,240,1)'], [.25, 'rgba(255,225,130,.9)'], [.6, 'rgba(255,120,25,.35)'], [1, 'rgba(255,60,0,0)']]);
  cool = sprite([[0, 'rgba(255,110,30,1)'], [.35, 'rgba(215,40,12,.92)'], [.7, 'rgba(120,10,4,.5)'], [1, 'rgba(60,0,0,0)']]);
  smoke = sprite([[0, 'rgba(150,132,122,.7)'], [.5, 'rgba(105,90,84,.38)'], [1, 'rgba(70,60,56,0)']]);
}
// How hard the tiger is roaring: 0 before the roar, 1 while the fire pours out, then dying away.
export function tigerRoarStrength(age) { return clamp01((age - R.roar) / .1) * clamp01((R.roar + BLAZE + .5 - age) / .6); }
// The head's pose, as a bend rather than a turn of the whole cut-out: the neck stays put and the snout moves most.
// lift: the snout's rise (negative) or dip in px; push: forward/back; sq: foreshortening; jaw: how far the jaw drops.
// Keyed poses, eased from one to the next: [age, lift, push, sq, jaw, ease out instead of in-out].
const KEYS = [
  [R.fake, 0, 0, 0, 0],
  [R.cough, -16, -8, .03, 4],            // rears for the first roar
  [R.cough + .15, 4, 6, 0, 12, true],    // …which only coughs smoke
  [R.hold, 5, 4, 0, 1],                  // jaw shut, head low
  [R.windup, 6, 0, 0, 0],                // the held moment, tense
  [R.roar, -28, -16, .04, 6],            // rears back for real
  [R.roar + .2, 8, 16, 0, 22, true],     // thrusts into the roar, jaw wide
  [R.roar + BLAZE, 8, 16, 0, 22],
  [R.calm, 0, 0, 0, 0],
];
function pose(age, time) {
  let lift = Math.sin(time * 1.1) * 2.5, push = 0, sq = 0, jaw = 0;
  if (age >= R.turn && age < R.fake) {
    // one slow stalk: the head lowers toward the card and draws back, then rises again
    const p = (age - R.turn) / (R.fake - R.turn), env = Math.sin(Math.PI * p);
    lift += 14 * Math.sin(TAU * p) * env + 6 * env * env; push -= 10 * env * env; sq += .05 * env * env; jaw += 3 * env * env;
  }
  if (age >= KEYS[0][0] && age < KEYS[KEYS.length - 1][0]) {
    let i = 0; while (age >= KEYS[i + 1][0]) i++;
    const a = KEYS[i], b = KEYS[i + 1], k = (b[5] ? easeOut : easeInOut)((age - a[0]) / (b[0] - a[0]));
    lift += a[1] + (b[1] - a[1]) * k; push += a[2] + (b[2] - a[2]) * k; sq += a[3] + (b[3] - a[3]) * k; jaw += a[4] + (b[4] - a[4]) * k;
  }
  // a fine tremble through the held moment, a hard shake through the roar
  if (age >= R.hold && age < R.roar) lift += Math.sin(age * 31) * .8 * smooth((age - R.hold) / .4);
  lift += Math.sin(age * 70) * 2.5 * tigerRoarStrength(age);
  return { lift, push, sq, jaw };
}
const bendW = x => smooth((x - NECK) / (NOSE - NECK)), jawW = x => smooth((x - 320) / (450 - 320));
const shiftX = (p, x) => (p.push - p.sq * (x - NECK)) * bendW(x);
// A point of the head (inner coordinates at rest) where the posed head puts it.
function posed(p, q) {
  return { x: q.x + shiftX(p, q.x), y: q.y + p.lift * bendW(q.x) + (q.y > JAW_Y ? p.jaw * jawW(q.x) : 0) };
}
// Draws the head in thin vertical strips, each moved by the bend; below the jaw line the jaw drops further.
function drawHead(ctx, p) {
  const H = HEAD_BOX.h;
  for (let x = 0; x < HEAD_BOX.w; x += STRIP) {
    const x0 = x + shiftX(p, x), x1 = x + STRIP + shiftX(p, x + STRIP), w = x1 - x0 + .35, c = x + STRIP / 2, dy = p.lift * bendW(c);
    const drop = p.jaw * jawW(c);
    if (drop < .2) { ctx.drawImage(head, x * 2, 0, STRIP * 2, H * 2, x0, dy, w, H); continue; }
    ctx.drawImage(head, x * 2, 0, STRIP * 2, JAW_Y * 2, x0, dy, w, JAW_Y);
    ctx.drawImage(head, x * 2, JAW_Y * 2, STRIP * 2, (H - JAW_Y) * 2, x0, dy + JAW_Y + drop, w, H - JAW_Y);
  }
}
// How far (inner x) the fire has reached: it bursts most of the way across at once, then creeps on.
function frontX(age) {
  const a = age - R.roar - .03;
  return a <= 0 ? -1 : MOUTH.x + FIRE_D * (1 - Math.exp(-FIRE_K * a));
}
// How much of the card (0..1 of its width, from the left) the fire has covered: the name is under it up to there.
export function tigerFront(age) {
  if (age >= R.name) return 1;
  const x = frontX(age); return x < 0 ? 0 : Math.min(1, (x + 90 + OX) / TIGER_W);
}
function mouthAt(p) { const m = posed(p, MOUTH); return { x: m.x, y: m.y + p.jaw * jawW(MOUTH.x) * .5, ang: JET + p.lift * .004 }; }
// The mouth on the card (0..1 of its size), where the show's sparks spray from.
export function tigerMouth(age, time) {
  const m = mouthAt(pose(age, time)); return { x: (m.x + OX) / TIGER_W, y: (m.y + OY) / TIGER_H, ang: m.ang };
}
// The camera on the card: it creeps in toward the head while the tiger stalks and waits, is punched back by the
// roar, and drifts out again. z: zoom; fx, fy: the point (0..1 of the card) it zooms on; shake: 0..1.
export function tigerCamera(age) {
  const fx = (300 + OX) / TIGER_W, fy = (230 + OY) / TIGER_H, push = .13 * easeInOut(clamp01((age - R.turn) / (R.roar - R.turn)));
  let z = 1 + push;
  if (age >= R.roar) {
    const hit = clamp01((age - R.roar) / .12), out = easeInOut(clamp01((age - R.roar - .12) / 1.1));
    z = 1 + .13 * (1 - hit) - .04 * hit * (1 - out);
  }
  const cough = Math.max(0, 1 - Math.abs(age - R.cough - .1) / .2);
  return { z, fx, fy, shake: Math.max(tigerRoarStrength(age), .35 * cough) };
}
// The name branded on by the fire: white-hot as the fire leaves it, cooling to the card's gold, smoking as it cools.
function branded(ctx, age, heat) {
  const k = age < R.name - .7 ? 1 : 1 - clamp01((age - R.name + .7) / 1.9);
  if (!heat || k <= 0 || age < R.roar) return;
  sprites();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = k ** 1.4 * (.9 + .1 * Math.sin(age * 23));
  ctx.drawImage(heat, -OX, -OY, TIGER_W, TIGER_H);
  ctx.globalCompositeOperation = 'source-over';
  // thin smoke curling up off the hot letters
  for (let i = 0; i < 26; i++) {
    const t0 = R.name - .6 + hash(i * 5.3) * 1.2, a = age - t0, life = 1.4 + hash(i * 2.1) * .8;
    if (a < 0 || a > life) continue;
    const q = a / life, x = 540 + hash(i * 9.7) * 420 + Math.sin(a * 2 + i) * 14 * q, y = 330 - a * 70 - q * q * 30, r = 16 + q * 46;
    ctx.globalAlpha = .5 * Math.sin(Math.PI * q) * Math.min(1, k * 1.6);
    ctx.drawImage(smoke, x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}
function liveHead(ctx, age, time) {
  const p = pose(age, time), st = tigerRoarStrength(age);
  // the open mouth glows from within, behind the head
  const charge = clamp01((age - R.windup) / (R.roar - R.windup)) * (age < R.roar + BLAZE + 1 ? 1 : 0);
  const coughGlow = .5 * Math.max(0, 1 - Math.abs(age - R.cough - .05) / .25);
  const m = mouthAt(p), inner = Math.max(charge * .8, st, coughGlow);
  if (inner > .01) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const r = 30 + 30 * st, g = ctx.createRadialGradient(m.x - 20, m.y, 0, m.x - 20, m.y, r);
    g.addColorStop(0, `rgba(255,240,190,${inner})`); g.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = g; ctx.fillRect(m.x - 20 - r, m.y - r, r * 2, r * 2);
    ctx.restore();
  }
  drawHead(ctx, p);
  // the eye kindles while it stalks, flares once in the held moment, and blazes in the roar
  const flare = Math.max(0, 1 - Math.abs(age - (R.hold + .3)) / .25);
  const eye = age < R.turn ? 0 : Math.min(1.4, smooth((age - R.turn) / .8) * (.6 + .4 * st) + flare * .9) * clamp01((R.calm + 1.5 - age) / 1.5);
  if (eye > .01) {
    const e = posed(p, EYE), r = 34 + 40 * flare;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
    g.addColorStop(0, `rgba(255,250,220,${Math.min(1, eye)})`); g.addColorStop(.25, `rgba(255,120,40,${Math.min(1, .8 * eye)})`); g.addColorStop(1, 'rgba(255,30,0,0)');
    ctx.fillStyle = g; ctx.fillRect(e.x - r, e.y - r, r * 2, r * 2);
    if (flare > .05) {
      // a glint streaking across the eye
      ctx.globalAlpha = flare; ctx.fillStyle = 'rgba(255,240,200,.9)';
      ctx.beginPath(); ctx.ellipse(e.x, e.y, 70 * flare, 2.2, -.15, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  fire(ctx, age, time, p, st);
}
// The first roar fizzles: a puff of smoke and a few embers, then nothing.
function cough(ctx, age, time) {
  if (age < R.cough || age > R.cough + 1.8) return;
  ctx.save();
  for (let i = 0; i < 30; i++) {
    const te = R.cough + .03 + i * .01, a = age - te, life = 1.2 + hash(i * 4.4) * .7;
    if (a < 0 || a > life) continue;
    const q = a / life, o = mouthAt(pose(te, te)), dir = o.ang - .25 + (hash(i * 8.1) - .5) * .7, d = 190 * (1 - Math.exp(-4 * a)) * (.6 + hash(i) * .6);
    const x = o.x + Math.cos(dir) * d, y = o.y + Math.sin(dir) * d - 55 * a, r = 18 + 52 * q;
    ctx.globalAlpha = .75 * (1 - q); ctx.drawImage(smoke, x - r, y - r, r * 2, r * 2);
    if (q < .25) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .7 * (1 - q / .25); ctx.drawImage(hot, x - r * .5, y - r * .5, r, r); ctx.globalCompositeOperation = 'source-over'; }
  }
  ctx.restore();
}
// The roar: a torrent of fire from the mouth. Dark-red fire puffs are painted over the card so they hide the
// name; hot cores glow on top. Once the tiger stops, the fire rises, thins and burns off the name.
function fire(ctx, age, time, p, st) {
  sprites();
  cough(ctx, age, time);
  const charge = clamp01((age - R.windup) / (R.roar - R.windup));
  if (age < R.windup || age > R.calm + 1.5) return;
  const m = mouthAt(p), rate = 150, last = Math.floor((Math.min(age, R.roar + BLAZE) - R.roar) * rate);
  const puffs = [];
  for (let i = Math.max(0, last - 260); i <= last; i++) {
    const te = R.roar + i / rate, a = age - te;
    const h1 = hash(i * 3.1), h2 = hash(i * 7.7 + 1), h3 = hash(i * 1.3 + 5), life = 1 + h1 * .7;
    if (a < 0 || a > life) continue;
    const q = a / life, o = mouthAt(pose(te, te)), dir = o.ang + (h2 - .5) * .5;
    const d = FIRE_D * (1 - Math.exp(-FIRE_K * a)) * (.72 + h3 * .4);
    const x = o.x + Math.cos(dir) * d + Math.sin(a * 5 + i) * 10 * q, y = o.y + Math.sin(dir) * d + Math.sin(a * 9 + i * 1.7) * 12 * q - 45 * a * a;
    puffs.push({ x, y, q, r: 30 + d * .28 + 44 * q, a: Math.min(1, a * 20) });
  }
  ctx.save();
  // the body of the fire, laid over the card
  for (const f of puffs) {
    ctx.globalAlpha = .7 * (1 - f.q) ** 1.1 * f.a; const r = f.r * 1.2;
    ctx.drawImage(cool, f.x - r, f.y - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const f of puffs) {
    if (f.q > .6) continue;
    ctx.globalAlpha = (1 - f.q / .6) * f.a * .85; const r = f.r * .85;
    ctx.drawImage(hot, f.x - r, f.y - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
  // the breath gathering in the mouth, then the roar's white-hot throat
  const core = Math.max(charge * (age < R.roar ? .8 : 0), st);
  if (core > .01) {
    const r = 50 + 70 * st, g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
    g.addColorStop(0, `rgba(255,252,230,${core})`); g.addColorStop(.35, `rgba(255,170,60,${.7 * core})`); g.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = g; ctx.fillRect(m.x - r, m.y - r, r * 2, r * 2);
  }
  // a white-hot tongue at the heart of the jet while the roar lasts
  const fx = frontX(age);
  if (st > .02 && fx > m.x) {
    const len = Math.min(fx - m.x, 520) * (.5 + .5 * st);
    ctx.translate(m.x, m.y); ctx.rotate(m.ang);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, `rgba(255,255,235,${st})`); g.addColorStop(.45, `rgba(255,200,90,${.65 * st})`); g.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.beginPath(); ctx.moveTo(0, -14);
    for (let k = 1; k <= 14; k++) { const u = k / 14; ctx.lineTo(len * u, -14 - 60 * u + Math.sin(time * 40 + k * 1.7) * 8 * u); }
    for (let k = 14; k >= 1; k--) { const u = k / 14; ctx.lineTo(len * u, 14 + 60 * u + Math.sin(time * 37 + k * 2.3) * 8 * u); }
    ctx.lineTo(0, 14); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  }
  ctx.restore();
}
