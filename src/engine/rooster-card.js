import { brandFile } from '../lib/brand';
// Approved pearl-and-enamel artwork; lettering stays live for previews and exports.
// Motion stays where it was asked for: the top clouds, the right-hand wisps and the lower tail drift up and down
// like floating silk, and the big left flower bobs gently while shedding gold pollen. Everything else is still.
// The 3:1 artwork is stretched only partway to the collection's 2:1 footprint, centred vertically.
const W = 1360, H = 740, AX = 20, AY = 75, AW = 1320, AH = 590, TAU = Math.PI * 2;
// artNoSun: the same artwork with its sun lifted out (built once from it, gaps in the ornament filled), for the reveal.
let art, artNoSun, pending;
export function loadRoosterCardAssets() {
  if (!pending) pending = Promise.all([['rooster-pearl-sun-v1', i => { art = i; }], ['rooster-pearl-nosun-v2', i => { artNoSun = i; }]].map(([name, set]) => new Promise(resolve => {
    const image = new Image();
    image.onload = () => { set(image); resolve(); };
    image.onerror = () => { pending = undefined; resolve(); };
    brandFile(`/brand/${name}.webp`).then(src => { image.src = src; });
  })));
  return pending;
}

// Quiet core around the lettering: rounded rect, signed distance in card pixels (negative inside).
const CORE = { x: 757.5, y: 411, hx: 297.5, hy: 125, r: 70 };
const ROO = { x: 1105, y: 425 };
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function coreDist(px, py) {
  const qx = Math.abs(px - CORE.x) - (CORE.hx - CORE.r), qy = Math.abs(py - CORE.y) - (CORE.hy - CORE.r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - CORE.r;
}
// Floating areas as soft ellipses: centre, radii, lift in px, speed, phase drift along x, phase.
const FLOATS = [
  { x: 560, y: 155, rx: 560, ry: 91, a: 6, w: 1.15, k: .0022, ph: 0 },      // clouds and sun along the top
  { x: 1225, y: 338, rx: 135, ry: 168, a: 6, w: 1.3, k: .004, ph: 2.1 },     // wisps and leaves on the right
  { x: 880, y: 620, rx: 520, ry: 113, a: 6, w: 1.05, k: .0022, ph: 4 },      // lower border and tail
  { x: 305, y: 438, rx: 235, ry: 213, a: 4, w: .9, k: 0, ph: 1 },             // the flower, bobbing as one piece
];
const HEART = { x: 340, y: 497 };
// Same field as the shader, so the pollen leaves from where the flower currently is.
function displace(px, py, t) {
  const damp = smooth(35, 105, coreDist(px, py)) * (1 - .85 * (1 - smooth(60, 130, Math.hypot(px - ROO.x, (py - ROO.y) * .8))));
  let dx = 0, dy = 0;
  for (const f of FLOATS) {
    const e = Math.hypot((px - f.x) / f.rx, (py - f.y) / f.ry), wt = (1 - smooth(.55, 1.1, e)) * f.a * damp;
    if (!wt) continue;
    dy += wt * (Math.sin(f.w * t + f.k * px + f.ph) + .3 * Math.sin(1.7 * f.w * t + 2.1 * f.k * px + 2 * f.ph));
    dx += wt * .25 * Math.sin(.8 * f.w * t + f.ph + 1.3);
  }
  return [dx, dy];
}

// Base keeps the core (and a margin the moving layer fades in over); the moving layer is everything outside it.
let masks;
function coreMasks() {
  if (masks) return masks;
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const inner = make(), outer = make(), gi = inner.getContext('2d'), go = outer.getContext('2d');
  const di = gi.createImageData(W, H), dout = go.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = coreDist(x + .5, y + .5), i = (y * W + x) * 4;
    di.data[i] = di.data[i + 1] = di.data[i + 2] = dout.data[i] = dout.data[i + 1] = dout.data[i + 2] = 255;
    di.data[i + 3] = 255 * (1 - smooth(20, 40, d));
    dout.data[i + 3] = 255 * smooth(0, 20, d);
  }
  gi.putImageData(di, 0, 0); go.putImageData(dout, 0, 0);
  return masks = { inner, outer };
}
function maskedArt(mask, scale, source = art) {
  const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(H * scale);
  const g = c.getContext('2d'); g.scale(scale, scale);
  if (source) g.drawImage(source, AX, AY, AW, AH);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0, W, H);
  return c;
}

export function roosterWinnerCard(o, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
  const x = canvas.getContext('2d'); x.scale(scale, scale);
  // Match the other collectible cards' footprint, including room for the sun and clouds.
  if (art) x.drawImage(maskedArt(coreMasks().inner, scale, artNoSun || art), 0, 0, W, H);
  function text(value, y, size, color, weight = 700, target = x) {
    if (!value) return 0;
    target.textAlign = 'center'; target.textBaseline = 'middle';
    let width;
    do { target.font = `${weight} ${size}px "Be Vietnam Pro", sans-serif`; width = target.measureText(String(value)).width; if (width <= 530) break; size--; } while (size > 1);
    target.fillStyle = color; target.fillText(String(value), 757, y);
    return width;
  }
  let lettering, lit;
  if (o.live && (o.name || o.vietnameseName)) {
    lettering = document.createElement('canvas');
    lettering.width = canvas.width; lettering.height = canvas.height;
  }
  const ink = lettering ? lettering.getContext('2d') : x;
  if (lettering) ink.scale(scale, scale);
  ink.shadowColor = x.shadowColor = '#ffffff'; ink.shadowBlur = x.shadowBlur = 5;
  // Where each row of lettering starts: the failed peek's beam leaks just the first letter or so of them.
  const starts = [[361, text(o.name, 361, 67, '#244f50', 800, ink)], [411, text(o.vietnameseName, 411, 31, '#396c69', 700, ink)]]
    .filter(([, width]) => width > 0).map(([row, width]) => [row, 757 - width / 2]);
  if (lettering) {
    x.save(); x.shadowBlur = 0; x.drawImage(lettering, 0, 0, W, H); x.restore();
    lit = document.createElement('canvas'); lit.width = canvas.width; lit.height = canvas.height;
    const gold = lit.getContext('2d'); gold.drawImage(lettering, 0, 0);
    gold.globalCompositeOperation = 'source-in'; gold.fillStyle = '#f9bf59';
    gold.fillRect(0, 0, lit.width, lit.height);
  }
  const words = String(o.description || '').trim().split(/\s+/).filter(Boolean);
  let lines = [], size = 23;
  do {
    lines = []; let line = ''; x.font = `600 ${size}px "Be Vietnam Pro", sans-serif`;
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (line && x.measureText(next).width > 510) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    if (lines.length <= 2 && lines.every(v => x.measureText(v).width <= 510)) break;
    size--;
  } while (size > 1);
  lines.forEach((line, i) => text(line, 458 + (i - (lines.length - 1) / 2) * 27, size, '#244f50', 600));
  text(o.info, 512, 25, '#866330', 600);
  return { canvas, w: W, h: H, lettering, lit, starts };
}

// ---- Moving artwork (WebGL) ----
const fl = v => (Number.isInteger(v) ? v + '.' : String(+v.toFixed(5)));
const VERT = `attribute vec2 a;varying vec2 p;uniform vec2 s;void main(){p=vec2(a.x*.5+.5,.5-a.y*.5)*s;gl_Position=vec4(a,0.,1.);}`;
const FRAG = `precision highp float;varying vec2 p;uniform sampler2D tex;uniform float t,m;
float sm(float a,float b,float v){return smoothstep(a,b,v);}
void main(){
  vec2 q=abs(p-vec2(${CORE.x},${CORE.y}))-vec2(${CORE.hx - CORE.r},${CORE.hy - CORE.r});
  float d=length(max(q,0.))+min(max(q.x,q.y),0.)-${CORE.r}.;
  float damp=sm(35.,105.,d)*m*(1.-.85*(1.-sm(60.,130.,length((p-vec2(${ROO.x}.,${ROO.y}.))*vec2(1.,.8)))));
  float e,wt;vec2 dp=vec2(0.);
  ${FLOATS.map(f => `e=length((p-vec2(${fl(f.x)},${fl(f.y)}))/vec2(${fl(f.rx)},${fl(f.ry)}));wt=(1.-sm(.55,1.1,e))*${fl(f.a)}*damp;
  dp+=wt*vec2(.25*sin(${fl(.8 * f.w)}*t+${fl(f.ph + 1.3)}),sin(${fl(f.w)}*t+${fl(f.k)}*p.x+${fl(f.ph)})+.3*sin(${fl(1.7 * f.w)}*t+${fl(2.1 * f.k)}*p.x+${fl(2 * f.ph)}));`).join('\n  ')}
  vec2 uv=(p-dp-vec2(${AX}.,${AY}.))/vec2(${AW}.,${AH}.);
  vec4 c=(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)?vec4(0.):texture2D(tex,uv);
  gl_FragColor=c*sm(0.,20.,d);
}`;
let gl, glCanvas, glState;
function glInit() {
  if (gl !== undefined) return gl;
  gl = null;
  if (!art) { gl = undefined; return null; }
  glCanvas = document.createElement('canvas');
  const g = glCanvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!g) return null;
  const shader = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); return s; };
  const prog = g.createProgram();
  g.attachShader(prog, shader(g.VERTEX_SHADER, VERT)); g.attachShader(prog, shader(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) return null;
  g.useProgram(prog);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(prog, 'a'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  glState = { s: g.getUniformLocation(prog, 's'), t: g.getUniformLocation(prog, 't'), m: g.getUniformLocation(prog, 'm'), tex: new Map() };
  g.uniform2f(glState.s, W, H);
  return gl = g;
}
// One texture per artwork source (the artwork, and the live reveal's versions of it), uploaded once.
function bindArt(g, src) {
  let t = glState.tex.get(src);
  if (t) { g.bindTexture(g.TEXTURE_2D, t); return; }
  t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); glState.tex.set(src, t);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
  for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
}
const stillLayers = new WeakMap();
function drawMovingArt(ctx, time, width, height, src = art) {
  if (!art) return;
  const g = glInit();
  if (!g) {
    if (!stillLayers.has(src)) stillLayers.set(src, maskedArt(coreMasks().outer, 1, src));
    ctx.drawImage(stillLayers.get(src), 0, 0, width, height);
    return;
  }
  bindArt(g, src);
  // Render near the on-screen resolution, in coarse steps so a zooming card does not reallocate every frame.
  const T = ctx.getTransform(), k = Math.min(2, Math.max(.5, Math.round(Math.hypot(T.a, T.b) * width / W * 4) / 4));
  const cw = Math.round(W * k), ch = Math.round(H * k);
  if (glCanvas.width !== cw || glCanvas.height !== ch) { glCanvas.width = cw; glCanvas.height = ch; }
  g.viewport(0, 0, cw, ch);
  g.uniform1f(glState.t, time); g.uniform1f(glState.m, time === 0 ? 0 : 1);
  g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  ctx.drawImage(glCanvas, 0, 0, width, height);
}

// ---- Pollen ----
const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
// Stateless: each grain is reborn every cycle at a new spot among the petals, puffs out, then sinks and sways.
function pollen(ctx, t) {
  const [fx, fy] = displace(HEART.x, HEART.y, t), LIFE = 4.5;
  ctx.save();
  for (let j = 0; j < 64; j++) {
    const clock = t / LIFE + hash(j), cycle = Math.floor(clock), life = clock - cycle, seed = j * 31 + cycle * 7;
    const ang = hash(seed) * TAU, rad = 15 + hash(seed + 1) * 80, size = 1.8 + hash(seed + 2) ** 2 * 2.8;
    const dirX = Math.cos(ang), dirY = Math.sin(ang) * .8;
    const x = HEART.x + fx + dirX * (rad + 55 * life) + Math.sin(t * 1.3 + j) * 10 * life;
    const y = HEART.y + fy + dirY * rad + dirY * 30 * life - 14 * life + 95 * life * life;
    const a = Math.pow(Math.sin(Math.PI * life), .8);
    const halo = ctx.createRadialGradient(x, y, 0, x, y, size * 4.5);
    halo.addColorStop(0, `rgba(255,200,60,${.7 * a})`); halo.addColorStop(.4, `rgba(240,170,30,${.25 * a})`); halo.addColorStop(1, 'rgba(240,170,30,0)');
    ctx.fillStyle = halo; ctx.fillRect(x - size * 4.5, y - size * 4.5, size * 9, size * 9);
    // A darker gilt rim keeps each grain readable on the pale pearl.
    ctx.beginPath(); ctx.arc(x, y, size, 0, TAU);
    ctx.fillStyle = `rgba(${hash(seed + 3) < .3 ? '255,226,110' : '236,168,24'},${a})`; ctx.fill();
    ctx.strokeStyle = `rgba(150,95,10,${.55 * a})`; ctx.lineWidth = .8; ctx.stroke();
    ctx.fillStyle = `rgba(255,250,215,${.9 * a})`; ctx.beginPath(); ctx.arc(x - size * .3, y - size * .3, size * .35, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// All cues use seconds since this card arrived. Both renderers can seek directly to any frame.
export const ROOSTER_REVEAL = {
  pecks: [1.15, 1.62, 2.02], crow1: 2.57, peek: 2.94, dip: 3.46,
  look: 3.64, windup: 4.26, crow2: 5.08, glint: 6.30, sunrise: 6.60,
  beam: 7.50, high: 8.40, name: 8.75, calm: 9.20,
};
const RR = ROOSTER_REVEAL;
// The sun where the original artwork paints it (measured on rooster-pearl-sun-v1: centre 722,262, radius 261 px),
// stretched with the art into an upright ellipse. It sits behind the upper clouds and shows only through their gaps.
const SUN = { x: 459, y: 288.5, r: 158.6, sy: 212.7 / 158.6 };
const SUN_RY = SUN.r * SUN.sy;
// Below SKY the cloud border is solid, so the sun is never drawn there (nor over the lettering or below the card).
// At BURIED its top is just under that line: fully hidden. PEEK lifts its crown just over the cloud tops.
const SKY = 302, BURIED = SKY + SUN_RY + 4, PEEK = 162;
const GEM = { x: 653, y: 136 };
const clamp01 = v => Math.max(0, Math.min(1, v));

// The failed peek's sunbeam reaches the start of the name, uncovers about one letter, then pulls back with the sun.
// While it does, the front is a small value up to LEAK_F (far below where the real sweep starts, 435 / W) that
// frontPx places from the card's own lettering, since names differ in width.
const LEAK_F = .02, LEAK_PX = 46;
function leakOf(age) {
  return smooth(SUN_PEEK.up + .18, SUN_PEEK.top + .08, age) * (1 - smooth(SUN_PEEK.hold - .05, SUN_PEEK.hold + .3, age));
}
export function roosterFront(age) {
  if (age <= RR.beam) return LEAK_F * leakOf(age);
  if (age >= RR.name) return 1;
  // Both lines of lettering fit between x=492 and x=1022.
  return (435 + 870 * smooth(RR.beam, RR.name, age)) / W;
}

// card: the full card (with the name), whose lettering the failed peek's beam leaks from.
export function roosterForeground(ctx, time, width, height, age, card) {
  const plate = age !== undefined && age < RR.calm ? liveArt() : null;
  if (!plate && artNoSun) drawSun(ctx, width, height, RR.calm);
  drawMovingArt(ctx, time, width, height, plate || artNoSun || art);
  if (time === 0 && !plate) return;
  ctx.save(); ctx.scale(width / W, height / H);
  if (plate) {
    const settle = smooth(RR.high, RR.calm, age);
    if (settle > 0) {
      ctx.save(); ctx.globalAlpha *= settle;
      drawMovingArt(ctx, time, W, H, artNoSun); ctx.restore();
    }
    grain(ctx, age);
    const pose = headPose(age);
    ctx.save(); ctx.globalAlpha *= 1 - settle; drawHead(ctx, pose); ctx.restore();
    drawBreath(ctx, age, posedPoint(pose, BEAK));
    rimLight(ctx, age);
    const glint = smooth(RR.glint, RR.sunrise, age) * (1 - smooth(RR.sunrise, RR.sunrise + .38, age));
    if (glint > 0) {
      const [dx, dy] = gl ? displace(GEM.x, GEM.y, time) : [0, 0];
      ctx.save(); ctx.translate(GEM.x + dx, GEM.y + dy); ctx.globalAlpha *= glint;
      ctx.scale(1, .76); lightSpot(ctx, 0, 0, 25);
      ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(-2, -1, 0, -17);
      ctx.quadraticCurveTo(2, -1, 15, 0); ctx.quadraticCurveTo(2, 1, 0, 17);
      ctx.quadraticCurveTo(-2, 1, -15, 0); ctx.fillStyle = '#fff9d9'; ctx.fill(); ctx.restore();
    }
    nameBeam(ctx, age, card);
  }
  pollen(ctx, time);
  ctx.restore();
}

// The rooster's head and neck (card coordinates), the neck base it turns on, its beak; the grain on the ground.
const HEADP = [[1084, 402], [1094, 382], [1103, 348], [1124, 338], [1151, 355], [1155, 396], [1147, 422], [1145, 449], [1100, 459], [1090, 432]];
const PIVOT = { x: 1122, y: 452 }, BEAK = { x: 1092, y: 405 }, HBOX = { x: 1050, y: 320, w: 130, h: 160 };
const GRAIN = [[1062, 462], [1050, 468], [1073, 470], [1041, 460], [1057, 475]];
// The repaired cloud plate keeps real transparent openings for the rising sun.
let live, headSprite;
function liveArt() {
  if (live || !art || !artNoSun) return live;
  const iw = art.naturalWidth, ih = art.naturalHeight, kx = iw / AW, ky = ih / AH;
  const toImg = (x, y) => [(x - AX) * kx, (y - AY) * ky];
  const layer = () => { const c = document.createElement('canvas'); c.width = iw; c.height = ih; return c; };
  const mask = layer(), m = mask.getContext('2d');
  m.filter = `blur(${4 * kx}px)`; m.beginPath(); HEADP.forEach(([x, y], i) => { const [u, v] = toImg(x, y); i ? m.lineTo(u, v) : m.moveTo(u, v); }); m.closePath(); m.fillStyle = '#fff'; m.fill();
  const fill = layer(), f = fill.getContext('2d');
  const [gx0, gy0] = toImg(1085, 340), [gx1, gy1] = toImg(1150, 460), cream = f.createLinearGradient(gx0, gy0, gx1, gy1);
  cream.addColorStop(0, '#f6efe4'); cream.addColorStop(.5, '#efe6d8'); cream.addColorStop(1, '#f3ebdf');
  f.fillStyle = cream; f.fillRect(0, 0, iw, ih); f.globalCompositeOperation = 'destination-in'; f.drawImage(mask, 0, 0);
  const plain = layer(), pl = plain.getContext('2d');
  pl.drawImage(artNoSun, 0, 0); pl.drawImage(fill, 0, 0);
  headSprite = document.createElement('canvas'); headSprite.width = HBOX.w * 2; headSprite.height = HBOX.h * 2;
  const h = headSprite.getContext('2d'); h.scale(2, 2); h.translate(-HBOX.x, -HBOX.y);
  h.drawImage(art, AX, AY, AW, AH);
  h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'destination-in';
  h.drawImage(mask, (HBOX.x - AX) * kx, (HBOX.y - AY) * ky, HBOX.w * kx, HBOX.h * ky, 0, 0, headSprite.width, headSprite.height);
  return live = plain;
}

// The head's turn about the neck base (negative: beak down and forward) and its puff.
function headPose(age) {
  let rot = 0;
  for (const t of RR.pecks) {
    rot -= .89 * smooth(t - .15, t, age) * (1 - smooth(t + .03, t + .23, age));
  }
  const first = smooth(RR.crow1 - .32, RR.crow1 + .08, age) * (1 - smooth(RR.peek, RR.dip, age));
  const tilt = smooth(RR.peek, RR.look, age) * (1 - smooth(RR.windup, RR.crow2, age));
  const inhale = smooth(RR.windup, RR.crow2 - .12, age) * (1 - smooth(RR.crow2, RR.crow2 + .20, age));
  const blow = smooth(RR.crow2 - .04, RR.crow2 + .22, age) * (1 - smooth(RR.glint, RR.sunrise + .20, age));
  return {
    rot: rot + .32 * first - .28 * tilt + .40 * inhale - .28 * blow,
    sx: 1 + .09 * inhale + .03 * first,
    sy: 1 - .13 * inhale + .17 * blow + .03 * first,
  };
}
function posedPoint(p, q) {
  const dx = (q.x - PIVOT.x) * p.sx, dy = (q.y - PIVOT.y) * p.sy, c = Math.cos(p.rot), n = Math.sin(p.rot);
  return { x: PIVOT.x + dx * c - dy * n, y: PIVOT.y + dx * n + dy * c };
}
let grit;
function sunGrit() {
  if (grit) return grit;
  grit = document.createElement('canvas'); grit.width = grit.height = 128;
  const g = grit.getContext('2d'), img = g.createImageData(128, 128), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = Math.random(); d[i] = v > .5 ? 255 : 60; d[i + 1] = v > .5 ? 170 : 0; d[i + 2] = v > .5 ? 120 : 10; d[i + 3] = Math.random() * 40; }
  g.putImageData(img, 0, 0); return grit;
}
// A blazing red sun: a deep red lacquer disc with fine grit, lit from its upper left; and its glow, a corona and
// slow-turning rays, drawn separately so it can shine over the silk that veils the disc.
function sunDisc(ctx, s) {
  ctx.save(); ctx.translate(s.x, s.y); ctx.scale(1, s.sy);
  // The artwork's sun: deep oxblood on the left, warming to vermilion toward its upper right edge.
  const disc = ctx.createRadialGradient(s.r * .55, -s.r * .5, s.r * .05, -s.r * .15, s.r * .1, s.r * 1.15);
  disc.addColorStop(0, '#d4603c'); disc.addColorStop(.22, '#a8291c'); disc.addColorStop(.55, '#7c0806'); disc.addColorStop(1, '#5a0403');
  ctx.beginPath(); ctx.arc(0, 0, s.r, 0, TAU); ctx.fillStyle = disc; ctx.fill();
  ctx.save(); ctx.clip(); ctx.fillStyle = ctx.createPattern(sunGrit(), 'repeat'); ctx.fillRect(-s.r, -s.r, s.r * 2, s.r * 2); ctx.restore();
  ctx.globalCompositeOperation = 'lighter';
  const rim = ctx.createRadialGradient(0, 0, s.r * .84, 0, 0, s.r * 1.03);
  rim.addColorStop(0, 'rgba(255,120,60,0)'); rim.addColorStop(.85, `rgba(255,190,120,${.3 * s.blaze})`); rim.addColorStop(1, 'rgba(255,120,60,0)');
  ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(0, 0, s.r * 1.03, 0, TAU); ctx.fill();
  ctx.restore();
}
// The curves follow the rooster's tail and the gilded upper border in the original image's pixels.
const RIM = 'M1740 568 C1800 596 1868 548 1914 468 S2011 321 2080 294 C2019 295 1996 284 1960 275 S1843 271 1822 220 C1801 184 1789 168 1760 167 S1713 131 1689 119 C1620 145 1600 178 1555 168 S1499 150 1449 146 C1421 141 1434 111 1403 101 S1351 96 1324 108 C1278 127 1257 112 1204 110 S1115 86 1075 86 Q1050 86 1040 75 Q1005 103 955 100 T849 116';
let rim;
function lightSpot(ctx, x, y, r) {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r);
  halo.addColorStop(0, '#fffde3'); halo.addColorStop(.16, '#ffe499');
  halo.addColorStop(.46, 'rgba(255,176,54,.68)'); halo.addColorStop(1, 'rgba(255,162,42,0)');
  ctx.fillStyle = halo; ctx.fillRect(x-r, y-r, r*2, r*2);
}
function rimLight(ctx, age) {
  if (age <= RR.crow2 || age >= RR.sunrise + .22) return;
  if (!rim) {
    const measure = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    measure.setAttribute('d', RIM);
    rim = { measure, path: new Path2D(RIM), length: measure.getTotalLength() };
  }
  const phase = clamp01((age - RR.crow2) / (RR.sunrise - RR.crow2));
  // A mostly constant travel speed keeps the head of the stroke easy to follow.
  const distance = rim.length * (.72 * phase + .28 * smooth(0, 1, phase));
  ctx.save(); ctx.translate(AX, AY); ctx.scale(AW / 2172, AH / 724);
  ctx.globalAlpha *= smooth(0, .07, phase) * (1 - smooth(RR.sunrise, RR.sunrise + .22, age));
  ctx.lineCap = 'round';
  for (const [tail, width, color] of [[180, 16, 'rgba(187,93,14,.45)'], [116, 8, '#ffbd46'], [55, 3.5, '#ffffdc']]) {
    const length = Math.min(distance, tail);
    ctx.setLineDash([length, rim.length + 1]); ctx.lineDashOffset = length - distance;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(rim.path);
  }
  const tip = rim.measure.getPointAtLength(distance); lightSpot(ctx, tip.x, tip.y, 20);
  ctx.restore();
}

const BEAM_ORIGIN = { x: 489, y: 182 };
// The beam's foot, as the sweep's front in card pixels; px: frontPx's value.
const beamX = (px, y) => BEAM_ORIGIN.x + (px - 22 - BEAM_ORIGIN.x) * (y - BEAM_ORIGIN.y) / (384 - BEAM_ORIGIN.y);
// During the leak, move the beam's slanted edge from just before the lettering to LEAK_PX into it, on whichever
// row it reaches first, so no row shows more than about one letter.
const canLeak = card => Boolean(card?.starts?.length);
function frontPx(front, card) {
  if (front > LEAK_F) return front * W;
  const reach = -8 + (LEAK_PX + 8) * front / LEAK_F;
  return Math.min(...card.starts.map(([row, left]) =>
    22 + BEAM_ORIGIN.x + (left + reach - BEAM_ORIGIN.x) * (384 - BEAM_ORIGIN.y) / (row - BEAM_ORIGIN.y)));
}

export function roosterNameSweep(ctx, card, front, x, y, w, h) {
  if (front <= LEAK_F && !canLeak(card)) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(w / W, h / H);
  const top = 307, bottom = 445, px = frontPx(front, card);
  const a = beamX(px, top), b = beamX(px, bottom);
  ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(a, top); ctx.lineTo(b, bottom); ctx.lineTo(0, bottom); ctx.closePath(); ctx.clip();
  ctx.drawImage(card.lettering, 0, 0, W, H);
  for (const [width, alpha] of [[38, .32], [20, .44], [8, .75]]) {
    ctx.save(); ctx.beginPath(); ctx.moveTo(a-width, top); ctx.lineTo(a, top);
    ctx.lineTo(b, bottom); ctx.lineTo(b-width, bottom); ctx.closePath(); ctx.clip();
    ctx.globalAlpha *= alpha; ctx.drawImage(card.lit, 0, 0, W, H); ctx.restore();
  }
  ctx.restore();
}

function nameBeam(ctx, age, card) {
  const front = roosterFront(age), leak = age <= RR.beam;
  if (front <= 0 || age >= RR.name || (leak && !canLeak(card))) return;
  const { x: sourceX, y: sourceY } = BEAM_ORIGIN;
  ctx.save(); ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha *= leak ? .85 * leakOf(age) : smooth(RR.beam, RR.beam + .15, age) * (1 - smooth(RR.name - .20, RR.name, age));
  // Extend the ray through both rows, then feather its end above the department. The leak is a thinner ray.
  const endY = 467, endX = beamX(frontPx(front, card), endY), k = leak ? .6 : 1;
  for (const [width, opacity] of [[49 * k, .19], [24 * k, .32], [7 * k, .8]]) {
    const light = ctx.createLinearGradient(0, sourceY, 0, endY);
    light.addColorStop(0, 'rgba(255,235,162,0)');
    light.addColorStop(.17, 'rgba(255,228,151,' + opacity + ')');
    light.addColorStop(.78, 'rgba(255,208,97,' + opacity + ')');
    light.addColorStop(1, 'rgba(255,221,142,0)');
    ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(sourceX, sourceY);
    ctx.lineTo(endX + width, endY); ctx.lineTo(endX - width, endY); ctx.fill();
  }
  ctx.restore();
}
// Grain on the ground: each peck eats one and makes the rest hop; the last is gone by the second crow.
function grain(ctx, age) {
  if (age < 1.1 || age > RR.crow2 + .4) return;
  ctx.save();
  GRAIN.forEach(([x, y], i) => {
    const eaten = RR.pecks[i];
    let a = clamp01((age - 1.1 - i * .05) / .25);
    if (eaten !== undefined && age >= eaten) a *= 1 - clamp01((age - eaten) / .08);
    if (eaten === undefined) a *= 1 - clamp01((age - RR.crow2) / .4);
    if (a <= 0) return;
    let hop = 0; for (const t of RR.pecks) if (age >= t) hop += 7 * Math.exp(-(age - t) * 9) * Math.sin(Math.min(Math.PI, (age - t) * 14));
    ctx.globalAlpha = a; ctx.save(); ctx.translate(x, y - hop); ctx.rotate(i * .9);
    ctx.beginPath(); ctx.ellipse(0, 0, 5, 2.6, 0, 0, TAU);
    const g = ctx.createLinearGradient(-5, -3, 5, 3); g.addColorStop(0, '#ffe9a0'); g.addColorStop(1, '#c98a1c');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(120,70,10,.7)'; ctx.lineWidth = .8; ctx.stroke(); ctx.restore();
  });
  ctx.restore();
}
// Follow the beak with short, curling puffs. Air reverses direction during the intake.
function drawBreath(ctx, age, beak) {
  const inhale = age >= RR.windup && age < RR.crow2;
  const strong = age >= RR.crow2;
  const start = strong ? RR.crow2 : inhale ? RR.windup : RR.crow1;
  const duration = strong ? RR.sunrise - RR.crow2 + .24 : inhale ? RR.crow2 - RR.windup : .43;
  const phase = (age - start) / duration;
  if (phase <= 0 || phase >= 1) return;
  const reach = strong ? beak.x - SUN.x : inhale ? 109 : 118;
  const lift = strong ? beak.y - 138 : inhale ? 35 : 14;
  ctx.save(); ctx.translate(beak.x, beak.y); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const color = ctx.createLinearGradient(0, 0, -reach, -lift);
  color.addColorStop(0, '#b47839'); color.addColorStop(.34, '#ffe6a2');
  color.addColorStop(.68, '#d79c50'); color.addColorStop(1, '#ffe8b4');
  const strands = strong ? 3 : 2;
  for (let i = 0; i < strands; i++) {
    const delay = i * .075;
    const t = clamp01((phase - delay) / (1 - delay));
    const front = smooth(0, strong ? .86 : .79, t);
    const tail = smooth(strong ? .42 : .25, 1, t);
    if (front <= tail) continue;
    ctx.globalAlpha = (strong ? .89 : .68) * smooth(0, .1, t) * (1 - smooth(.75, 1, t));
    ctx.beginPath();
    for (let j = 0; j <= 28; j++) {
      const u = tail + (front - tail) * j / 28, q = inhale ? 1 - u : u;
      const spread = Math.sin(Math.PI * q);
      const wave = Math.sin(q * (strong ? 13 : 7) - 5 * phase + 1.9 * i);
      const y = -lift * q + spread * ((strong ? -34 : 2) + (i - .8) * 13 + wave * (strong ? 12 : 7));
      if (j) ctx.lineTo(-reach * q, y); else ctx.moveTo(-reach * q, y);
    }
    ctx.strokeStyle = color; ctx.lineWidth = strong ? 4.2 : 2.8; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,252,219,.94)'; ctx.lineWidth = strong ? 1.8 : 1.2; ctx.stroke();
  }
  ctx.restore();
}
function drawHead(ctx, p) {
  ctx.save(); ctx.translate(PIVOT.x, PIVOT.y); ctx.rotate(p.rot); ctx.scale(p.sx, p.sy); ctx.translate(-PIVOT.x, -PIVOT.y);
  ctx.drawImage(headSprite, HBOX.x, HBOX.y, HBOX.w, HBOX.h);
  ctx.restore();
}
// The sun's centre over the reveal. It waits fully behind the clouds. The weak first crow lifts it just enough for
// its crown to show over the cloud tops; it strains there for a moment, then slips back out of sight. The strong
// crow raises it all the way to where the artwork paints it, and its light then writes the winner's name.
const SUN_PEEK = { up: RR.crow1 + .09, top: RR.crow1 + .55, hold: RR.crow1 + .85, gone: RR.look + .2 };
// The stretches the admin can retime: the sun's first, failed peek and the sunrise that uncovers the name.
export const ROOSTER_PEEK = { from: SUN_PEEK.up, to: SUN_PEEK.gone }, ROOSTER_SUNRISE = { from: RR.sunrise, to: RR.name };
function sunY(age) {
  const up = smooth(SUN_PEEK.up, SUN_PEEK.top, age), fall = smooth(SUN_PEEK.hold, SUN_PEEK.gone, age);
  // A small shudder while it hangs at the top: the push is not enough.
  const strain = up * (1 - fall) * 3 * Math.sin((age - SUN_PEEK.top) * 31) * smooth(SUN_PEEK.top - .1, SUN_PEEK.top + .1, age);
  const peek = up * (1 - fall * fall * (3 - 2 * fall));
  // The strong push: a surge out of the clouds that slows into place.
  const rise = 1 - (1 - clamp01((age - RR.sunrise) / (RR.high - RR.sunrise))) ** 3;
  // A touch of overshoot at the end of the climb, settling into place.
  const settle = 6 * Math.sin(Math.PI * smooth(RR.high - .35, RR.calm, age)) * rise;
  return { y: BURIED - (BURIED - SUN_RY - PEEK) * peek + strain - (BURIED - SUN.y) * rise - settle, rise };
}
let disc;
const DISC_K = 2;
function drawSun(ctx, width, height, age) {
  const { y, rise } = sunY(age);
  if (y - SUN_RY >= SKY) return;
  const hw = SUN.r + 2, hh = SUN_RY + 2;
  if (!disc) {
    disc = document.createElement('canvas'); disc.width = Math.ceil(hw * 2 * DISC_K); disc.height = Math.ceil(hh * 2 * DISC_K);
    const paint = disc.getContext('2d'); paint.scale(DISC_K, DISC_K);
    sunDisc(paint, { ...SUN, x: hw, y: hh, blaze: .9 });
  }
  ctx.save(); ctx.scale(width / W, height / H);
  // Only the sky above the solid cloud line, never over the lettering's quiet core (the card is drawn under the
  // sun when it is painted in the foreground pass).
  ctx.beginPath(); ctx.rect(0, 0, W, SKY); ctx.clip();
  ctx.beginPath(); ctx.rect(0, 0, W, H);
  ctx.roundRect(CORE.x - CORE.hx - 20, CORE.y - CORE.hy - 20, (CORE.hx + 20) * 2, (CORE.hy + 20) * 2, CORE.r + 20);
  ctx.clip('evenodd');
  if (rise > 0) {
    ctx.save(); ctx.translate(SUN.x, y); ctx.scale(1, SUN.sy);
    const glow = ctx.createRadialGradient(0, 0, SUN.r - 2, 0, 0, SUN.r + 26);
    glow.addColorStop(0, 'rgba(255,190,100,' + (.45 * rise) + ')');
    glow.addColorStop(1, 'rgba(255,182,78,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, SUN.r + 26, 0, TAU); ctx.fill(); ctx.restore();
  }
  ctx.drawImage(disc, SUN.x - hw, y - hh, hw * 2, hh * 2); ctx.restore();
}

export function roosterBackground(ctx, time, width, height, age) {
  if (age === undefined || age >= RR.calm || !liveArt()) return;
  drawSun(ctx, width, height, age);
}

export function roosterCamera(age) {
  const lean = .032 * smooth(.8, RR.crow1, age) * (1 - smooth(RR.crow2, RR.sunrise, age));
  return { z: 1 + lean, fx: .75, fy: .56, shake: 0 };
}
