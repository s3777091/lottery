// Approved pearl-and-enamel artwork; lettering stays live for previews and exports.
// Motion stays where it was asked for: the top clouds, the right-hand wisps and the lower tail drift up and down
// like floating silk, and the big left flower bobs gently while shedding gold pollen. Everything else is still.
// The 3:1 artwork is stretched only partway to the collection's 2:1 footprint, centred vertically.
const W = 1360, H = 740, AX = 20, AY = 75, AW = 1320, AH = 590, TAU = Math.PI * 2;
// artNoSun: the same artwork with its sun lifted out (built once from it, gaps in the ornament filled), for the reveal.
let art, artNoSun, pending;
export function loadRoosterCardAssets() {
  if (!pending) pending = Promise.all([['rooster-pearl-sun-v1', i => { art = i; }], ['rooster-pearl-nosun-v1', i => { artNoSun = i; }]].map(([name, set]) => new Promise(resolve => {
    const image = new Image();
    image.onload = () => { set(image); resolve(); };
    image.onerror = () => { pending = undefined; resolve(); };
    image.src = `/brand/${name}.webp`;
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
function maskedArt(mask, scale) {
  const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(H * scale);
  const g = c.getContext('2d'); g.scale(scale, scale);
  if (art) g.drawImage(art, AX, AY, AW, AH);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0, W, H);
  return c;
}

export function roosterWinnerCard(o, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
  const x = canvas.getContext('2d'); x.scale(scale, scale);
  // Match the other collectible cards' footprint, including room for the sun and clouds.
  if (art) x.drawImage(maskedArt(coreMasks().inner, scale), 0, 0, W, H);
  function text(value, y, size, color, weight = 700) {
    if (!value) return;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    do { x.font = `${weight} ${size}px "Be Vietnam Pro", sans-serif`; if (x.measureText(String(value)).width <= 530) break; size--; } while (size > 1);
    x.fillStyle = color; x.fillText(String(value), 757, y);
  }
  x.shadowColor = '#ffffff'; x.shadowBlur = 5;
  text(o.name, 361, 67, '#244f50', 800);
  text(o.vietnameseName, 411, 31, '#396c69');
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
  return { canvas, w: W, h: H };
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
let still;
function drawMovingArt(ctx, time, width, height, src = art) {
  if (!art) return;
  const g = glInit();
  if (!g) { still ||= maskedArt(coreMasks().outer, 1); ctx.drawImage(still, 0, 0, width, height); return; }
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

// age: seconds since the card arrived in the show, for its reveal (ROOSTER_REVEAL); without it the card is at rest.
export function roosterForeground(ctx, time, width, height, age) {
  const L = age !== undefined && age < RR.calm && glInit() ? liveArt() : null;
  if (!L) {
    drawMovingArt(ctx, time, width, height);
    if (time === 0) return;
    ctx.save(); ctx.scale(width / W, height / H);
    pollen(ctx, time);
    ctx.restore();
    return;
  }
  const sun = sunState(age, time);
  // until the blast the sun lies under the frame's silk (the veiled artwork lets it through the plain pearl)
  if (sun.under) {
    ctx.save(); ctx.scale(width / W, height / H);
    // where the pearl over the sun is cleared but the hem hides the sun, pearl ground fills in
    ctx.save(); ctx.beginPath(); ctx.ellipse(SUN_NAME.x, SUN_NAME.y, SUN_NAME.r + 14, SUN_NAME.r * SUN_NAME.sy + 14, 0, 0, TAU); ctx.clip();
    const pearl = ctx.createLinearGradient(0, SUN_NAME.y - 150, 0, HEM_Y + 30); pearl.addColorStop(0, '#f6efe4'); pearl.addColorStop(1, '#eee4d4');
    ctx.fillStyle = pearl; ctx.fillRect(SUN_NAME.x - 200, SUN_NAME.y - 200, 400, HEM_Y + 60 - (SUN_NAME.y - 200)); ctx.restore();
    hemClip(ctx, time); sunDisc(ctx, sun); ctx.restore();
  }
  drawMovingArt(ctx, time, width, height, sun.under ? L.veiled : L.plain);
  // once the sun is home, the untouched artwork (its own sun, its own head) fades back in over the live one
  const back = clamp01((age - RR.land) / (RR.calm - RR.land));
  if (back > 0) { ctx.save(); ctx.globalAlpha *= back; drawMovingArt(ctx, time, width, height); ctx.restore(); }
  ctx.save(); ctx.scale(width / W, height / H);
  if (sun.under) { sunGlow(ctx, sun, .75); hem(ctx, time, 1); }
  pollen(ctx, time);
  grain(ctx, age);
  const p = headPose(age, time);
  ctx.save(); ctx.globalAlpha *= 1 - back; drawHead(ctx, p); ctx.restore();
  crowWaves(ctx, age, posedPoint(p, BEAK));
  // blown off the card it flies over everything; after that it sets behind the card (roosterBackground)
  if (!sun.under && !sun.behind) { sunGlow(ctx, sun); sunDisc(ctx, sun); }
  ctx.restore();
}

/* ---------- the reveal: a blazing sun sits over the name, its top veiled by the card's own silk clouds, leaving only
   the department; the rooster pecks at grain, crows once and only stirs the sun, gathers itself and crows again: the
   sun is blown off the card toward its place in the sky, uncovering the name, and comes gently back down behind the
   clouds into that place. There is only ever one sun: the artwork's own is lifted out until this one is home. ---------- */
// Seconds after the card arrives. pecks: the rooster pecks at the grain; windup1/crow1: a first crow, which only
// nudges the sun; windup2/crow2: the real one; blast: it reaches the sun and throws it off the card (the name is
// uncovered as it goes); name: the sun is clear of the name; out: the sun has left the card; back: it comes down
// behind the clouds; land: it is in its place; calm: the card is the artwork again, untouched.
export const ROOSTER_REVEAL = { pecks: [1.6, 2.1, 2.5, 2.8], windup1: 3.0, crow1: 3.45, windup2: 4.05, crow2: 4.6, blast: 4.85, name: 5.15, out: 5.4, back: 5.4, land: 7.1, calm: 7.7 };
const RR = ROOSTER_REVEAL;
// The rooster's head and neck (card coordinates), the neck base it turns on, its beak; the grain on the ground.
const HEADP = [[1084, 402], [1094, 382], [1103, 348], [1124, 338], [1151, 355], [1155, 396], [1147, 422], [1145, 449], [1100, 459], [1090, 432]];
const PIVOT = { x: 1122, y: 452 }, BEAK = { x: 1092, y: 405 }, HBOX = { x: 1050, y: 320, w: 130, h: 160 };
const GRAIN = [[1062, 462], [1050, 468], [1073, 470], [1041, 460], [1057, 475]];
// The sun: over the name at first, low enough that the frame's silk band only crosses its top; blown up off the
// card toward its place; then home, where the artwork's sun is (an ellipse there: the artwork is stretched).
const SUN_NAME = { x: 757, y: 332, r: 165, sy: .78 }, SUN_HOME = { x: 458, y: 289, r: 158, sy: 1.34 }; // measured from the artwork's own sun
// blown diagonally up toward its own corner, past it and off the card's top left; then, behind the card, it backs
// down into its place
const SUN_UP = { x: -170, y: -250 }, SUN_ARC = { x: 200, y: -330 };
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const easeOut = k => 1 - (1 - clamp01(k)) ** 3, easeIn = k => clamp01(k) ** 3;
const easeInOut = k => { k = clamp01(k); return k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; };
const pulse = (age, t, rise, fall) => age < t ? 0 : age < t + rise ? easeOut((age - t) / rise) : 1 - easeInOut((age - t - rise) / fall);

// The live artwork, from the sunless artwork: the head moved out (its place filled with the pearl ground), and a veiled copy in which the plain
// pearl ground over the sun is clear: the sun drawn under it shows through the pearl but stays under the frame's
// coloured silk and gold, which veil its top. The head is its own sprite.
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
  const plain = layer(), pl = plain.getContext('2d'); pl.drawImage(artNoSun || art, 0, 0); pl.drawImage(fill, 0, 0);
  const veiled = layer(), vl = veiled.getContext('2d'); vl.drawImage(plain, 0, 0);
  const [scx, scy] = toImg(SUN_NAME.x, SUN_NAME.y), rx = SUN_NAME.r * kx, ry = SUN_NAME.r * SUN_NAME.sy * ky;
  const bx = Math.max(0, Math.floor(scx - rx)), by = Math.max(0, Math.floor(scy - ry)), bw = Math.min(iw - bx, Math.ceil(rx * 2)), bh = Math.min(ih - by, Math.ceil(ry * 2));
  const img = vl.getImageData(bx, by, bw, bh), d = img.data;
  for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
    const e = Math.hypot((bx + i - scx) / rx, (by + j - scy) / ry), inside = clamp01((1 - e) / .04);
    if (!inside) continue;
    const p = (j * bw + i) * 4, hi = Math.max(d[p], d[p + 1], d[p + 2]), lo = Math.min(d[p], d[p + 1], d[p + 2]);
    // plain pearl: bright and nearly colourless; the silk, the glittering sand band and the gold all keep their colour
    const pearl = clamp01((.16 - (hi - lo) / (hi || 1)) / .08) * clamp01((hi - 185) / 30);
    d[p + 3] *= 1 - pearl * inside;
  }
  vl.putImageData(img, bx, by);
  headSprite = document.createElement('canvas'); headSprite.width = HBOX.w * 2; headSprite.height = HBOX.h * 2;
  const h = headSprite.getContext('2d'); h.scale(2, 2); h.translate(-HBOX.x, -HBOX.y);
  h.drawImage(art, AX, AY, AW, AH);
  h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'destination-in';
  h.drawImage(mask, (HBOX.x - AX) * kx, (HBOX.y - AY) * ky, HBOX.w * kx, HBOX.h * ky, 0, 0, headSprite.width, headSprite.height);
  return live = { plain, veiled };
}

// The head's turn about the neck base (negative: beak down and forward) and its puff.
function headPose(age, time) {
  let rot = Math.sin(time * 2.2) * .03, s = 1;
  for (const t of RR.pecks) {
    if (age >= t - .13 && age < t) rot += -1 * easeIn((age - t + .13) / .13);
    else if (age >= t && age < t + .06) rot += -1;
    else if (age >= t + .06 && age < t + .28) rot += -1 * (1 - easeOut((age - t - .06) / .22));
  }
  // the first crow: a modest rear, a short crow, and a sheepish settle
  if (age >= RR.windup1 && age < RR.crow1) { const k = easeInOut((age - RR.windup1) / (RR.crow1 - RR.windup1)); rot += .1 * k; s += .03 * k; }
  else if (age >= RR.crow1 && age < RR.windup2) {
    const k = easeOut((age - RR.crow1) / .1), back = easeInOut((age - RR.crow1 - .35) / .25);
    rot += (.1 + .2 * k) * (1 - back); s += .03 * (1 - back);
  }
  // the second: it rears right back, chest out, and crows with everything it has
  if (age >= RR.windup2 && age < RR.crow2) { const k = easeInOut((age - RR.windup2) / (RR.crow2 - RR.windup2)); rot += .24 * k; s += .08 * k; }
  else if (age >= RR.crow2) {
    const k = easeOut((age - RR.crow2) / .1), back = easeInOut((age - RR.out) / (RR.back + .3 - RR.out));
    rot += (.24 + .36 * k) * (1 - back) + Math.sin(age * 55) * .03 * (1 - clamp01((age - RR.crow2) / .8)); s += .08 * (1 - back);
  }
  return { rot, s };
}
function posedPoint(p, q) {
  const dx = (q.x - PIVOT.x) * p.s, dy = (q.y - PIVOT.y) * p.s, c = Math.cos(p.rot), n = Math.sin(p.rot);
  return { x: PIVOT.x + dx * c - dy * n, y: PIVOT.y + dx * n + dy * c };
}
// Where the sun is, how big, its squash, how fiercely it burns; under: under the frame's silk (before the blast);
// behind: drawn behind the card (as it sets).
function sunState(age, time) {
  const blaze = 1 + .2 * Math.sin(time * 2.4) + .5 * clamp01((age - RR.windup2) / (RR.blast - RR.windup2));
  if (age < RR.blast) {
    // the first crow only stirs it: a little lift and a shiver, then it settles back
    const stir = pulse(age, RR.crow1 + .2, .12, .7), shiver = age > RR.crow1 + .2 && age < RR.crow1 + 1 ? Math.sin(age * 40) * 2.5 * (1 - (age - RR.crow1 - .2) / .8) : 0;
    const quake = age > RR.crow2 ? Math.sin(age * 70) * 4 * clamp01((age - RR.crow2) / .25) : 0;
    return { ...SUN_NAME, x: SUN_NAME.x - 6 * stir + shiver + quake, y: SUN_NAME.y - 8 * stir, blaze, spin: time * .15, under: true, behind: false };
  }
  if (age < RR.out) {
    // blown diagonally up toward its corner and off the card's top left, shrinking and spinning as it goes
    const k = easeIn((age - RR.blast) / (RR.out - RR.blast));
    return { x: SUN_NAME.x + (SUN_UP.x - SUN_NAME.x) * k, y: SUN_NAME.y + (SUN_UP.y - SUN_NAME.y) * k, r: SUN_NAME.r * (1 - .35 * k), sy: SUN_NAME.sy + (1 - SUN_NAME.sy) * k, blaze: 1.7, spin: time * .15 + k * 3, under: false, behind: false };
  }
  // off the card it slips behind, then backs down along a gentle curve, easing behind the clouds into its place
  const k = easeInOut((age - RR.back) / (RR.land - RR.back)), u = 1 - k;
  const x = u * u * SUN_UP.x + 2 * u * k * SUN_ARC.x + k * k * SUN_HOME.x, y = u * u * SUN_UP.y + 2 * u * k * SUN_ARC.y + k * k * SUN_HOME.y;
  return { x, y, r: SUN_NAME.r * .65 + (SUN_HOME.r - SUN_NAME.r * .65) * k, sy: 1 + (SUN_HOME.sy - 1) * k * k, blaze: 1.1 - .5 * k, spin: time * .15, under: false, behind: true };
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
  const disc = ctx.createRadialGradient(-s.r * .3, -s.r * .35, s.r * .05, 0, 0, s.r);
  disc.addColorStop(0, '#f2603a'); disc.addColorStop(.35, '#c8261c'); disc.addColorStop(.8, '#8e0f17'); disc.addColorStop(1, '#640812');
  ctx.beginPath(); ctx.arc(0, 0, s.r, 0, TAU); ctx.fillStyle = disc; ctx.fill();
  ctx.save(); ctx.clip(); ctx.fillStyle = ctx.createPattern(sunGrit(), 'repeat'); ctx.fillRect(-s.r, -s.r, s.r * 2, s.r * 2); ctx.restore();
  ctx.globalCompositeOperation = 'lighter';
  const rim = ctx.createRadialGradient(0, 0, s.r * .84, 0, 0, s.r * 1.03);
  rim.addColorStop(0, 'rgba(255,120,60,0)'); rim.addColorStop(.85, `rgba(255,190,120,${.3 * s.blaze})`); rim.addColorStop(1, 'rgba(255,120,60,0)');
  ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(0, 0, s.r * 1.03, 0, TAU); ctx.fill();
  ctx.restore();
}
// Where the silk crosses the top of the sun, its hem is not a straight line but a run of cloud scallops with small
// curls at their joins, stitched in gold like the artwork's own clouds; it drifts a little. HEM: the scallops' joins.
// Joins [x, rise] and each scallop's depth, uneven on purpose, like cloud billows rather than a curtain.
const HEM_Y = 262, HEM = [[578, -8], [640, 6], [738, -6], [792, 12], [884, -2], [944, -14]], DEPTH = [.32, .5, .36, .44, .28];
function hemPoints(time) {
  return HEM.map(([x, rise], i) => [x, HEM_Y + rise + Math.sin(time * .7 + i * 1.9) * 3]);
}
function hemPath(ctx, time) {
  const P = hemPoints(time);
  ctx.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) {
    const [ax, ay] = P[i - 1], [bx, by] = P[i], w = bx - ax, dp = DEPTH[i - 1], lean = i % 2 ? .02 : .18;
    ctx.bezierCurveTo(ax + w * lean, ay + w * dp, bx - w * (.2 - lean), by + w * dp, bx, by);
  }
}
// the sun's disc only shows below the hem
function hemClip(ctx, time) {
  ctx.beginPath(); ctx.moveTo(400, -100); ctx.lineTo(400, HEM_Y); hemPath(ctx, time); ctx.lineTo(1100, HEM_Y); ctx.lineTo(1100, -100); ctx.closePath();
  ctx.rect(400, -100, 700, 900);
  ctx.clip('evenodd');
}
function hem(ctx, time, a) {
  const P = hemPoints(time);
  ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round';
  // pearl silk shading just above the hem, so the edge reads as cloth
  ctx.save(); ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1] - 26); hemPath(ctx, time); ctx.lineTo(P[P.length - 1][0], P[P.length - 1][1] - 26); ctx.closePath(); ctx.clip();
  const sh = ctx.createLinearGradient(0, HEM_Y - 30, 0, HEM_Y + 40); sh.addColorStop(0, 'rgba(250,244,234,0)'); sh.addColorStop(1, 'rgba(250,244,234,.9)');
  ctx.fillStyle = sh; ctx.fillRect(560, HEM_Y - 40, 400, 120); ctx.restore();
  for (const [w, c] of [[4, 'rgba(120,70,20,.35)'], [2.2, '#d9ad55'], [.9, '#fff1c4']]) { ctx.beginPath(); hemPath(ctx, time); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }
  // curls at the joins, and a second stitched line inside each scallop
  ctx.strokeStyle = '#d9ad55'; ctx.lineWidth = 1.6;
  for (let i = 1; i < P.length - 1; i++) { ctx.beginPath(); spiralCurl(ctx, P[i][0], P[i][1] - 2, 11, i % 2 ? 1 : -1); ctx.stroke(); }
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(217,173,85,.7)';
  for (let i = 1; i < P.length; i++) {
    const [ax, ay] = P[i - 1], [bx, by] = P[i], w = bx - ax, dp = DEPTH[i - 1];
    ctx.beginPath(); ctx.moveTo(ax + w * .22, ay + 2); ctx.bezierCurveTo(ax + w * .3, ay + w * dp * .7, bx - w * .3, by + w * dp * .7, bx - w * .22, by + 2); ctx.stroke();
  }
  ctx.restore();
}
function spiralCurl(ctx, cx, cy, r, dir) {
  for (let k = 0; k <= 24; k++) {
    const f = k / 24, a = Math.PI * .5 + dir * f * TAU * 1.1, rr = r * (1 - f * .75);
    k ? ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
}
function sunGlow(ctx, s, k = 1) {
  ctx.save(); ctx.translate(s.x, s.y); ctx.scale(1, s.sy); ctx.globalCompositeOperation = 'lighter';
  const R = s.r * (1.8 + .2 * s.blaze), co = ctx.createRadialGradient(0, 0, s.r * .8, 0, 0, R);
  co.addColorStop(0, `rgba(255,90,40,${.5 * s.blaze * k})`); co.addColorStop(.45, `rgba(240,40,20,${.2 * s.blaze * k})`); co.addColorStop(1, 'rgba(200,10,0,0)');
  ctx.fillStyle = co; ctx.fillRect(-R, -R, R * 2, R * 2);
  ctx.rotate(s.spin);
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * TAU, len = s.r * (1.3 + .22 * Math.sin(i * 2.3) + .18 * s.blaze);
    ctx.beginPath(); ctx.moveTo(Math.cos(a - .05) * s.r, Math.sin(a - .05) * s.r); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len); ctx.lineTo(Math.cos(a + .05) * s.r, Math.sin(a + .05) * s.r); ctx.closePath();
    ctx.fillStyle = `rgba(255,120,60,${.16 * s.blaze * k})`; ctx.fill();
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
// The crow: soft, tapering waves of sound rolling from the beak toward the sun, blurred at the edges; the first
// crow's are few and die out halfway, the second's are many and reach the sun.
function crowWaves(ctx, age, beak) {
  const dir = Math.atan2(SUN_NAME.y - beak.y, SUN_NAME.x - beak.x);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (const [t0, n, reach, strength] of [[RR.crow1, 3, 260, .55], [RR.crow2, 7, 620, 1]]) {
    for (let i = 0; i < n; i++) {
      const t = age - t0 - i * .09, life = .5 + .15 * strength; if (t < 0 || t > life) continue;
      const q = t / life, r = 18 + reach * easeOut(q), fade = (1 - q) ** 1.5 * strength;
      // each wave: a wide faint band, a middle band and a bright core, each a little shorter, so the ends taper
      for (const [wide, span, a] of [[14, .62, .08], [7, .52, .18], [2.5, .4, .5]]) {
        ctx.beginPath(); ctx.arc(beak.x, beak.y, r, dir - span, dir + span);
        ctx.strokeStyle = `rgba(255,240,205,${a * fade})`; ctx.lineWidth = wide * (1 - .5 * q) + 1; ctx.stroke();
      }
    }
  }
  ctx.restore();
}
function drawHead(ctx, p) {
  ctx.save(); ctx.translate(PIVOT.x, PIVOT.y); ctx.rotate(p.rot); ctx.scale(p.s, p.s); ctx.translate(-PIVOT.x, -PIVOT.y);
  ctx.drawImage(headSprite, HBOX.x, HBOX.y, HBOX.w, HBOX.h);
  ctx.restore();
}
// Behind the card: the sun once it has been blown away, coming down behind the clouds into its place; its glow
// fades as the artwork's own sun takes over.
export function roosterBackground(ctx, time, width, height, age) {
  if (age === undefined || age >= RR.calm || !liveArt()) return;
  const s = sunState(age, time);
  if (!s.behind) return;
  ctx.save(); ctx.scale(width / W, height / H); sunGlow(ctx, s, 1 - clamp01((age - RR.land) / (RR.calm - RR.land))); sunDisc(ctx, s); ctx.restore();
}
// The camera: in on the rooster while it pecks, a nudge at the first crow, punched back by the second, shaken by the blast.
export function roosterCamera(age) {
  let z = 1 + .09 * easeInOut((age - 1.2) / (RR.crow2 - 1.2));
  if (age >= RR.crow2) { const hit = clamp01((age - RR.crow2) / .12), out = easeInOut((age - RR.crow2 - .12) / 1.3); z = 1 + .09 * (1 - hit) - .03 * hit * (1 - out); }
  let shake = 0;
  for (const t of RR.pecks) if (age >= t) shake = Math.max(shake, Math.exp(-(age - t) * 14) * .15);
  for (const [t, k] of [[RR.crow1, .25], [RR.crow2, .85], [RR.blast, .6], [RR.land, .25]]) if (age >= t) shake = Math.max(shake, Math.exp(-(age - t) * 5) * k);
  return { z, fx: .7, fy: .56, shake };
}
// Points the show needs (0..1 of the card): the beak, and where the sun is.
export function roosterPoints(age, time) {
  const b = posedPoint(headPose(age, time), BEAK), s = sunState(age, time);
  return { beak: { x: b.x / W, y: b.y / H }, sun: { x: s.x / W, y: s.y / H } };
}
