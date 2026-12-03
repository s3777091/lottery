// Short festival sounds for the winner board on the flag.
import { brandUrl } from '@/lib/brand';

const FILES = {
  launch: '/brand/fireworks-launch-v2.wav',
  burst: '/brand/fireworks-burst-v2.wav',
  burn: '/brand/name-burn-v1.wav',
  // a Tết lion-dance drum bed that loops while the names fly onto the board (tools/ai-folk-sounds.cjs)
  drums: '/brand/folk-drums-v1.wav',
  gong: '/brand/folk-gong-v2.wav',
} as const;
type FolkSound = keyof typeof FILES;

export function prepareFolkSound(name: FolkSound, volume: number): HTMLAudioElement {
  const audio = new Audio(brandUrl(FILES[name]));
  audio.preload = 'auto';
  audio.volume = Math.max(0, Math.min(1, volume));
  return audio;
}

/** Plays a fresh copy, so hits that follow each other quickly overlap instead of cutting each other off. */
export function playFolkSound(name: FolkSound, volume: number): HTMLAudioElement {
  const audio = prepareFolkSound(name, volume);
  void audio.play().catch(() => {});
  return audio;
}

/* ---------- the name reel's ticks, made live so each one lands on the name it belongs to ---------- */
let audioContext: AudioContext | null = null;
let noise: AudioBuffer | null = null;
function context() {
  if (typeof window === 'undefined') return null;
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {});
    if (!noise) {
      noise = audioContext.createBuffer(1, Math.round(audioContext.sampleRate * .08), audioContext.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    }
    return audioContext;
  } catch { return null; }
}
// a struck tone that dies away
function tone(ac: AudioContext, at: number, type: OscillatorType, from: number, to: number, volume: number, decay: number) {
  const osc = ac.createOscillator(), gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + decay * .6);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + .003);
  gain.gain.exponentialRampToValueAtTime(.0001, at + decay);
  osc.connect(gain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + decay + .02);
}
// a burst of noise through a band-pass: the click of wood on wood
function knock(ac: AudioContext, at: number, freq: number, volume: number, decay: number) {
  const src = ac.createBufferSource(), band = ac.createBiquadFilter(), gain = ac.createGain();
  src.buffer = noise;
  band.type = 'bandpass'; band.frequency.value = freq; band.Q.value = 4;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(.0001, at + decay);
  src.connect(band).connect(gain).connect(ac.destination);
  src.start(at);
  src.stop(at + decay + .02);
}

/** One name passing in the reel: a wood-block tick, a touch higher as the reel slows (slow: 0..1). */
export function reelTick(volume: number, slow = 0) {
  const ac = context();
  if (!ac || !noise) return;
  const at = ac.currentTime, pitch = 1 + slow * .25;
  tone(ac, at, 'triangle', 1700 * pitch, 900 * pitch, volume * .5, .05);
  knock(ac, at, 3200 * pitch, volume * .9, .03);
}

/** The reel stopping on the winner: a deep wooden thunk and a bright bell over it. */
export function reelStop(volume: number) {
  const ac = context();
  if (!ac || !noise) return;
  const at = ac.currentTime;
  tone(ac, at, 'sine', 240, 95, volume * .9, .28);
  knock(ac, at, 900, volume, .09);
  tone(ac, at + .01, 'sine', 1318.5, 1318.5, volume * .32, 1.3);
  tone(ac, at + .01, 'sine', 1975.5, 1975.5, volume * .16, .9);
  tone(ac, at + .01, 'sine', 2637, 2637, volume * .08, .6);
}

/** The imperial seal slamming onto the flag: a heavy thump, the knock of the block and the slap of cloth. */
export function sealStamp(volume: number) {
  const ac = context();
  if (!ac || !noise) return;
  const at = ac.currentTime;
  tone(ac, at, 'sine', 150, 40, volume, .5);
  tone(ac, at, 'triangle', 420, 170, volume * .35, .1);
  knock(ac, at, 600, volume * .9, .14);
  knock(ac, at, 2400, volume * .35, .05);
}
