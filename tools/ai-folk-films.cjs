/**
 * Animate the two Đông Hồ prints with a cloud image-to-video model on fal.ai.
 * Every take starts AND ends on the untouched print, so the camera push-in of the folk scene
 * still lands on the same spot (the 清河 scroll seam, the lion's ball) whatever the model did in between.
 *
 *   FAL_KEY must be set in the environment (never written to a file in this repo).
 *   node tools/ai-folk-films.cjs gen  <kling|seedance|seedance-fast|veo-fast> [ruoc-rong|mua-lan] [takes]
 *   node tools/ai-folk-films.cjs pick <take.mp4> <ruoc-rong|mua-lan> <ffmpeg>
 *
 * Takes land in tools/folk-takes/ (git-ignored); `pick` encodes the chosen one for the projector
 * as public/brand/dong-ho-<art>-ai-v1.mp4 (900 × 1200, H.264, no audio).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const TAKES = path.join(__dirname, 'folk-takes');
const SECONDS = 6;

const STYLE = 'Animated Vietnamese Đông Hồ woodblock print. Keep the flat folk-art look exactly: the same '
  + 'printed colours, thick black outlines, rough paper grain and border. Locked-off camera: no zoom, no pan, '
  + 'no cut. Only the figures move, in a lively festival rhythm, as if the print came to life. The Chinese '
  + 'characters on the plaques, lanterns and banners stay sharp and unchanged.';
const PROMPTS = {
  'ruoc-rong': STYLE + ' The dragon carried on poles undulates in a wave from head to tail, its whiskers and '
    + 'green mane flowing. The bearers lift and lower their poles in step, the men march in place with a '
    + 'bouncing step, the drummer beats the drum, the cymbal player strikes, the lanterns and the 清河 scroll '
    + 'sway on their poles, the flags and ribbons flutter in the wind.',
  'mua-lan': STYLE + ' The white lion leaps and shakes its head, its green-and-red mane and tail whipping, '
    + 'its eyes rolling playfully toward the round ball. The drummers beat the drums, the gong and cymbals '
    + 'are struck, the flag bearers wave their red banners, the side flags flutter, and the red and white '
    + 'petals drift and swirl over the ground.',
};
const NEGATIVE = 'camera movement, zoom, 3D render, photorealistic, glossy, new characters, extra limbs, '
  + 'melting faces, changed or garbled text, blur, flicker';

// Each preset turns (prompt, image data URI) into the endpoint's own input schema (read from fal.ai, Dec 2026).
const PRESETS = {
  kling: { endpoint: 'kling/v4/image-to-video', input: (prompt, image) => ({
    prompt, start_image_url: image, end_image_url: image, duration: SECONDS, resolution: '1080p' }) },
  seedance: { endpoint: 'bytedance/seedance-2.0/us/image-to-video', input: (prompt, image) => ({
    prompt, image_url: image, end_image_url: image, duration: String(SECONDS), resolution: '1080p',
    aspect_ratio: '3:4', generate_audio: false }) },
  'seedance-fast': { endpoint: 'bytedance/seedance-2.0/fast/image-to-video', input: (prompt, image) => ({
    prompt, image_url: image, end_image_url: image, duration: String(SECONDS), resolution: '720p',
    aspect_ratio: '3:4', generate_audio: false }) },
  // Veo only renders 16:9 or 9:16, so it crops the 3:4 print; kept for comparison only.
  'veo-fast': { endpoint: 'fal-ai/veo3.1/fast/image-to-video', input: (prompt, image) => ({
    prompt, image_url: image, negative_prompt: NEGATIVE, duration: SECONDS + 's', resolution: '1080p',
    aspect_ratio: '9:16', generate_audio: false }) },
};

async function fal(url, init = {}) {
  const res = await fetch(url, { ...init, headers: {
    Authorization: 'Key ' + process.env.FAL_KEY, 'Content-Type': 'application/json', ...init.headers } });
  const text = await res.text();
  if (!res.ok) throw Error(`${res.status} ${url}\n${text}`);
  return JSON.parse(text);
}

async function generate(presetName, art, take) {
  const preset = PRESETS[presetName];
  const jpeg = await sharp(path.join(ROOT, 'public/brand', `dong-ho-${art}-v2.webp`))
    .resize(1200, 1600).flatten({ background: '#ffffff' }).jpeg({ quality: 92 }).toBuffer();
  const image = 'data:image/jpeg;base64,' + jpeg.toString('base64');
  const job = await fal('https://queue.fal.run/' + preset.endpoint,
    { method: 'POST', body: JSON.stringify(preset.input(PROMPTS[art], image)) });
  const label = `${art} ${presetName} #${take}`;
  console.log(`${label}: queued ${job.request_id}`);
  for (let status = ''; status !== 'COMPLETED';) {
    await new Promise(r => setTimeout(r, 5000));
    const s = await fal(job.status_url);
    if (s.status !== status) console.log(`${label}: ${s.status}`);
    status = s.status;
    if (status === 'FAILED' || s.error) throw Error(`${label}: ${JSON.stringify(s)}`);
  }
  const result = await fal(job.response_url);
  const video = await fetch(result.video.url);
  if (!video.ok) throw Error(`${label}: download ${video.status}`);
  fs.mkdirSync(TAKES, { recursive: true });
  const file = path.join(TAKES, `${art}-${presetName}-${Date.now()}-${take}.mp4`);
  fs.writeFileSync(file, Buffer.from(await video.arrayBuffer()));
  console.log(`${label}: saved ${path.relative(ROOT, file)}`);
}

function pick(take, art, ffmpeg) {
  const out = path.join(ROOT, 'public/brand', `dong-ho-${art}-ai-v1.mp4`);
  // Fit inside 900 × 1200 and pad with the paper's edge colour if the model returned another shape.
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', take, '-an',
    '-vf', 'scale=900:1200:force_original_aspect_ratio=decrease:flags=lanczos,pad=900:1200:(ow-iw)/2:(oh-ih)/2,fps=30',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
    { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
  console.log('wrote ' + path.relative(ROOT, out));
}

const [command, ...args] = process.argv.slice(2);
if (command === 'pick' && args.length === 3 && PROMPTS[args[1]]) pick(...args);
else if (command === 'gen' && PRESETS[args[0]] && (!args[1] || PROMPTS[args[1]])) {
  if (!process.env.FAL_KEY) { console.error('Set FAL_KEY in the environment first.'); process.exit(1); }
  const arts = args[1] ? [args[1]] : Object.keys(PROMPTS);
  const takes = Number(args[2] || 1);
  const jobs = arts.flatMap(art => Array.from({ length: takes }, (_, i) => generate(args[0], art, i + 1)));
  Promise.allSettled(jobs).then(results => {
    results.filter(r => r.status === 'rejected').forEach(r => console.error(r.reason.message));
    if (results.some(r => r.status === 'rejected')) process.exitCode = 1;
  });
} else {
  console.error('Usage:\n  node tools/ai-folk-films.cjs gen <' + Object.keys(PRESETS).join('|') + '> [art] [takes]'
    + '\n  node tools/ai-folk-films.cjs pick <take.mp4> <ruoc-rong|mua-lan> <ffmpeg>');
  process.exit(1);
}
