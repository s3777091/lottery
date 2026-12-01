// node tools/build-folk-films.cjs <ffmpeg>
// Animate the two source woodcuts on a deformable grid, then encode once for projector playback.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const sharp = require('sharp');

const width = 900, height = 1200, step = 12, fps = 30, frames = 162;
const columns = Math.ceil(width / step) + 1, rows = Math.ceil(height / step) + 1;
const brand = path.resolve(__dirname, '../public/brand');
const ease = t => (t = Math.max(0, Math.min(1, t)), t * t * (3 - 2 * t));
// Centres and radii are in coordinates of the original 1200 × 1600 images.
const actors = {
  'ruoc-rong': [
    [240, 610, 225, 250, 15, 28, 0], [489, 519, 210, 167, 2, 25, .8],
    [658, 625, 192, 158, 4, 28, 1.6], [854, 520, 182, 178, -3, 25, 2.3],
    [957, 325, 145, 177, 12, 18, 3], [197, 928, 100, 121, 8, 12, .2],
    [879, 1274, 127, 125, 9, -26, .1], [1050, 1082, 114, 150, 11, 15, .9],
    [475, 987, 150, 145, 12, -7, 1.1], [162, 287, 121, 115, 13, 4, 2],
  ],
  'mua-lan': [
    [766, 650, 236, 223, 20, 29, .5], [518, 488, 209, 181, 6, 20, 1.3],
    [397, 271, 116, 144, 19, 7, 2], [563, 794, 96, 119, -16, 8, 1.7],
    [295, 1264, 145, 131, 11, -25, .1], [167, 956, 119, 151, 8, 11, 1.1],
    [665, 942, 119, 122, -7, 15, 2], [1050, 893, 92, 132, 10, 15, .8],
  ],
};
function influence(x, y, cx, cy, rx, ry) {
  return ease(1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2);
}

async function encode(art) {
  const input = await sharp(path.join(brand, 'dong-ho-' + art + '-v2.webp')).resize(width, height).removeAlpha().raw().toBuffer();
  const points = [];
  const dragon = art === 'ruoc-rong';
  const gripY = dragon ? 1072 : 880;
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const x = col * step / .75, y = row * step / .75;
    const flag = influence(x, y, 1013, dragon ? 747 : 455, 235, dragon ? 400 : 485);
    const arm = influence(x, y, 1035, gripY - 22, 125, 151);
    points.push({ x, y, weights: actors[art].map(a => influence(x, y, ...a.slice(0, 4))), flag, arm });
  }
  const encoder = spawn(process.argv[2] || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', width+'x'+height, '-r', String(fps), '-i', '-',
    '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    path.join(brand, 'dong-ho-' + art + '-flag-v2.mp4')], { stdio: ['pipe', 'ignore', 'inherit'] });
  const exited = once(encoder, 'close');
  const grid = new Float32Array(points.length * 2);
  for (let f = 0; f < frames; f++) {
    const t = f / fps, amplitude = ease(t / .35) * (1 - ease((t - 4.1) / 1.1));
    // The bearer draws the standard back and snaps it forward as the live results flag catches the wind.
    const swing = -.22 * Math.sin(4.4 * t) - .85 * ease((t - 1.45) / .55)
      + 1.54 * ease((t - 2) / .57) - .69 * ease((t - 2.57) / 1.15);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      let dx = p.arm * 22 * swing, dy = p.arm * -21 * swing;
      dx += p.flag * ((gripY - p.y) * .22 * swing + 13 * amplitude * Math.sin(5.8*t + p.y*.012));
      dy += p.flag * (18 * swing + 8 * amplitude * Math.sin(5*t + p.x*.019));
      actors[art].forEach((a, j) => {
        const beat = amplitude * p.weights[j] * Math.sin(4.7 * t - a[6]);
        dx += a[4] * beat; dy += a[5] * beat;
      });
      grid[2*i] = -.75 * dx; grid[2*i+1] = -.75 * dy;
    }
    const out = Buffer.allocUnsafe(input.length);
    for (let y = 0; y < height; y++) {
      const fracY = y % step / step, row = Math.floor(y / step) * columns;
      for (let left = 0; left < width; left += step) {
        const i = 2 * (row + left / step), j = i + 2 * columns;
        let dx = grid[i] + fracY * (grid[j] - grid[i]), dy = grid[i+1] + fracY * (grid[j+1] - grid[i+1]);
        const ax = (grid[i+2] + fracY*(grid[j+2]-grid[i+2]) - dx) / step;
        const ay = (grid[i+3] + fracY*(grid[j+3]-grid[i+3]) - dy) / step;
        for (let x = left; x < Math.min(width, left + step); x++, dx += ax, dy += ay) {
          const sx = Math.min(width-1.001, Math.max(0, x+dx)), sy = Math.min(height-1.001, Math.max(0, y+dy));
          const ix = sx|0, iy = sy|0, fx = sx-ix, fy = sy-iy;
          const a = 3*(iy*width+ix), b = a + 3*width, dest = 3*(y*width+x);
          for (let c = 0; c < 3; c++) {
            const upper = input[a+c] + fx*(input[a+3+c]-input[a+c]);
            const lower = input[b+c] + fx*(input[b+3+c]-input[b+c]);
            out[dest+c] = Math.round(upper + fy*(lower-upper));
          }
        }
      }
    }
    if (!encoder.stdin.write(out)) await once(encoder.stdin, 'drain');
  }
  encoder.stdin.end();
  const [code] = await exited;
  if (code !== 0) throw Error('Encoding failed for '+art);
}
(async () => { for (const art of Object.keys(actors)) await encode(art); })().catch(error => { console.error(error); process.exitCode = 1; });
