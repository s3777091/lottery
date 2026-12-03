// @ts-nocheck
/*
 * The winner card burning away (an absent winner). The card first heats where the fire will catch, then the fire
 * bursts on and a fire line eats the card from a few points on its edge: a charred band with glowing ember veins runs
 * ahead of it, a white-hot rim sits on it, and tall flames, smoke and flakes of ash rise off it (cinders()).
 * The card itself is a small grid of cells drawn stretched over it, so a frame costs a few thousand cells whatever
 * the card's size on screen.
 */
import { L } from './util';

const TAU = Math.PI * 2;
// cells across the card; the rows follow the card's own proportions
const GRID = 132;
// how far ahead of the fire the card chars (in the field's 0..1)
const CHAR = 0.1;
// how far ahead of the fire the ember veins in the char glow
const VEIN = 0.16;

function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
  return L.lerp(L.lerp(a, b, sx), L.lerp(c, d, sx), sy);
}
function fbm(x, y, seed) {
  let v = 0, amp = 0.5, f = 1, sum = 0;
  for (let o = 0; o < 4; o++) { v += amp * noise(x * f, y * f, seed + o * 17); sum += amp; amp *= 0.5; f *= 2.07; }
  return v / sum;
}

// aspect: height / width of the area that burns (the card and the glow around it)
export function cardBurn(aspect) {
  const W = GRID, H = Math.max(8, Math.round(GRID * aspect)), N = W * H;
  const seed = (Math.random() * 1e6) | 0;
  // the fire catches at the bottom edge and at one side, and spreads at the same speed across and up the card
  const side = Math.random() < 0.5 ? -0.02 : 1.02;
  const sparks = [
    { x: L.rand(0.35, 0.65), y: 1.03, k: 1 },
    { x: side, y: L.rand(0.62, 0.88), k: 0.85 },
    { x: L.rand(0.15, 0.85), y: 1.03, k: 0.7 },
  ];
  const field = new Float32Array(N);
  // the ember veins: thin ridges of a noise, glowing in the charred band
  const vein = new Float32Array(N);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = y * W + x;
      let d = Infinity;
      for (const s of sparks) d = Math.min(d, Math.hypot(u - s.x, (v - s.y) * aspect) / s.k);
      const f = d + (fbm(u * 6, v * 6 * aspect, seed) - 0.5) * 0.6;
      field[i] = f;
      if (f < lo) lo = f;
      if (f > hi) hi = f;
      const r = 1 - Math.abs(fbm(u * 11, v * 11 * aspect, seed + 91) * 2 - 1);
      vein[i] = L.clamp((r - 0.8) / 0.2, 0, 1);
    }
  }
  for (let i = 0; i < N; i++) field[i] = (field[i] - lo) / (hi - lo);
  // cells in the order they burn, to find the fire line quickly
  const order = Uint32Array.from({ length: N }, (_, i) => i).sort((a, b) => field[a] - field[b]);
  const first = (f) => {
    let a = 0, b = N;
    while (a < b) { const m = (a + b) >> 1; if (field[order[m]] < f) a = m + 1; else b = m; }
    return a;
  };
  const layer = () => {
    const c = L.canvas(W, H);
    const x = c.getContext('2d');
    return { c, x, img: x.createImageData(W, H) };
  };
  const mask = layer(), char = layer(), glow = layer();
  // how much of each cell the card covers (its outline is not a rectangle): the fire burns only on the card
  let cover = null;
  const api = {
    W, H, mask: mask.c, char: char.c, glow: glow.c,
    // where the fire reaches the card first (the field starts in the empty margin around it)
    start: 0,
    // image: the card as it is on screen, drawn over the whole area (read once, before the fire catches)
    cover(image) {
      try {
        const x = L.canvas(W, H).getContext('2d', { willReadFrequently: true });
        x.drawImage(image, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data;
        cover = new Float32Array(N);
        let s = 1;
        for (let i = 0; i < N; i++) {
          cover[i] = L.clamp((d[i * 4 + 3] / 255 - 0.3) / 0.45, 0, 1);
          if (cover[i] > 0.5 && field[i] < s) s = field[i];
        }
        api.start = s < 1 ? s : 0;
      } catch { cover = null; }
    },
    // p: how far the fire has come, 0..1 of the field (cells below it are gone); t: seconds, for the flicker;
    // heat: 0..1, the card reddening where the fire is about to catch
    paint(p, t, heat = 0) {
      const m = mask.img.data, c = char.img.data, g = glow.img.data, s0 = api.start;
      for (let i = 0, j = 0; i < N; i++, j += 4) {
        const e = field[i] - p + 0.005 * Math.sin(t * 21 + i * 0.37);
        const cv = cover ? cover[i] : 1;
        // what is left of the card, with a soft edge one cell wide
        m[j + 3] = e <= 0 ? 0 : e >= 0.01 ? 255 : (e / 0.01) * 255;
        // the card browns and blackens just ahead of the fire
        const k = e > 0 && e < CHAR ? 1 - e / CHAR : 0;
        c[j] = 22; c[j + 1] = 8; c[j + 2] = 2; c[j + 3] = Math.pow(k, 1.6) * 250;
        // the burning rim: white-hot on the line, orange ahead of it, dull red on the ash just behind
        let a = (e < 0 ? L.clamp(1 + e / 0.025, 0, 1) : L.clamp(1 - e / 0.035, 0, 1)) * cv;
        let r = 255, gr = 0, b = 0;
        if (a > 0) {
          const hot = e < 0 ? 0 : 1 - e / 0.035;
          gr = e < 0 ? 70 : 120 + 125 * hot;
          b = e < 0 ? 20 : 30 + 170 * hot * hot;
        }
        // ember veins crawl through the char ahead of the fire, pulsing
        if (e > 0 && e < VEIN && vein[i] > 0) {
          const v = vein[i] * (1 - e / VEIN) * (0.55 + 0.45 * Math.sin(t * 11 + i * 1.7)) * cv;
          if (v > a) { a = v; gr = 90 + 70 * v; b = 10; }
        }
        // before the fire catches the card glows red where it will
        if (heat > 0 && e > 0) {
          const h = heat * L.clamp(1 - (field[i] - s0) / 0.09, 0, 1) * cv * (0.75 + 0.25 * Math.sin(t * 30 + i));
          if (h > a) { a = h; gr = 60 + 90 * h * h; b = 15; }
        }
        g[j] = r; g[j + 1] = gr; g[j + 2] = b; g[j + 3] = a * 255;
      }
      mask.x.putImageData(mask.img, 0, 0);
      char.x.putImageData(char.img, 0, 0);
      glow.x.putImageData(glow.img, 0, 0);
    },
    // how long the fire line is now, about 1 for a line straight across the card
    span(p) {
      return (first(p + 0.018) - first(p - 0.004)) / (W * 2.2);
    },
    // n random points on the fire line, as 0..1 of the area: [u, v, u, v, …]
    front(p, n) {
      const a = first(p - 0.004), b = first(p + 0.018), out = [];
      if (b <= a) return out;
      for (let k = 0, tries = 0; k < n && tries < n * 4; tries++) {
        const i = order[a + ((Math.random() * (b - a)) | 0)];
        if (cover && Math.random() > cover[i]) continue;
        out.push(((i % W) + Math.random()) / W, (((i / W) | 0) + Math.random()) / H);
        k++;
      }
      return out;
    },
  };
  return api;
}

/* ---------- what rises off the fire: flames, smoke and flakes of ash ---------- */

let SPR = null;
function sprites() {
  if (SPR) return SPR;
  // a flame tongue: a tall soft drop, brightest low down
  const flame = (rgb) => {
    const w = 64, h = 128, c = L.canvas(w, h), x = c.getContext('2d');
    x.translate(w / 2, h * 0.6);
    x.scale(1, 1.55);
    const g = x.createRadialGradient(0, 4, 0, 0, 0, w / 2);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(0.3, `rgba(${rgb},0.6)`);
    g.addColorStop(0.65, `rgba(${rgb},0.14)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.beginPath(); x.arc(0, 0, w / 2, 0, TAU); x.fill();
    return c;
  };
  const puff = (rgb) => {
    const s = 64, c = L.canvas(s, s), x = c.getContext('2d');
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, `rgba(${rgb},0.9)`);
    g.addColorStop(0.45, `rgba(${rgb},0.5)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, s, s);
    return c;
  };
  SPR = { core: flame('255,236,170'), fire: flame('255,128,30'), deep: flame('200,42,12'), smoke: puff('34,27,24') };
  return SPR;
}

// Particles drawn straight on the 2D canvas (the dark smoke cannot be an additive glow), in design units.
// step(ctx, dt) moves and draws them; false once none is left.
export function cinders() {
  const spr = sprites(), flames = [], smoke = [], ash = [];
  const flake = () => {
    const n = 5 + ((Math.random() * 3) | 0), pts = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * TAU + L.rand(-0.3, 0.3), r = L.rand(0.45, 1); pts.push(Math.cos(a) * r, Math.sin(a) * r); }
    return pts;
  };
  return {
    // s: the flame's height
    flame(x, y, s, vy) {
      flames.push({ x, y, s, vx: L.rand(-0.15, 0.15) * s, vy, age: 0, life: L.rand(0.35, 0.8), ph: Math.random() * TAU, sw: L.rand(0.4, 1) * s });
    },
    smoke(x, y, s, vy, a = 0.3) {
      smoke.push({ x, y, s, vx: L.rand(-0.2, 0.2) * s, vy, age: 0, life: L.rand(1.6, 2.8), a, rot: Math.random() * TAU });
    },
    ash(x, y, s, vx, vy) {
      ash.push({ x, y, s, vx, vy, age: 0, life: L.rand(1.4, 2.8), rot: Math.random() * TAU, vr: L.rand(-7, 7), pts: flake(), ph: Math.random() * TAU });
    },
    // let everything still in the air die within sec
    hurry(sec) {
      for (const list of [flames, smoke, ash]) for (const p of list) p.life = Math.min(p.life, p.age + sec);
    },
    step(ctx, dt) {
      ctx.save();
      // smoke under everything else: it rises, spreads and thins
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i];
        p.age += dt;
        if (p.age >= p.life) { smoke.splice(i, 1); continue; }
        const f = p.age / p.life;
        p.vy *= 1 - 0.35 * dt;
        p.x += (p.vx + Math.sin(p.age * 1.8 + p.rot) * p.s * 0.25) * dt;
        p.y += p.vy * dt;
        const sz = p.s * (1 + 2.2 * f);
        ctx.globalAlpha = p.a * Math.sin(Math.PI * Math.min(1, f * 1.15)) ** 1.3;
        ctx.drawImage(spr.smoke, p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      // ash: charred flakes with a glowing edge that dies, tumbling up and drifting down again
      for (let i = ash.length - 1; i >= 0; i--) {
        const p = ash[i];
        p.age += dt;
        if (p.age >= p.life) { ash.splice(i, 1); continue; }
        const f = p.age / p.life;
        p.vy += p.s * 9 * dt;
        p.vx *= 1 - 0.8 * dt; p.vy *= 1 - 0.8 * dt;
        p.x += (p.vx + Math.sin(p.age * 3 + p.ph) * p.s * 6) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        const hot = L.clamp(1 - f * 2.2, 0, 1);
        ctx.globalAlpha = Math.min(1, (1 - f) * 2.5);
        ctx.beginPath();
        const c = Math.cos(p.rot), sn = Math.sin(p.rot), sq = 0.35 + 0.65 * Math.abs(Math.sin(p.age * 5 + p.ph));
        for (let k = 0; k < p.pts.length; k += 2) {
          const ax = p.pts[k] * p.s, ay = p.pts[k + 1] * p.s * sq;
          const X = p.x + ax * c - ay * sn, Y = p.y + ax * sn + ay * c;
          k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
        }
        ctx.closePath();
        // a glowing ember that cools to grey ash
        ctx.fillStyle = `rgb(${L.lerp(62, 255, hot) | 0},${L.lerp(54, 150, hot) | 0},${L.lerp(50, 50, hot) | 0})`;
        ctx.fill();
      }
      // flames: added light, white-yellow at the root, orange, then deep red as they lick up and die
      ctx.globalCompositeOperation = 'lighter';
      for (let i = flames.length - 1; i >= 0; i--) {
        const p = flames[i];
        p.age += dt;
        if (p.age >= p.life) { flames.splice(i, 1); continue; }
        const f = p.age / p.life;
        p.vy -= p.s * 2.2 * dt;
        p.x += (p.vx + Math.sin(p.age * 14 + p.ph) * p.sw) * dt;
        p.y += p.vy * dt;
        const sz = p.s * (f < 0.18 ? 0.45 + 3 * f : 1 - 0.55 * (f - 0.18) / 0.82);
        const w = sz * (0.62 - 0.2 * f), a = Math.min(1, f * 10) * (1 - f) ** 0.9 * 0.85;
        const x0 = p.x - w / 2, y0 = p.y - sz * 0.62;
        if (f < 0.5) {
          ctx.globalAlpha = a * (1 - 2 * f); ctx.drawImage(spr.core, x0, y0, w, sz);
          ctx.globalAlpha = a * 2 * f; ctx.drawImage(spr.fire, x0, y0, w, sz);
        } else {
          ctx.globalAlpha = a * (2 - 2 * f); ctx.drawImage(spr.fire, x0, y0, w, sz);
          ctx.globalAlpha = a * (2 * f - 1); ctx.drawImage(spr.deep, x0, y0, w, sz);
        }
      }
      ctx.restore();
      return flames.length + smoke.length + ash.length > 0;
    },
  };
}
