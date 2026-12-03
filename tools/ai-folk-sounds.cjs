/**
 * Sound for the group round (the Rước rồng flag): a Tết lion-dance drum bed that loops while the names fly onto the
 * board, the firework whistle and burst for each name, and the finale when the last one lands. Kept in stereo, so the
 * festival sounds wide.
 *
 *   FAL_KEY must be set in the environment. Generated takes land in tools/folk-takes/sfx/folk/ (git-ignored).
 *   node tools/ai-folk-sounds.cjs gen [take ...] [--force]   generate missing takes (ElevenLabs SFX v2)
 *   node tools/ai-folk-sounds.cjs mix                        build the files in public/brand
 *
 * Each sound is a list of layers: a take placed `at` seconds in (or with `end`, its tail there), cut to `len`,
 * faded over `fade`, at `gain` relative to its own peak.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const TAKES = path.join(__dirname, 'folk-takes', 'sfx', 'folk');
const RATE = 44100;

const TAKE_PROMPTS = {
  drums: { loop: true, duration: 12, prompt: 'Vietnamese lion dance drum and cymbal rhythm, fast steady continuous festive beat at a constant tempo, loud energetic barrel drum pattern with clashing cymbals and gong, Tet street parade, seamless loop' },
  whistle: { duration: 1.2, prompt: 'Single firework rocket launching with a rising whistle, whooshing up into the sky' },
  burst: { duration: 2.8, prompt: 'Big firework shell exploding in the night sky with a deep boom, followed by crackling glittering sparkles, echoing wide across the city' },
  crackle: { duration: 2.6, prompt: 'Firework crackle tail, many small sparkling pops and fizzles fading out, wide stereo' },
  gong: { duration: 4.5, prompt: 'Big bronze Asian gong struck once very hard, deep powerful shimmering resonance' },
  hits: { duration: 1.6, prompt: 'Three loud festival barrel drum hits in a quick triplet, the last one with a cymbal crash, Vietnamese lion dance ending' },
  crackers: { duration: 4.5, prompt: 'Long string of Vietnamese Tết firecrackers popping rapidly, loud festive crackling, celebration' },
};

const SOUNDS = {
  // The bed that loops under the whole round: used whole (the best of several takes by steadiness of the beat), with
  // its first moments crossfaded into its end so the seam does not click.
  'folk-drums-v1.wav': { length: null, layers: [{ take: 'drums', at: 0, gain: .95 }] },
  // The rocket flies for 0.66 s (the name's flight replays it slower): the whistle fills the flight.
  'fireworks-launch-v2.wav': { length: .66, layers: [{ take: 'whistle', at: 0, len: .66, fade: .1, gain: .8 }] },
  // The take opens with its own launch hiss: start at the burst.
  'fireworks-burst-v2.wav': { length: 2.6, layers: [
    { take: 'burst', at: 0, skip: .45, len: 2.5, fade: .9, gain: 1 },
    { take: 'crackle', at: .35, len: 2.2, fade: 1, gain: .45 },
  ] },
  // When the last name lands: the drums close on three quickening hits, the gong rings out over a string of
  // firecrackers.
  'folk-gong-v2.wav': { length: 5.4, layers: [
    { take: 'hits', at: 0, len: .5, fade: .2, gain: .6 },
    { take: 'hits', at: .2, len: .5, fade: .2, gain: .75 },
    { take: 'hits', at: .38, len: 1.5, fade: .5, gain: .95 },
    { take: 'gong', at: .4, len: 4.8, fade: 2, gain: .9 },
    { take: 'crackers', at: .5, len: 4.6, fade: 1.6, gain: .45 },
  ] },
};

/* ---------- WAV (stereo) ---------- */
function readWav(b) {
  let rate = RATE, ch = 1, bits = 16;
  for (let o = 12; o + 8 <= b.length;) {
    const id = b.toString('ascii', o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') { ch = b.readUInt16LE(o + 10); rate = b.readUInt32LE(o + 12); bits = b.readUInt16LE(o + 22); }
    if (id === 'data') {
      if (bits !== 16) throw Error(`${bits}-bit WAV`);
      const n = Math.floor(size / 2 / ch), L = new Float32Array(n), R = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        L[i] = b.readInt16LE(o + 8 + (i * ch) * 2) / 32768;
        R[i] = ch > 1 ? b.readInt16LE(o + 8 + (i * ch + 1) * 2) / 32768 : L[i];
      }
      return { rate, channels: [L, R] };
    }
    o += 8 + size + (size & 1);
  }
  throw Error('no data');
}
function resample({ rate, channels }) {
  if (rate === RATE) return channels;
  return channels.map(data => {
    const out = new Float32Array(Math.floor(data.length * RATE / rate));
    for (let i = 0; i < out.length; i++) {
      const x = i * rate / RATE, j = Math.floor(x), f = x - j;
      out[i] = data[j] * (1 - f) + (data[j + 1] ?? 0) * f;
    }
    return out;
  });
}
function writeWav(file, [L, R]) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36);
  b.writeUInt32LE(n * 4, 40);
  const s = v => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  for (let i = 0; i < n; i++) { b.writeInt16LE(s(L[i]), 44 + i * 4); b.writeInt16LE(s(R[i]), 46 + i * 4); }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, b);
}
const takeFile = take => path.join(TAKES, take + '.wav');
const loadTake = take => resample(readWav(fs.readFileSync(takeFile(take))));

/* ---------- mix ---------- */
// Onset: the first 5 ms window within 30 dB of the take's loudest.
function onset([L, R]) {
  const win = Math.round(RATE * .005), env = [];
  for (let i = 0; i < L.length; i += win) {
    let s = 0; for (let j = i; j < Math.min(L.length, i + win); j++) s += L[j] * L[j] + R[j] * R[j];
    env.push(Math.sqrt(s / win / 2));
  }
  const floor = Math.max(...env) * .0316;
  return Math.max(0, env.findIndex(v => v > floor) - 1) * win;
}
// skip: seconds to drop after the onset (a take that opens with a stray sound before its hit)
function layer(channels, { at, end, len, skip = 0, fade = .12, gain = 1 }) {
  let start = end === undefined ? onset(channels) + Math.round(skip * RATE) : 0, stop = channels[0].length;
  if (end !== undefined) start = Math.max(0, stop - Math.round((end - at) * RATE));
  else if (len) stop = Math.min(stop, start + Math.round(len * RATE));
  const parts = channels.map(c => c.subarray(start, stop));
  let peak = 0; for (const c of parts) for (const v of c) peak = Math.max(peak, Math.abs(v));
  const n = parts[0].length, fadeIn = Math.round(RATE * (end === undefined ? .004 : .08)), fadeOut = Math.round(RATE * fade);
  const out = parts.map(c => Float32Array.from(c, (v, i) =>
    v * gain / (peak || 1) * Math.min(1, i / fadeIn) * Math.sqrt(Math.min(1, (n - i) / fadeOut))));
  return { at: end === undefined ? at : end - n / RATE, out };
}
function mix() {
  for (const [name, { length, layers }] of Object.entries(SOUNDS)) {
    // A loop is kept whole and only levelled: the take's own seam is what makes it loop.
    if (length === null) {
      // The loop starts XF in; its first XF are blended into its last, so the end runs on into the start.
      const XF = Math.round(RATE * .03);
      const [L, R] = loadTake(layers[0].take).map(c => {
        const out = c.slice(XF);
        for (let i = 0; i < XF; i++) {
          const t = i / XF, k = out.length - XF + i;
          out[k] = out[k] * Math.cos(t * Math.PI / 2) + c[i] * Math.sin(t * Math.PI / 2);
        }
        return out;
      });
      let peak = 0; for (const c of [L, R]) for (const v of c) peak = Math.max(peak, Math.abs(v));
      const g = .89 * layers[0].gain / (peak || 1);
      writeWav(path.join(ROOT, 'public/brand', name), [L, R].map(c => c.map(v => v * g)));
      console.log(`${name}: ${(L.length / RATE).toFixed(2)}s loop`);
      continue;
    }
    const n = Math.round(length * RATE), sum = [new Float64Array(n), new Float64Array(n)];
    for (const { at, out } of layers.map(l => layer(loadTake(l.take), l))) {
      const o = Math.round(at * RATE);
      out.forEach((c, k) => { for (let i = 0; i < c.length && o + i < n; i++) if (o + i >= 0) sum[k][o + i] += c[i]; });
      console.log(`  ${name} ${at.toFixed(2)}s → ${(at + out[0].length / RATE).toFixed(2)}s`);
    }
    // Soft-limit the sum, then bring its peak to -1 dBFS.
    let peak = 0; for (const c of sum) for (const v of c) peak = Math.max(peak, Math.abs(v));
    const drive = 1.6, limit = v => Math.tanh(drive * v / (peak || 1)) / Math.tanh(drive);
    let p2 = 0; for (const c of sum) for (const v of c) p2 = Math.max(p2, Math.abs(limit(v)));
    writeWav(path.join(ROOT, 'public/brand', name), sum.map(c => Float32Array.from(c, v => limit(v) * .89 / (p2 || 1))));
    console.log(`${name}: ${length}s`);
  }
}

/* ---------- fal ---------- */
async function fal(url, init = {}) {
  const res = await fetch(url, { ...init, headers: {
    Authorization: 'Key ' + process.env.FAL_KEY, 'Content-Type': 'application/json', ...init.headers } });
  const text = await res.text();
  if (!res.ok) throw Error(`${res.status} ${url}\n${text}`);
  return JSON.parse(text);
}
async function generate(take) {
  const { prompt, duration, loop = false } = TAKE_PROMPTS[take];
  const job = await fal('https://queue.fal.run/fal-ai/elevenlabs/sound-effects/v2', { method: 'POST', body: JSON.stringify({
    text: prompt, duration_seconds: duration, loop, prompt_influence: .55, output_format: 'pcm_44100' }) });
  for (let status = ''; status !== 'COMPLETED';) {
    await new Promise(r => setTimeout(r, 1500));
    const s = await fal(job.status_url);
    status = s.status;
    if (status === 'FAILED' || s.error) throw Error(`${take}: ${JSON.stringify(s)}`);
  }
  const out = await fal(job.response_url);
  const url = out.audio?.url || out.audio_file?.url || out.url;
  if (!url) throw Error(`${take}: no audio in ${JSON.stringify(out)}`);
  const res = await fetch(url);
  if (!res.ok) throw Error(`download ${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.toString('ascii', 0, 4) !== 'RIFF') throw Error(`${take}: not a WAV file`);
  writeWav(takeFile(take), resample(readWav(buf)));
  console.log(`${take}: ${path.relative(ROOT, takeFile(take))}`);
}

const args = process.argv.slice(2), force = args.includes('--force');
const [stage, ...only] = args.filter(a => a !== '--force');
(async () => {
  if (stage === 'mix') { mix(); return; }
  if (stage !== 'gen') throw Error('Usage: see the header of tools/ai-folk-sounds.cjs');
  if (!process.env.FAL_KEY) throw Error('Set FAL_KEY in the environment first.');
  const takes = Object.keys(TAKE_PROMPTS).filter(t => (!only.length || only.includes(t)) && (force || !fs.existsSync(takeFile(t))));
  await Promise.all(takes.map(generate));
  console.log(`${takes.length} take(s) generated`);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
