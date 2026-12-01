/**
 * AI films for the group-round show: Pháo Hoa Đêm Xuân → Đông Hồ print → flag laid flat.
 * Every clip is pinned by its first and last frame, so consecutive clips meet on identical frames.
 *
 *   FAL_KEY must be set in the environment. Results land in tools/folk-takes/ (git-ignored).
 *   node tools/ai-folk-show.cjs wide   <art>                    extend the print to 16:9 → wide-<art>-<t>.png
 *   node tools/ai-folk-show.cjs clean  <art>                    erase panel/frame lines from wide-<art>.png
 *   node tools/ai-folk-show.cjs bridge <female|male> <art> [720p|1080p]
 *        start: last frame of effect3-<gender> (folk-takes/handoff-effect3-<gender>.png), end: folk-takes/wide-<art>.png
 *   node tools/ai-folk-show.cjs audio  <clip.mp4>               synced sound design for a clip (MMAudio v2)
 * <art> is ruoc-rong or mua-lan.
 */
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const TAKES = path.join(__dirname, 'folk-takes');
const take = (name) => path.join(TAKES, name);

const WIDE = 'Extend this Vietnamese Đông Hồ woodblock print into a wide 16:9 landscape spring-festival scene. Keep the '
  + 'original print\'s figures, creature, banners, lanterns and title plaque exactly as they are in the centre, and '
  + 'continue the same procession to the left and right: more villagers walking in the parade, flag bearers, drummers '
  + 'and gong players, children running, falling petals. Use exactly the same flat printed colours, thick black '
  + 'woodcut outlines and coarse paper grain so the extension is seamless. One single continuous scene: no panel '
  + 'dividers, no vertical lines, no border or frame lines anywhere. No new text or Chinese characters.';
const CLEAN = 'Remove every long straight black ruled line from this Đông Hồ woodblock print: the two vertical divider '
  + 'lines and the horizontal frame lines along the top and bottom. Fill where they were with the same orange paper '
  + 'grain, and complete any figure, flag or dragon part they crossed so it looks naturally printed. Keep everything '
  + 'else exactly identical: every figure, colour, position, the title plaque and its characters. It must read as one '
  + 'single continuous scene with no panels and no border.';
// The spark is the thread between the two worlds: its trail repaints the anime town as the print (no flash, no cut),
// and it lands as the round pearl on the pole at the centre of the print.
const BRIDGE = 'One continuous shot that starts exactly on this frame. Stillness before the throw: the character slowly '
  + 'draws back the glowing blue firework spark, then hurls it down toward the lantern-lit festival town in a big, '
  + 'decisive arm swing, body leaning over the roof edge, sleeves and ribbons whipping. The camera follows the spark '
  + 'down. The spark acts like a calligraphy brush: wherever its bright trail passes, the 3D anime town is redrawn as '
  + 'a flat Vietnamese Đông Hồ woodblock print — thick black woodcut outlines are drawn first, then flat red, green and '
  + 'ivory pigment floods in, then warm paper grain appears — the change visibly spreading outward from the trail '
  + 'across the whole frame until nothing 3D is left. No flash, no white-out, no cut. The spark lands on the pole at '
  + 'the centre and becomes the round printed pearl the dragon chases, and the shot settles exactly on the final print.';
const SOUND = 'Tense lottery-draw sound design synced to the picture: near silence with a single slow heartbeat, a sharp '
  + 'whoosh as the spark is thrown, a bright magical brush-stroke shimmer following the falling spark, slow heavy '
  + 'Vietnamese festival barrel drum beats that start to build, and one big deep drum hit as the spark lands.';
// The lottery spin: the pearl spins like a draw drum, the dragon circles faster, snaps it, then the flag dive.
const SPIN_STYLE = 'One continuous shot that starts exactly on this frame of a living Vietnamese Đông Hồ woodblock print. '
  + 'The flat printed colours, thick black woodcut outlines and paper grain never change; nothing becomes 3D. ';
const SPIN = {
  'ruoc-rong': SPIN_STYLE + '0–4s: the glowing pearl on the pole at the centre starts to spin like a lottery draw drum, '
    + 'slowly at first, then faster and faster, throwing off small sparks. The dragon wakes and circles the spinning '
    + 'pearl, its scaly body coiling around it in ever tighter, faster loops. The whole crowd is alive the entire time: '
    + 'the drummers beat harder and faster, every villager keeps walking, stepping and bouncing in the procession, the '
    + 'children run and jump, the cymbal players clash, banners and lanterns sway with growing excitement.4–4.5s: the dragon snaps '
    + 'its jaws shut on the pearl and everything holds still. 4.5–5.5s: the man in the red coat just right of the '
    + 'dragon lifts the ivory flag with the green scalloped border and whips it toward the camera in one huge sweep. '
    + '5.5–7s: the camera dives straight into the billowing cloth until it fills the screen, and the cloth settles '
    + 'perfectly flat, seen from directly above, exactly matching the final frame.',
};
const SOUNDS = {
  bridge: SOUND,
  spin: 'Lottery draw suspense synced to the picture: a Vietnamese festival drum roll that starts slow and accelerates '
    + 'faster and faster with rattling small cymbals and a rising tension riser, an abrupt stop into silence, then a '
    + 'huge whoosh and snap of a cloth flag swept toward the camera and a deep rushing wind as the camera dives in.',
};
const SOUND_AVOID ='speech, singing, vocals, lyrics, music melody, explosion, distortion, static';

async function dataUri(file, width) {
  const jpeg = await sharp(file).resize({ width, withoutEnlargement: true }).flatten({ background: '#ffffff' })
    .jpeg({ quality: 92 }).toBuffer();
  return 'data:image/jpeg;base64,' + jpeg.toString('base64');
}

async function fal(url, init = {}) {
  const res = await fetch(url, { ...init, headers: {
    Authorization: 'Key ' + process.env.FAL_KEY, 'Content-Type': 'application/json', ...init.headers } });
  const text = await res.text();
  if (!res.ok) throw Error(`${res.status} ${url}\n${text}`);
  return JSON.parse(text);
}

async function run(endpoint, input, label) {
  const job = await fal('https://queue.fal.run/' + endpoint, { method: 'POST', body: JSON.stringify(input) });
  console.log(`${label}: queued ${job.request_id}`);
  for (let status = ''; status !== 'COMPLETED';) {
    await new Promise(r => setTimeout(r, 4000));
    const s = await fal(job.status_url);
    if (s.status !== status) console.log(`${label}: ${s.status}`);
    status = s.status;
    if (status === 'FAILED' || s.error) throw Error(`${label}: ${JSON.stringify(s)}`);
  }
  return fal(job.response_url);
}

async function save(url, name) {
  const res = await fetch(url);
  if (!res.ok) throw Error(`download ${res.status} ${url}`);
  fs.mkdirSync(TAKES, { recursive: true });
  fs.writeFileSync(take(name), Buffer.from(await res.arrayBuffer()));
  console.log('saved ' + path.relative(ROOT, take(name)));
}

const ARTS = ['ruoc-rong', 'mua-lan'], GENDERS = ['female', 'male'];
const [stage, a, b, c] = process.argv.slice(2);
(async () => {
  if (!process.env.FAL_KEY) throw Error('Set FAL_KEY in the environment first.');
  if ((stage === 'wide' || stage === 'clean') && ARTS.includes(a)) {
    const source = stage === 'wide' ? path.join(ROOT, 'public/brand', `dong-ho-${a}-v2.webp`) : take(`wide-${a}.png`);
    const out = await run('fal-ai/nano-banana-pro/edit', { prompt: stage === 'wide' ? WIDE : CLEAN,
      image_urls: [await dataUri(source, stage === 'wide' ? 1200 : 2752)], num_images: 1,
      aspect_ratio: '16:9', resolution: '2K', output_format: 'png' }, `${stage} ${a}`);
    await save(out.images[0].url, `${stage}-${a}-${Date.now()}.png`);
  } else if (stage === 'bridge' && GENDERS.includes(a) && ARTS.includes(b)) {
    const start = await dataUri(take(`handoff-effect3-${a}.png`), 1920);
    const end = await dataUri(take(`wide-${b}.png`), 1920);
    const resolution = c || '720p';
    const out = await run('kling/v4/image-to-video', { prompt: BRIDGE, start_image_url: start, end_image_url: end,
      duration: 5, resolution }, `bridge ${a} → ${b}`);
    await save(out.video.url, `bridge-${a}-${b}-${resolution}-${Date.now()}.mp4`);
  } else if (stage === 'spin' && ARTS.includes(a)) {
    // Starts on the bridge's real last frame, ends on the flag laid flat (the winner table's background).
    const start = await dataUri(take(`after-bridge-${a}.png`), 1920);
    const end = await dataUri(take(`flag-${a}.png`), 1920);
    const resolution = b || '720p';
    const out = await run('kling/v4/image-to-video', { prompt: SPIN[a], start_image_url: start, end_image_url: end,
      duration: 7, resolution }, `spin ${a}`);
    await save(out.video.url, `spin-${a}-${resolution}-${Date.now()}.mp4`);
  } else if (stage === 'audio' && a && fs.existsSync(a) && SOUNDS[b || 'bridge']) {
    // MMAudio only needs the picture: send a small proxy of the clip.
    const video = 'data:video/mp4;base64,' + fs.readFileSync(a).toString('base64');
    const out = await run('fal-ai/mmaudio-v2', { video_url: video, prompt: SOUNDS[b || 'bridge'],
      negative_prompt: SOUND_AVOID, num_steps: 25, cfg_strength: 4.5, duration: Number(c || 5) },
      `audio ${path.basename(a)}`);
    const url = out.video?.url || out.audio?.url;
    if (!url) throw Error('audio: no file in ' + JSON.stringify(out));
    await save(url, `sound-${path.basename(a, '.mp4')}-${Date.now()}${out.video ? '.mp4' : '.wav'}`);
  } else {
    throw Error('Usage: see the header of tools/ai-folk-show.cjs');
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
