/**
 * Generate the "flag laid flat" backgrounds for the folk-scene winner table on fal.ai.
 * The flag each bearer waves in the print is cropped out and sent as the reference image,
 * so the cloth the camera dives into matches the one in the print.
 *
 *   FAL_KEY must be set in the environment.
 *   node tools/ai-folk-flags.cjs <banana|seedream> [ruoc-rong|mua-lan] [count]
 * Results land in tools/folk-takes/ (git-ignored).
 */
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const TAKES = path.join(__dirname, 'folk-takes');

const COMMON = 'Top-down flat-lay scan of a single festival flag laid perfectly flat, filling the entire 16:9 frame '
  + 'edge to edge, seen straight from above under even, shadowless light. The flag is hand-woven cotton cloth, '
  + 'hand-printed with traditional Vietnamese Đông Hồ woodblock motifs in flat natural pigments — vermilion red, '
  + 'deep malachite green, ivory, soft rose — with slightly uneven ink coverage, visible woodblock grain and a fine '
  + 'fabric weave. All decoration stays near the edges; the central 70% of the cloth is a calm, plain ivory field '
  + 'showing only the faint weave, left empty for text that will be laid on top. Use the reference image only for '
  + 'the flag\'s design, colours and printing style. Avoid: text, letters, Chinese characters, watermark, logo, '
  + 'people, flagpole, wrinkles or folds in the centre, perspective, 3D render, glossy satin sheen, cast shadows, '
  + 'any background visible around the flag.';
const FLAGS = {
  'ruoc-rong': {
    prompt: COMMON + ' The flag from the Đông Hồ "Rước rồng" print: an ivory field framed on all four sides by a broad '
      + 'deep-green border with wavy, scalloped cloud-like edges, a thin crimson band just inside the green, small '
      + 'rose-pink auspicious cloud scrolls (vân mây) in the four corners, and a rose-pink ribbon tail lying flat '
      + 'along the bottom edge.',
    crops: [{ left: 925, top: 590, width: 185, height: 265 }],
  },
  'mua-lan': {
    prompt: COMMON + ' The flag from the Đông Hồ "Múa lân" print, the red "clear the way" banner: a deep vermilion-red '
      + 'cloth forms the outer margin; inside it a large plain ivory panel with a deep-green border and a thin red '
      + 'line fills the central 70%. On the red margin only: green flame-shaped serrated edging like tongues of fire, '
      + 'faint white cloud scrolls, and a few scattered pink and white festival petals.',
    crops: [{ left: 680, top: 800, width: 260, height: 230 }, { left: 920, top: 250, width: 260, height: 360 }],
  },
};
const MODELS = {
  banana: { endpoint: 'fal-ai/nano-banana-pro/edit', input: (prompt, image_urls, n) => ({
    prompt, image_urls, num_images: n, aspect_ratio: '16:9', resolution: '2K', output_format: 'png' }) },
  seedream: { endpoint: 'bytedance/seedream/v5/pro/edit', input: (prompt, image_urls, n) => ({
    prompt, image_urls, num_images: n, image_size: { width: 2560, height: 1440 }, output_format: 'png' }) },
};

async function fal(url, init = {}) {
  const res = await fetch(url, { ...init, headers: {
    Authorization: 'Key ' + process.env.FAL_KEY, 'Content-Type': 'application/json', ...init.headers } });
  const text = await res.text();
  if (!res.ok) throw Error(`${res.status} ${url}\n${text}`);
  return JSON.parse(text);
}

async function generate(modelName, art, count) {
  const model = MODELS[modelName], flag = FLAGS[art];
  const images = await Promise.all(flag.crops.map(async crop => 'data:image/png;base64,' + (await sharp(
    path.join(ROOT, 'public/brand', `dong-ho-${art}-v2.webp`)).extract(crop)
    .resize({ width: crop.width * 4, kernel: 'lanczos3' }).png().toBuffer()).toString('base64')));
  const job = await fal('https://queue.fal.run/' + model.endpoint,
    { method: 'POST', body: JSON.stringify(model.input(flag.prompt, images, count)) });
  const label = `${art} ${modelName}`;
  console.log(`${label}: queued ${job.request_id}`);
  for (let status = ''; status !== 'COMPLETED';) {
    await new Promise(r => setTimeout(r, 3000));
    const s = await fal(job.status_url);
    if (s.status !== status) console.log(`${label}: ${s.status}`);
    status = s.status;
    if (status === 'FAILED' || s.error) throw Error(`${label}: ${JSON.stringify(s)}`);
  }
  const result = await fal(job.response_url);
  fs.mkdirSync(TAKES, { recursive: true });
  for (const [i, image] of result.images.entries()) {
    const res = await fetch(image.url);
    const file = path.join(TAKES, `flag-${art}-${modelName}-${Date.now()}-${i + 1}.png`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    console.log(`${label}: saved ${path.relative(ROOT, file)} (${image.width}x${image.height})`);
  }
}

const [modelName, only, count = '1'] = process.argv.slice(2);
if (!MODELS[modelName] || (only && !FLAGS[only])) {
  console.error('Usage: node tools/ai-folk-flags.cjs <' + Object.keys(MODELS).join('|') + '> [art] [count]');
  process.exit(1);
}
if (!process.env.FAL_KEY) { console.error('Set FAL_KEY in the environment first.'); process.exit(1); }
Promise.allSettled((only ? [only] : Object.keys(FLAGS)).map(art => generate(modelName, art, Number(count))))
  .then(results => results.forEach(r => {
    if (r.status === 'rejected') { console.error(r.reason.message); process.exitCode = 1; }
  }));
