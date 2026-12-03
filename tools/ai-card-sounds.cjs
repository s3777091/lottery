/**
 * Sound for the live winner-card reveals (Hỏa Hổ, Thủy Dương, Ngọc Kê): one track per card, every sound placed on
 * the beat of the card's own animation (TIGER_REVEAL, WATER_REVEAL, ROOSTER_REVEAL, read from the engine sources).
 *
 *   FAL_KEY must be set in the environment. Generated takes land in tools/folk-takes/sfx/ (git-ignored).
 *   node tools/ai-card-sounds.cjs gen <tiger|water|rooster|all> [cue ...] [--force]   generate missing takes (ElevenLabs SFX v2)
 *   node tools/ai-card-sounds.cjs mix <tiger|water|rooster|all>                       place the takes → public/brand/sfx-<card>-reveal-v<N>.wav
 *
 * A cue lands its sound's onset at `at` (seconds since the card arrived), or with `end`, its sound's tail there
 * (an inhale or a riser that must stop exactly on the hit). `len` caps the sound; it fades out over `fade`.
 * `file` uses a recording from public/brand instead of a generated take.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const TAKES = path.join(__dirname, 'folk-takes', 'sfx');
const RATE = 44100;

function reveal(file, name) {
  const src = fs.readFileSync(path.join(ROOT, 'src/engine', file), 'utf8');
  const m = src.match(new RegExp(`export const ${name} = (\\{[\\s\\S]*?\\});`));
  if (!m) throw Error(`${name} not found in ${file}`);
  return Function(`return ${m[1]}`)();
}

// Prompts are for single, dry, close sounds: the mix does the timing, so each take should start on its hit.
const CARDS = {
  // The tiger's eye lights, it fakes a roar and only coughs smoke, holds, draws breath, then roars fire across the
  // card; the fire brands the name on, and the hot metal cools and smokes.
  tiger: { R: reveal('tiger-card.js', 'TIGER_REVEAL'), version: 2, length: 10.6, cues: [
    { id: 'drone', at: () => .05, len: 4.8, fade: .5, gain: .55, prompt: 'Dark ominous cinematic tension drone, deep sub bass rumble slowly swelling louder and louder, menacing, suspenseful, building to a climax' },
    { id: 'growl', at: R => R.turn, len: 1.9, gain: .8, prompt: 'Low menacing tiger growl, deep throaty rumble, close up, quiet and threatening' },
    { id: 'eye', at: R => R.turn + .05, len: 1, gain: .35, prompt: 'Single bright metallic shimmer glint, magical eye lighting up, short sparkle ring' },
    { id: 'snarl', at: R => R.fake, len: .5, gain: .7, prompt: 'Short sharp tiger snarl, mouth opening, quick aggressive hiss' },
    { id: 'cough', at: R => R.cough, len: 1.4, gain: .85, prompt: 'Tiger aborted roar: a big cat\'s short low guttural huff from deep in the chest, rough animal grunt, then a small puff of fire and a hiss of smoke' },
    { id: 'heart', at: R => R.hold + .3, len: .6, gain: .7, prompt: 'Single deep heavy heartbeat thump, cinematic, very low' },
    { id: 'inhale', at: R => R.windup, end: R => R.roar, len: .58, gain: .85, prompt: 'Big tiger sharply drawing a deep rasping breath through its nose before a roar, big cat snort, animal breathing, rising' },
    { id: 'roar', at: R => R.roar, len: 2.2, gain: 1, prompt: 'Massive ferocious tiger roar, loud, aggressive, terrifying, cinematic, close up' },
    { id: 'blast', at: R => R.roar, len: 2.4, gain: .95, prompt: 'Powerful flamethrower fire blast, dragon breathing a huge jet of roaring flame, intense whoosh of burning fire' },
    { id: 'boom', at: R => R.roar, len: 1.8, gain: .75, prompt: 'Deep cinematic boom impact with sub bass drop, huge hit' },
    { id: 'crackle', at: R => R.roar + .6, len: 4.2, fade: 1.6, gain: .45, prompt: 'Crackling burning fire, embers popping and sizzling, flames dying down' },
    { id: 'brand', at: R => R.name - .25, len: 2, gain: .75, prompt: 'Red hot iron branding sizzle, loud hiss of searing metal and steam' },
    { id: 'reveal', at: R => R.name, len: 2.4, gain: .8, prompt: 'Triumphant shimmering reveal hit, bright golden magical impact with sparkling tail, cinematic' },
    { id: 'cool', at: R => R.calm, len: 3, fade: 1.2, gain: .35, prompt: 'Hot metal cooling down, ticking and creaking, soft hiss of smoke' },
  ] },
  // Light streams into the goat's eye, a tear falls and strikes the pond, the water freezes over, two blows crack
  // the ice, it shatters, and the name starts to surface. How long the name takes depends on the first name (it is
  // spelled out letter by letter), so the track stops there and the rest are shots the card places itself:
  // a plink for each letter of the first name, and the bubbles that build into the chime as the whole name lands.
  // v3: a cold drone builds from the first light to the shatter, each blow lands with a thud, crystals rain after the
  // shatter; each letter is a glass-bell note (the card raises it up a scale), and the name lands on a harp chime.
  water: { R: reveal('water-ice.js', 'WATER_REVEAL'), version: 3, length: 6.2, shots: {
    letter: { version: 2, length: 1.4, cues: [
      { id: 'letter', take: 'bell', at: () => 0, len: 1.3, fade: .5, gain: .6 },
    ] },
    name: { version: 2, length: 3.4, cues: [
      { id: 'letters', at: () => 0, len: 1.3, fade: .3, gain: .4 },
      { id: 'reveal', take: 'chime', at: () => 1.3, len: 2, fade: .7, gain: .85 },
    ] },
  }, cues: [
    { id: 'cold', at: () => .05, end: R => R.shatter, len: 3.73, swell: 16, gain: .45, prompt: 'Cold dark icy underwater drone, steady sustained eerie low tone, deep and ominous' },
    ...[0, 1].map(i => ({ id: 'thud', at: R => R.hits[i], len: .8, gain: .6, prompt: 'Single deep heavy sub bass thump impact, short, muffled' })),
    { id: 'crystals', at: R => R.shatter + .25, len: 2, fade: .8, gain: .35, prompt: 'Shower of tiny ice crystals tinkling and falling, glittering glassy chimes' },
    { id: 'bell', at: () => NaN, shot: true, len: 1.3, prompt: 'Single soft pure crystal glass bell note, gentle magical water droplet ping, clean, one note' },
    { id: 'chime', at: () => NaN, shot: true, len: 2, prompt: 'Bright magical crystal chime reveal, shimmering harp glissando up and sparkle with a gentle water splash' },
    { id: 'gather', at: () => .02, len: .9, gain: .45, prompt: 'Magical glistening shimmer of light gathering, ethereal sparkling crystal chimes rising quickly' },
    { id: 'fall', at: () => .72, end: R => R.freeze, len: .38, gain: .4, prompt: 'Single water drop falling through the air, quick soft descending magical whistle' },
    { id: 'drop', at: R => R.freeze, len: 1.1, gain: .85, prompt: 'Single clear water droplet falling into a still pond, resonant plink with a soft echo' },
    { id: 'freeze', at: R => R.freeze + .04, len: 1.6, fade: .5, gain: .9, prompt: 'Water rapidly freezing solid, crystalline ice crackling and spreading fast, frost forming, sharp icy crunch' },
    { id: 'tension', at: R => R.frozen, len: 1.82, fade: .3, gain: .45, prompt: 'Frozen lake ice groaning under pressure, deep tense creaking, ominous low rumble building' },
    { id: 'crack1', at: R => R.hits[0], len: .9, gain: .9, prompt: 'One hard sharp crack of thick lake ice splitting, single loud snap' },
    { id: 'crack2', at: R => R.hits[1], len: 1.1, gain: 1, prompt: 'Loud deep crack of a frozen lake splitting wide open, single powerful snap with a creak' },
    { id: 'riser', at: R => R.hits[1] + .2, end: R => R.shatter, len: .7, gain: .45, prompt: 'Short fast reverse whoosh riser sucking in, tension before an impact' },
    { id: 'shatter', at: R => R.shatter, len: 2.2, gain: 1, prompt: 'Huge sheet of ice shattering into pieces, explosive breaking of glass-like ice, shards scattering, cinematic' },
    { id: 'boom', at: R => R.shatter, len: 1.6, gain: .65, prompt: 'Deep cinematic boom impact with sub bass drop, icy reverb' },
    { id: 'splash', at: R => R.shatter + .3, len: 1.6, fade: .7, gain: .45, prompt: 'Broken ice plates sliding and splashing into water, gentle clinking of ice' },
    { id: 'rise', at: R => R.rise, len: 2.08, fade: .4, gain: .5, prompt: 'Magical underwater bubbles rising up, deep watery shimmer swelling upward' },
    // only placed in the shots
    { id: 'letters', at: () => NaN, shot: true, prompt: 'Soft magical water bubbles popping one after another, gentle rising crystal plinks, building anticipation' },
    { id: 'reveal', at: () => NaN, shot: true, prompt: 'Bright magical crystal chime reveal with a gentle water splash, shimmering sparkle' },
  ] },
  // The rooster pecks three grains, a weak first crow lifts the sun only to a peek before it slips back, a breath and
  // the full crow raise it; it glints, rises, and its beam writes the name.
  // v2: the weak crow cracks and a slide whistle drops the sun; a drum roll and the breath build to a full-length
  // crow with a gong; birds wake as the sun rises, and the name rings out longer.
  rooster: { R: reveal('rooster-card.js', 'ROOSTER_REVEAL'), version: 2, length: 11.4, cues: [
    { id: 'dawn', at: () => 0, len: 9.8, fade: 1.2, gain: .18 },
    { id: 'flute', at: () => .1, len: 2.8, fade: 1, gain: .32, prompt: 'Solo Vietnamese bamboo flute playing a short gentle airy pentatonic morning phrase, peaceful countryside, soft' },
    { id: 'hush', at: R => R.dip, end: R => R.crow2, len: 1.62, swell: 18, gain: .4, prompt: 'Warm low cinematic strings drone, steady sustained chord, soft, no melody' },
    ...[0, 1, 2].map(i => ({ id: 'peck', take: 'peck' + (i % 2), at: R => R.pecks[i], len: .3, gain: .75, prompt: 'Single short beak peck on hard ground, tiny dry tap' })),
    { id: 'squawk', at: R => R.crow1, len: .7, fade: .2, gain: .85, prompt: 'A rooster tries to crow but its voice cracks into a short weak croaky squawk, funny, close up' },
    { id: 'strain', at: R => R.peek - .3, len: .8, gain: .3 },
    { id: 'slide', at: R => R.dip, len: .65, fade: .2, gain: .5, prompt: 'Comedic slide whistle sliding down, deflating, a failed attempt, cartoon' },
    { id: 'inhale', file: 'rooster-inhale.wav', at: R => R.windup, end: R => R.crow2, len: 1, gain: .7 },
    { id: 'roll', at: R => R.windup - .3, end: R => R.crow2, climax: true, fade: .03, len: 1.1, gain: .6, prompt: 'Big barrel drum roll crescendo, starting soft and getting louder and faster until the very end, festival drum, building up' },
    { id: 'riser', at: R => R.windup - .5, end: R => R.crow2, len: 1.3, gain: .35 },
    { id: 'crow', at: R => R.crow2, skip: .19, len: 2.1, fade: .5, gain: 1, prompt: 'Loud proud rooster crowing a full long cock-a-doodle-doo at sunrise, powerful and clear, close up, outdoors' },
    { id: 'boom', at: R => R.crow2, len: 1.6, gain: .5 },
    { id: 'gong', at: R => R.crow2 + .02, len: 3.4, fade: 1.4, gain: .5, prompt: 'Big bronze Asian gong struck once, deep warm shimmering resonance' },
    { id: 'glint', at: R => R.glint, len: .7, gain: .5 },
    { id: 'sunrise', at: R => R.sunrise, len: 2.3, gain: .45 },
    { id: 'birds', at: R => R.sunrise, len: 4.6, fade: 1.6, gain: .3, prompt: 'Cheerful morning songbirds chirping and singing, bright sunny countryside, no rooster' },
    { id: 'beam', at: R => R.beam, len: 1.4, gain: .5 },
    { id: 'ring', at: R => R.name, len: 2.6, fade: 1, gain: 1, prompt: 'Triumphant golden reveal hit: bright bells, cymbal shimmer and a long sparkling magical tail, festive, cinematic' },
  ] },
};

const takeFile = (card, cue) => path.join(TAKES, card, (cue.take || cue.id) + '.wav');

/* ---------- WAV ---------- */
function readWav(file) {
  const b = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  let rate = RATE, ch = 1, bits = 16;
  for (let o = 12; o + 8 <= b.length;) {
    const id = b.toString('ascii', o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') { ch = b.readUInt16LE(o + 10); rate = b.readUInt32LE(o + 12); bits = b.readUInt16LE(o + 22); }
    if (id === 'data') {
      if (bits !== 16) throw Error(`${file}: ${bits}-bit WAV`);
      const all = s16(b.subarray(o + 8, o + 8 + size)), data = new Float32Array(all.length / ch);
      for (let i = 0; i < data.length; i++) { let s = 0; for (let c = 0; c < ch; c++) s += all[i * ch + c]; data[i] = s / ch; }
      return { rate, data };
    }
    o += 8 + size + (size & 1);
  }
  throw Error(`${file}: no data`);
}
function s16(buf) {
  const out = new Float32Array(buf.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = buf.readInt16LE(i * 2) / 32768;
  return out;
}
function writeWav(file, data) {
  const b = Buffer.alloc(44 + data.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36);
  b.writeUInt32LE(data.length * 2, 40);
  for (let i = 0; i < data.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i])) * 32767), 44 + i * 2);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, b);
}
function resample({ rate, data }) {
  if (rate === RATE) return data;
  const out = new Float32Array(Math.floor(data.length * RATE / rate));
  for (let i = 0; i < out.length; i++) {
    const x = i * rate / RATE, j = Math.floor(x), f = x - j;
    out[i] = data[j] * (1 - f) + (data[j + 1] ?? 0) * f;
  }
  return out;
}

/* ---------- shaping ---------- */
// Envelope over 5 ms windows; the onset is the first window within 30 dB of the take's loudest.
function bounds(data) {
  const win = Math.round(RATE * .005), env = [];
  for (let i = 0; i < data.length; i += win) {
    let s = 0; for (let j = i; j < Math.min(data.length, i + win); j++) s += data[j] * data[j];
    env.push(Math.sqrt(s / win));
  }
  const peak = Math.max(...env), floor = peak * .0316;
  const first = env.findIndex(v => v > floor);
  let last = env.length - 1; while (last > first && env[last] < floor * .3) last--;
  return { start: Math.max(0, first - 1) * win, end: Math.min(data.length, (last + 1) * win), peak };
}
function shape(data, cue, R) {
  // A swell aligned by its tail starts quietly on purpose: only trim its end.
  const { start, end } = bounds(data);
  // skip: seconds to drop after the onset (a take that opens with a stray sound before its hit)
  let take = data.subarray(cue.end ? 0 : start + Math.round((cue.skip ?? 0) * RATE), end);
  // climax: stop on the take's loudest moment, so a roll aligned by its tail hits hardest on the beat
  if (cue.climax) {
    const win = Math.round(RATE * .02);
    let best = 0, at = 0;
    for (let i = 0; i + win <= take.length; i += win) {
      let s = 0; for (let j = i; j < i + win; j++) s += take[j] * take[j];
      if (s > best) { best = s; at = i + win; }
    }
    take = take.subarray(0, at);
  }
  const len = Math.round((cue.len ?? 30) * RATE);
  // Aligned by its tail: keep the end and lose the start if the take is longer than the gap.
  if (cue.end) {
    const room = Math.round((cue.end(R) - cue.at(R)) * RATE);
    if (take.length > room) take = take.subarray(take.length - room);
  } else if (take.length > len) take = take.subarray(0, len);
  let peak = 0; for (const v of take) peak = Math.max(peak, Math.abs(v));
  const out = new Float32Array(take.length), gain = (cue.gain ?? 1) / (peak || 1);
  const fadeIn = Math.round(RATE * (cue.end ? .08 : .004)), fadeOut = Math.round(RATE * (cue.fade ?? .12));
  for (let i = 0; i < take.length; i++) {
    const a = Math.min(1, i / fadeIn), z = Math.min(1, (take.length - i) / fadeOut);
    // swell: dB the sound climbs over its length (a steady drone made into a build)
    const s = cue.swell ? 10 ** (-cue.swell * (1 - i / take.length) / 20) : 1;
    out[i] = take[i] * gain * a * s * Math.sqrt(z);
  }
  const at = cue.end ? cue.end(R) - out.length / RATE : cue.at(R);
  return { at, data: out };
}

/* ---------- fal ---------- */
async function fal(url, init = {}) {
  const res = await fetch(url, { ...init, headers: {
    Authorization: 'Key ' + process.env.FAL_KEY, 'Content-Type': 'application/json', ...init.headers } });
  const text = await res.text();
  if (!res.ok) throw Error(`${res.status} ${url}\n${text}`);
  return JSON.parse(text);
}
async function run(endpoint, input, label) {
  const job = await fal('https://queue.fal.run/' + endpoint, { method: 'POST', body: JSON.stringify(input) });
  for (let status = ''; status !== 'COMPLETED';) {
    await new Promise(r => setTimeout(r, 1500));
    const s = await fal(job.status_url);
    status = s.status;
    if (status === 'FAILED' || s.error) throw Error(`${label}: ${JSON.stringify(s)}`);
  }
  return fal(job.response_url);
}
async function generate(card, cue) {
  const len = cue.len;
  const out = await run('fal-ai/elevenlabs/sound-effects/v2', {
    text: cue.prompt, duration_seconds: Math.max(.5, Math.min(22, Math.ceil((len + .4) * 10) / 10)),
    prompt_influence: .55, output_format: 'pcm_44100',
  }, `${card}/${cue.id}`);
  const url = out.audio?.url || out.audio_file?.url || out.url;
  if (!url) throw Error(`${card}/${cue.id}: no audio in ${JSON.stringify(out)}`);
  const res = await fetch(url);
  if (!res.ok) throw Error(`download ${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // pcm_44100 comes back as a 16-bit stereo WAV: keep it as mono.
  if (buf.toString('ascii', 0, 4) !== 'RIFF') throw Error(`${card}/${cue.id}: not a WAV file`);
  const file = takeFile(card, cue);
  writeWav(file, resample(readWav(buf)));
  console.log(`${card}/${cue.take || cue.id}: ${path.relative(ROOT, file)}`);
}

function place(card, R, length, cues) {
  const out = new Float64Array(Math.round(length * RATE));
  for (const cue of cues) {
    if (cue.shot) continue;
    const file = cue.file ? path.join(ROOT, 'public/brand', cue.file) : takeFile(card, cue);
    if (!fs.existsSync(file)) throw Error(`${card}/${cue.id}: missing ${path.relative(ROOT, file)} (run gen first)`);
    const { at, data } = shape(resample(readWav(file)), cue, R);
    const o = Math.round(at * RATE);
    for (let i = 0; i < data.length && o + i < out.length; i++) if (o + i >= 0) out[o + i] += data[i];
    console.log(`  ${cue.id.padEnd(8)} ${at.toFixed(2)}s → ${(at + data.length / RATE).toFixed(2)}s`);
  }
  return out;
}
function mix(card) {
  const { R, length, cues, shots = {} } = CARDS[card];
  const out = place(card, R, length, cues);
  // Soft-limit the sum, then bring its peak to -1 dBFS. The shots go through the same curve, so they sit at the
  // track's level.
  let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v));
  const drive = 1.6, norm = Math.tanh(drive), limit = v => Math.tanh(drive * v / peak) / norm;
  let p2 = 0; for (const v of out) p2 = Math.max(p2, Math.abs(limit(v)));
  const finish = data => Float32Array.from(data, v => limit(v) * .89 / p2);
  const file = path.join(ROOT, 'public/brand', `sfx-${card}-reveal-v${CARDS[card].version ?? 1}.wav`);
  writeWav(file, finish(out));
  console.log(`${card}: ${path.relative(ROOT, file)} (${length}s)`);
  for (const [id, shot] of Object.entries(shots)) {
    // a shot's cues name their take by id, or borrow the track's (take)
    const cues = shot.cues.map(cue => ({ ...cue, prompt: undefined }));
    const shotFile = path.join(ROOT, 'public/brand', `sfx-${card}-${id}-v${shot.version ?? 1}.wav`);
    writeWav(shotFile, finish(place(card, R, shot.length, cues)));
    console.log(`${card}/${id}: ${path.relative(ROOT, shotFile)} (${shot.length}s)`);
  }
}

const args = process.argv.slice(2), force = args.includes('--force');
const [stage, which, ...only] = args.filter(a => a !== '--force');
const cards = which === 'all' ? Object.keys(CARDS) : [which];
(async () => {
  if (!['gen', 'mix'].includes(stage) || !cards.every(c => CARDS[c])) throw Error('Usage: see the header of tools/ai-card-sounds.cjs');
  if (stage === 'mix') { cards.forEach(mix); return; }
  if (!process.env.FAL_KEY) throw Error('Set FAL_KEY in the environment first.');
  const jobs = [], seen = new Set();
  for (const card of cards) for (const cue of CARDS[card].cues) {
    const key = card + '/' + (cue.take || cue.id);
    if (cue.file || seen.has(key) || (only.length && !only.includes(cue.id) && !only.includes(cue.take))) continue;
    seen.add(key);
    if (!force && fs.existsSync(takeFile(card, cue))) continue;
    jobs.push(() => generate(card, cue));
  }
  // A few at a time.
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await queue.shift()(); }));
  console.log(`${jobs.length} take(s) generated`);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
