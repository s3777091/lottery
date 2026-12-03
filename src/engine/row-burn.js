// @ts-nocheck
/*
 * An absent winner's name burning off the group board (the Rước rồng flag): the cell heats where the fire will catch,
 * the fire bursts on, and the same fire line as the winner card's (card-burn.js) eats the name, scorching the paper
 * black behind it while flames, smoke, ash and sparks rise off it. The name itself stays the page's own text: a mask
 * made from the fire field takes it away. The scorch stays under the names that flicker past until release().
 */
import { L } from './util';
import { FX } from './fx';
import { cardBurn, cinders } from './card-burn';

const { rand } = L;

// The show may be squeezed sideways for an LED wall whose processor stretches the picture (src/lib/screen.ts). The
// canvases then go inside the squeezed element and draw in its own layout px, so the squeeze applies to them as to
// everything else; screen positions are turned into that space. Without a squeeze it is the window, as before.
function space(el) {
  let host = null;
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).transform !== 'none') host = a;
  if (!host) return { host: document.body, rect: (e) => e.getBoundingClientRect(), w: () => window.innerWidth, h: () => window.innerHeight };
  return {
    host,
    rect(e) {
      const h = host.getBoundingClientRect(), r = e.getBoundingClientRect();
      const sx = h.width / (host.offsetWidth || h.width), sy = h.height / (host.offsetHeight || h.height);
      return { left: (r.left - h.left) / sx, top: (r.top - h.top) / sy, width: r.width / sx, height: r.height / sy };
    },
    w: () => host.offsetWidth, h: () => host.offsetHeight,
  };
}

// cell: the board cell whose name burns (its element children are masked). Seconds: ignite, run (the fire line
// crossing the cell). Returns { unmask(): show the cell's text again, release(): fade the scorch and end, stop() }.
export function rowBurn(cell, { ignite = 0.4, run = 1.2 } = {}) {
  const sp = space(cell), r0 = sp.rect(cell);
  if (!r0.width || !r0.height) return { unmask() {}, release() {}, stop() {} };
  const S = r0.height;
  // the area that burns: the cell and a margin the fire starts in
  const padX = S * 0.35, padY = S * 0.2;
  const aw = r0.width + padX * 2, ah = r0.height + padY * 2;
  const b = cardBurn(ah / aw);
  const gx = (x) => (x / aw) * b.W, gy = (y) => (y / ah) * b.H;
  // where the paper scorches: the cell, with a ragged, soft edge
  const cov = L.canvas(b.W, b.H), cx = cov.getContext('2d');
  {
    const x0 = gx(padX), y0 = gy(padY), x1 = gx(padX + r0.width), y1 = gy(padY + r0.height), j = gy(S * 0.32);
    const pts = [], n = 28;
    const edge = (ax, ay, bx, by, inx, iny) => {
      for (let i = 0; i < n; i++) { const k = i / n, d = rand(0, j); pts.push([L.lerp(ax, bx, k) + inx * d, L.lerp(ay, by, k) + iny * d]); }
    };
    edge(x0, y0, x1, y0, 0, 1); edge(x1, y0, x1, y1, -1, 0); edge(x1, y1, x0, y1, 0, -1); edge(x0, y1, x0, y0, 1, 0);
    cx.filter = `blur(${Math.max(0.7, j * 0.22)}px)`;
    cx.beginPath();
    pts.forEach(([x, y], i) => (i ? cx.lineTo(x, y) : cx.moveTo(x, y)));
    cx.closePath();
    cx.fill();
    cx.filter = 'none';
  }
  b.cover(cov);
  // the canvas over the cell, with room above it for the flames and smoke
  const up = Math.max(160, S * 4), side = S * 1.2, down = S * 0.6;
  const cw = aw + side * 2, ch = ah + up + down, ox = side, oy = up;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(cw * dpr); canvas.height = Math.ceil(ch * dpr);
  Object.assign(canvas.style, { position: 'fixed', width: cw + 'px', height: ch + 'px', pointerEvents: 'none', zIndex: '60', left: '0', top: '0' });
  canvas.setAttribute('aria-hidden', 'true');
  sp.host.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const scratch = L.canvas(b.W, b.H), sx = scratch.getContext('2d');
  const fx = new FX(600), C = cinders();
  // the cell's text, masked by the fire field
  const kids = [...cell.children].filter((el) => el instanceof HTMLElement);
  const masked = new Set(kids);
  const setMask = (url) => {
    const a = sp.rect(cell), ax = a.left - padX, ay = a.top - padY;
    for (const el of masked) {
      const r = sp.rect(el), st = el.style;
      st.maskImage = st.webkitMaskImage = `url(${url})`;
      st.maskSize = st.webkitMaskSize = `${aw}px ${ah}px`;
      st.maskPosition = st.webkitMaskPosition = `${ax - r.left}px ${ay - r.top}px`;
      st.maskRepeat = st.webkitMaskRepeat = 'no-repeat';
    }
  };
  const clearMask = () => {
    for (const el of masked) {
      const st = el.style;
      st.maskImage = st.webkitMaskImage = st.maskSize = st.webkitMaskSize = '';
      st.maskPosition = st.webkitMaskPosition = st.maskRepeat = st.webkitMaskRepeat = '';
    }
    masked.clear();
  };

  let t = 0, last = performance.now(), frame = 0, caught = false, burnt = false, fading = -1, ended = false;
  let scorch = 1, puffed = false;
  const at = (pts, i) => [ox + pts[i] * aw, oy + pts[i + 1] * ah];
  function step(now) {
    const dt = L.clamp((now - last) / 1000, 0, 0.05);
    last = now;
    t += dt;
    const r = sp.rect(cell);
    canvas.style.transform = `translate(${r.left - padX - ox}px, ${r.top - padY - oy}px)`;
    // the fire: heats, catches, then runs faster and faster across the cell
    let p, heat = 0;
    if (t < ignite) { p = b.start - 0.02; heat = (t / ignite) ** 1.6; }
    else {
      const k = L.clamp((t - ignite) / run, 0, 1);
      p = b.start - 0.005 + (1.06 - b.start) * (0.3 * k + 0.7 * k * k);
    }
    const since = t - ignite;
    if (!burnt) b.paint(Math.min(p, 1.06), t, since < 0 ? heat : Math.max(0, 1 - since * 3));
    if (!burnt && p >= 1.05) burnt = true;
    if (masked.size) setMask(b.mask.toDataURL());
    // once the name is gone the scorch lightens so the names flickering past stay readable; on release it fades away
    if (burnt) scorch = Math.max(fading >= 0 ? 0 : 0.38, scorch - dt * (fading >= 0 ? 1.2 : 1.5));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const ax = ox, ay = oy;
    // the scorch: black where the fire has been, browning just ahead of it, only on the cell
    sx.globalCompositeOperation = 'source-over';
    sx.clearRect(0, 0, b.W, b.H);
    sx.fillStyle = 'rgba(30,11,3,0.9)';
    sx.fillRect(0, 0, b.W, b.H);
    sx.globalCompositeOperation = 'destination-out';
    sx.drawImage(b.mask, 0, 0);
    sx.globalCompositeOperation = 'source-over';
    if (!burnt) sx.drawImage(b.char, 0, 0);
    sx.globalCompositeOperation = 'destination-in';
    sx.drawImage(cov, 0, 0);
    ctx.save();
    ctx.globalAlpha = scorch;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(scratch, ax, ay, aw, ah);
    ctx.restore();
    if (!burnt) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(b.glow, ax, ay, aw, ah);
      ctx.globalAlpha = 0.45;
      ctx.drawImage(b.glow, ax - aw * 0.02, ay - ah * 0.15, aw * 1.04, ah * 1.3);
      ctx.restore();
    }
    if (since >= 0 && !burnt) {
      // the fire bursts onto the cell: a gout of flame and a spray of sparks where it catches
      if (!caught) {
        caught = true;
        const pts = b.front(b.start + 0.015, 10);
        for (let i = 0; i < pts.length; i += 2) {
          const [x, y] = at(pts, i);
          for (let q = 0; q < 3; q++) C.flame(x + rand(-0.3, 0.3) * S, y, S * rand(1.2, 2), -S * rand(2, 3.5));
          C.smoke(x, y - S * 0.4, S * rand(0.8, 1.2), -S * rand(0.9, 1.4), 0.3);
          for (let q = 0; q < 14; q++) {
            const a = -Math.PI / 2 + rand(-1.3, 1.3), v = rand(4, 11) * S;
            fx.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: rand(1, 1.8), g: 4 * S, turb: 30, life: rand(0.5, 1.1), s: rand(1, 2.2), c: Math.random() < 0.35 ? 'white' : Math.random() < 0.6 ? 'gold' : 'amber', tw: rand(4, 9) });
          }
        }
      }
      // flames, smoke, ash and sparks off the fire line
      const count = (n) => Math.floor(n * dt + Math.random());
      let pts = b.front(p, count(150));
      for (let i = 0; i < pts.length; i += 2) { const [x, y] = at(pts, i); C.flame(x, y + S * 0.08, S * rand(0.6, 1.5), -S * rand(1.3, 2.8)); }
      pts = b.front(p, count(18));
      for (let i = 0; i < pts.length; i += 2) { const [x, y] = at(pts, i); C.smoke(x, y - S * 0.4, S * rand(0.6, 1.1), -S * rand(0.8, 1.5), rand(0.16, 0.28)); }
      pts = b.front(p - 0.01, count(45));
      for (let i = 0; i < pts.length; i += 2) { const [x, y] = at(pts, i); C.ash(x, y, S * rand(0.04, 0.1), rand(-1, 1) * S, -S * rand(1.2, 3)); }
      pts = b.front(p, count(110));
      for (let i = 0; i < pts.length; i += 2) {
        const [x, y] = at(pts, i);
        fx.add({ x, y, vx: rand(-1.5, 1.5) * S, vy: -rand(2.5, 6) * S, g: -0.5 * S, drag: 0.9, turb: 60, life: rand(0.6, 1.5), s: rand(0.7, 1.5), c: Math.random() < 0.3 ? 'white' : Math.random() < 0.6 ? 'gold' : 'amber', tw: rand(5, 10) });
      }
      // the last of the name goes up in a puff
      if (p >= 1.03 && !puffed) {
        puffed = true;
        for (let i = 0; i < 6; i++) C.smoke(ax + padX + rand(0, 1) * r0.width, ay + ah / 2, S * rand(0.8, 1.4), -S * rand(0.5, 1), 0.25);
        for (let i = 0; i < 24; i++) C.ash(ax + padX + rand(0, 1) * r0.width, ay + ah / 2 + rand(-0.4, 0.4) * S, S * rand(0.04, 0.1), rand(-1.5, 1.5) * S, -S * rand(1, 3));
      }
    }
    const alive = C.step(ctx, dt);
    fx.update(dt);
    fx.draw(ctx, true);
    if (fading >= 0 && scorch <= 0 && !alive && !fx.ps.length) { end(); return; }
    frame = requestAnimationFrame(step);
  }
  function end() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(frame);
    clearMask();
    fx.clear();
    canvas.remove();
  }
  frame = requestAnimationFrame(step);
  return {
    unmask: clearMask,
    release() { clearMask(); if (fading < 0) { fading = t; C.hurry(0.8); } },
    stop: end,
  };
}

/* ---------- the new winner's name lands: fireworks burst out of the cell ---------- */
// A shell bursts on the name the moment the reel stops, and two rockets shoot out of it to burst above the board.
// cue(name): 'burst' | 'launch', for the sounds. Returns stop().
export function cellFireworks(cell, cue) {
  const sp = space(cell), r = sp.rect(cell);
  if (!r.width || !r.height) return () => {};
  const W = sp.w(), H = sp.h(), S = r.height;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(W * dpr); canvas.height = Math.ceil(H * dpr);
  // a dark rim round every spark, so the light still reads on the pale paper of the board
  Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none', zIndex: '61',
    filter: 'drop-shadow(0 0 1.5px rgba(120,28,0,.85)) saturate(1.35)' });
  canvas.setAttribute('aria-hidden', 'true');
  sp.host.appendChild(canvas);
  const ctx = canvas.getContext('2d'), fx = new FX(1600);
  const x = r.left + Math.min(r.width, S * 4) / 2 + S * 0.2, y = r.top + r.height / 2, spd = Math.max(300, S * 7);
  // on the name: a white flash, a shock ring and a shell of gold and red
  fx.add({ x, y, s: S * 2.2, c: 'white', life: 0.3, fi: 0.01, a: 0.9 });
  fx.ring(x, y, 'gold', S * 2.6, 0.55, 3);
  fx.ring(x, y, 'white', S * 1.6, 0.4, 2);
  fx.shell(x, y, { c: 'gold', c2: 'red', mix: 0.35, n: 150, spd, s: [1.6, 2.8], glow: S * 0.9 });
  fx.burst(x, y, { c: 'amber', c2: 'white', n: 70, spd: spd * 0.6, life: [0.5, 1], s: [1, 2], g: 200, tw: 1 });
  cue?.('burst');
  // then two rockets fly out of it, up to either side, and burst over the board
  const shots = [
    { c: 'pink', c2: 'gold', dx: -1 }, { c: 'cyan', c2: 'white', dx: 1 },
  ];
  shots.forEach((o, i) => {
    const tx = L.clamp(x + o.dx * L.rand(S * 3, S * 5.5), S * 2, W - S * 2), ty = Math.max(S * 1.5, y - L.rand(S * 3.5, S * 5.5));
    setTimeout(() => {
      if (ended) return;
      cue?.('launch');
      fx.rocket({ x0: x + o.dx * S * 0.6, y0: y, tx, ty, dur: 0.5, seq: [o.c], onBurst: () => {
        fx.shell(tx, ty, { c: o.c, c2: o.c2, mix: 0.3, n: 130, spd: spd * 0.85, s: [1.4, 2.6], glow: S * 0.7 });
        cue?.('burst');
      } });
    }, 140 + i * 170);
  });
  let frame = 0, last = performance.now(), ended = false, t = 0;
  function step(now) {
    const dt = L.clamp((now - last) / 1000, 0, 0.05);
    last = now; t += dt;
    fx.update(dt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    fx.draw(ctx, true);
    if (t > 1 && !fx.ps.length && !fx.rockets.length && !fx.rings.length) { end(); return; }
    frame = requestAnimationFrame(step);
  }
  function end() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(frame);
    fx.clear();
    canvas.remove();
  }
  frame = requestAnimationFrame(step);
  return end;
}
