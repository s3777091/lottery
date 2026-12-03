// Coordinates follow the 1320 × 720 goat artwork.
const eye = { x: 371, y: 258 };
const spring = { x: eye.x, y: 405 };
const tau = 2 * Math.PI;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const seed = n => { const v = Math.sin(n * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v); };

// rise: the first letter of the name starts to surface. The card spells the first name out from there, so when the
// name has landed depends on it (waterReveal in water-card.js); name and calm are for a card built without the name.
export const WATER_REVEAL = { freeze: 1.10, frozen: 1.96, hits: [2.28, 2.91], shatter: 3.78, rise: 4.02, name: 6.10, calm: 6.40 };
const beats = [...WATER_REVEAL.hits, WATER_REVEAL.shatter];

// Adjacent plates use the same kink in their common edge, in either traversal direction.
function seam(a, b) {
  const lo = a.id < b.id ? a : b, hi = lo === a ? b : a;
  const bend = (seed(lo.id * 73 + hi.id) - .5) * .20;
  return { x: (lo.x + hi.x) / 2 - (hi.y - lo.y) * bend, y: (lo.y + hi.y) / 2 + (hi.x - lo.x) * bend };
}

function fracture(hit) {
  const plates = [], count = 11;
  let inner = Array(count).fill({ ...hit, id: 0 });
  for (const [ring, radius] of [36, 112, 254, 490, 1300].entries()) {
    const outer = inner.map((_, i) => {
      const id = ring * count + i + 1;
      const angle = (i + (seed(id) - .5) * .66 + .30 * (ring % 2)) * tau / count;
      const r = radius * (.67 + .60 * seed(id + 133));
      return { id, x: hit.x + r * Math.cos(angle), y: hit.y + r * Math.sin(angle) * .83 };
    });
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      const vertices = ring ? [inner[i], outer[i], outer[next], inner[next]] : [inner[i], outer[i], outer[next]];
      if (vertices.every(p => p.y > 627) || vertices.every(p => p.x < 125) || vertices.every(p => p.x > 1190)) continue;
      const path = new Path2D();
      path.moveTo(vertices[0].x, vertices[0].y);
      vertices.forEach((a, j) => {
        const b = vertices[(j + 1) % vertices.length], k = seam(a, b);
        path.lineTo(k.x, k.y);
        path.lineTo(b.x, b.y);
      });
      path.closePath();
      const x = vertices.reduce((sum, p) => sum + p.x, 0) / vertices.length;
      const y = vertices.reduce((sum, p) => sum + p.y, 0) / vertices.length;
      plates.push({ path, x, y, roll: seed(outer[i].id + 52) - .5, delay: Math.min(.28, Math.hypot(x - hit.x, y - hit.y) / 2100) });
    }
    inner = outer;
  }
  return plates;
}

export function prepareIce(ice, ctx, clipPond, hit) {
  ctx.save();
  clipPond(ctx);
  const glass = ctx.createLinearGradient(270, 180, 840, 615);
  glass.addColorStop(0, '#d9faffc4'); glass.addColorStop(.45, '#a4dce899'); glass.addColorStop(.73, '#609cb583'); glass.addColorStop(1, '#c0eaf3bd');
  ctx.fillStyle = glass;
  ctx.fillRect(100, 130, 1100, 520);
  // Fine inclusions follow a common crystal axis in each patch of ice.
  ctx.lineWidth = 1;
  for (let i = 0; i < 190; i++) {
    const x = 130 + seed(i + 1) * 1050, y = 150 + seed(i + 200) * 465;
    const angle = Math.sin(x / 165 + y / 93) * 1.3, length = 6 + seed(i + 411) ** 3 * 42;
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.strokeStyle = 'rgba(229,252,255,' + (.12 + seed(i + 71) * .30) + ')';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(length, 0);
    for (let n = 1; n < 7; n++) {
      const p = length * n / 8, br = (length - p) * .26;
      ctx.moveTo(p + br, -br); ctx.lineTo(p, 0); ctx.lineTo(p + br, br);
    }
    ctx.stroke(); ctx.restore();
  }
  ctx.restore();
  return { ice, plates: fracture(hit), hit };
}

function front(ctx, x, y, radius, roughness) {
  ctx.beginPath();
  for (let i = 0; i < 100; i++) {
    const a = i * tau / 100, r = radius * (1 + roughness * (Math.sin(a * 7) + .55 * Math.cos(a * 15)));
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * .72;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

export function drawIce(ctx, age, scene, clipPond) {
  const W = WATER_REVEAL;
  if (age <= W.freeze || age >= W.calm) return;
  const { ice, hit, plates } = scene;
  const frozen = smooth((age - W.freeze) / (W.frozen - W.freeze));
  ctx.save(); clipPond(ctx);
  if (frozen < 1) {
    front(ctx, spring.x, spring.y, 1030 * frozen + 12, .031);
    ctx.strokeStyle = '#aadfec65'; ctx.lineWidth = 2; ctx.stroke();
    front(ctx, spring.x, spring.y, 1030 * frozen, .031);
    ctx.strokeStyle = '#c6f5ffe0'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.clip();
  }
  if (age < W.shatter) {
    ctx.drawImage(ice, 0, 0, 1320, 720);
    if (age >= W.hits[0]) {
      const radius = 37 * smooth((age - W.hits[0]) / .15) + 294 * smooth((age - W.hits[1]) / .22);
      front(ctx, hit.x, hit.y, radius, .13); ctx.clip();
      for (const { path } of plates) {
        ctx.strokeStyle = '#1e536b99'; ctx.lineWidth = 2.3; ctx.stroke(path);
        ctx.save(); ctx.translate(-.8, -1); ctx.strokeStyle = '#e9ffffc9'; ctx.lineWidth = 1; ctx.stroke(path); ctx.restore();
      }
    }
  } else {
    for (const { path, x, y, roll, delay } of plates) {
      const elapsed = age - W.shatter - delay;
      if (elapsed <= 0) {
        ctx.save(); ctx.clip(path); ctx.drawImage(ice, 0, 0, 1320, 720);
        front(ctx, hit.x, hit.y, 331 + (age - W.shatter) * 1900, .13); ctx.clip();
        ctx.strokeStyle = '#d4f4ffba'; ctx.lineWidth = 2; ctx.stroke(path); ctx.restore();
        continue;
      }
      const glide = 1 - Math.exp(-elapsed * 2.2);
      const opacity = 1 - smooth((elapsed - .31) / .85);
      if (!opacity) continue;
      ctx.save();
      ctx.globalAlpha *= opacity;
      const side = Math.tanh((x - hit.x) / 105);
      ctx.translate(x + side * glide * 85, y + glide * (y - hit.y) * .11 + Math.sin(elapsed * 9) * glide * 2);
      ctx.rotate(roll * glide * .15);
      ctx.scale(1, 1 - Math.sin(glide * Math.PI) * .07);
      ctx.translate(-x, -y);
      ctx.strokeStyle = '#204d6799'; ctx.lineWidth = 3 * glide; if (glide) ctx.stroke(path);
      ctx.clip(path);
      ctx.drawImage(ice, 0, 0, 1320, 720);
      // The sunward lip catches light as the plate tips above its submerged edge.
      ctx.translate(-1.2, -1.6);
      ctx.strokeStyle = '#e3fcffca'; ctx.lineWidth = 3; ctx.stroke(path);
      ctx.restore();
    }
    const wave = (age - W.shatter) / .95;
    if (wave < 1) {
      front(ctx, hit.x, hit.y, 445 * wave, .015);
      ctx.strokeStyle = 'rgba(193,244,255,' + .42 * (1 - wave) + ')'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  ctx.restore();
}

// Quadratic arcs follow the blue facets of the horn, ear and mane into the eye.
const eyeArcs = [
  [293, 61, 346, 115],
  [233, 168, 298, 180],
  [201, 366, 219, 254],
];

// The light runs in along the arcs (0–.6 s), gathers in the eye, which swells into a tear (.4–.72 s); the tear lets
// go and falls (.72 s → freeze), and where it strikes the water a ripple opens and the ice starts to spread.
export function drawEyeDrop(ctx, age) {
  const release = .72, impact = WATER_REVEAL.freeze;
  if (age <= 0 || age >= impact + .75) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  eyeArcs.forEach(([x, y, cx, cy], i) => {
    const at = t => { const u = 1 - t; return [u*u*x + 2*u*t*cx + t*t*eye.x, u*u*y + 2*u*t*cy + t*t*eye.y]; };
    const head = smooth((age - i * .045) / .5);
    const tail = smooth((age - i * .045 - .16) / .5);
    if (head <= tail) return;
    ctx.beginPath();
    for (let j = 0; j <= 14; j++) {
      const [px, py] = at(tail + (head - tail) * j / 14);
      if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.shadowColor = '#62ddff'; ctx.shadowBlur = 14;
    ctx.strokeStyle = '#7fe3ffb0'; ctx.lineWidth = 5; ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#f2ffffe6'; ctx.lineWidth = 1.6; ctx.stroke();
    // a bright spark leads each stream into the eye
    if (head < 1) {
      const [px, py] = at(head), spark = ctx.createRadialGradient(px, py, 0, px, py, 11);
      spark.addColorStop(0, '#ffffff'); spark.addColorStop(.35, '#9eeeffb0'); spark.addColorStop(1, '#5fd6ff00');
      ctx.fillStyle = spark; ctx.fillRect(px - 11, py - 11, 22, 22);
    }
  });
  // the eye lights up as the streams arrive and dims once the tear has fallen away
  const glow = smooth(age / .42) * (1 - smooth((age - release) / .3));
  if (glow > 0) {
    ctx.save();
    ctx.translate(eye.x, eye.y); ctx.rotate(.72);
    ctx.globalAlpha *= glow * (.85 + .15 * Math.sin(age * 40));
    const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 40);
    halo.addColorStop(0, '#ffffff'); halo.addColorStop(.25, '#c8f8ff'); halo.addColorStop(.55, '#65d9ff88'); halo.addColorStop(1, '#47baff00');
    ctx.scale(1, .6); ctx.fillStyle = halo; ctx.fillRect(-40, -40, 80, 80);
    ctx.restore();
  }

  const fall = clamp((age - release) / (impact - release));
  const bead = smooth((age - .40) / (release - .40));
  const radius = 10 * bead, tip = eye.y + 4;
  const landing = spring.y - radius * 2;
  const y = tip + (landing - tip) * fall * fall;
  if (bead && age < impact) {
    // a fading streak of light marks the path the tear has fallen
    if (fall > 0) {
      const top = tip + (landing - tip) * Math.max(0, fall - .35) ** 2;
      const trail = ctx.createLinearGradient(0, top, 0, y + radius);
      trail.addColorStop(0, '#7fe3ff00'); trail.addColorStop(1, '#bff4ffb0');
      ctx.fillStyle = trail; ctx.beginPath();
      ctx.moveTo(eye.x - radius * .25, top); ctx.lineTo(eye.x + radius * .25, top);
      ctx.lineTo(eye.x + radius * .6, y + radius); ctx.lineTo(eye.x - radius * .6, y + radius); ctx.fill();
    }
    const around = ctx.createRadialGradient(eye.x, y + radius * 1.2, 0, eye.x, y + radius * 1.2, radius * 3.2);
    around.addColorStop(0, '#9eeeff90'); around.addColorStop(1, '#5fd6ff00');
    ctx.fillStyle = around; ctx.fillRect(eye.x - radius * 3.2, y + radius * 1.2 - radius * 3.2, radius * 6.4, radius * 6.4);
  }
  ctx.restore();

  if (bead && age < impact) {
    // the tear stretches as it lets go and as it falls
    const stretch = 1 + .35 * smooth((age - .6) / .12) * (1 - fall * .5) + .25 * fall;
    ctx.save(); ctx.translate(eye.x, y); ctx.scale(1 / Math.sqrt(stretch), stretch);
    ctx.shadowColor = '#7fe6ff'; ctx.shadowBlur = 12;
    const glass = ctx.createLinearGradient(-radius, 0, radius, radius * 2);
    glass.addColorStop(0, '#ffffff'); glass.addColorStop(.45, '#a6ecff'); glass.addColorStop(1, '#3a95c6');
    ctx.fillStyle = glass; ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(radius*.12, radius*.7, radius*1.04, radius, radius*.70, radius*1.65);
    ctx.bezierCurveTo(radius*.38, radius*2.12, -radius*.45, radius*2.12, -radius*.72, radius*1.62);
    ctx.bezierCurveTo(-radius, radius, -radius*.14, radius*.65, 0, 0);
    ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffffb0'; ctx.lineWidth = 1.2 / stretch; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(-radius*.3, radius*1.15, radius*.2, radius*.28, -.4, 0, tau); ctx.fill(); ctx.restore();
    return;
  }

  // impact: a flash, rings opening across the water and a few droplets thrown up
  const since = age - impact;
  if (since < 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const flash = Math.exp(-since * 9);
  const burst = ctx.createRadialGradient(spring.x, spring.y, 0, spring.x, spring.y, 46);
  burst.addColorStop(0, '#ffffff'); burst.addColorStop(.4, '#9eeeffaa'); burst.addColorStop(1, '#5fd6ff00');
  ctx.globalAlpha = flash; ctx.fillStyle = burst;
  ctx.save(); ctx.translate(spring.x, spring.y); ctx.scale(1, .5); ctx.translate(-spring.x, -spring.y);
  ctx.fillRect(spring.x - 46, spring.y - 46, 92, 92); ctx.restore();
  for (const delay of [0, .12, .26]) {
    const k = (since - delay) / .6;
    if (k <= 0 || k >= 1) continue;
    ctx.globalAlpha = (1 - k) * .9;
    ctx.strokeStyle = '#d6faff'; ctx.lineWidth = 2.2 * (1 - k) + .6;
    ctx.beginPath(); ctx.ellipse(spring.x, spring.y, 8 + 90 * (1 - (1 - k) ** 2), (8 + 90 * (1 - (1 - k) ** 2)) * .36, 0, 0, tau); ctx.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const t = since - i * .015;
    if (t <= 0 || t > .5) continue;
    const a = -Math.PI / 2 + (i - 3) * .32 + (seed(i + 9) - .5) * .2, v = 150 + seed(i + 3) * 90;
    const px = spring.x + Math.cos(a) * v * t, py = spring.y + Math.sin(a) * v * t + 520 * t * t;
    if (py > spring.y + 4) continue;
    ctx.globalAlpha = 1 - t / .5;
    ctx.fillStyle = '#e9fdff';
    ctx.beginPath(); ctx.arc(px, py, 2.6 - t * 3, 0, tau); ctx.fill();
  }
  ctx.restore();
}

export function departmentPose(age) {
  let lift = 0, angle = 0;
  beats.forEach((at, i) => {
    const wind = [.18, .24, .42][i], height = [13, 23, 46][i], since = age - at;
    if (since < -wind || since > .16) return;
    const k = since < -.075 ? smooth((since + wind) / (wind - .075)) : since < 0 ? 1 - ((since + .075) / .075) ** 2 : -.12 * Math.sin(Math.PI * since / .16);
    lift = -height * k;
    angle = .12 * k + .095 * (1 - smooth(Math.abs(since) / .14));
  });
  return { lift, angle };
}

export function waterCamera(age) {
  const focus = smooth((age - .95) / 2.65) * (1 - smooth((age - WATER_REVEAL.shatter) / .72));
  const impact = age - WATER_REVEAL.shatter;
  return { z: 1 + .042 * focus, fx: .51, fy: .67, shake: impact >= 0 ? .29 * Math.exp(-impact * 15) : 0 };
}
