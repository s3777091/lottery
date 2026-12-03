// The sound of a live winner-card reveal: one track per card, built by tools/ai-card-sounds.cjs with every sound on
// a beat of the card's animation, so it only has to follow the card's clock (seconds since the card arrived).
// A card whose timing depends on the name (the water spells out the first name) adds shots: short sounds it places
// itself, each played from its own start on the real clock (seconds since the card arrived).
// A retimed reveal (Settings.revealTiming) runs the card's clock slower or faster: the track follows it, stretched
// to that speed with its pitch kept.
import { brandUrl } from '../lib/brand';

const TRACKS = {
  tiger: '/brand/sfx-tiger-reveal-v2.wav',
  water: '/brand/sfx-water-reveal-v3.wav',
  rooster: '/brand/sfx-rooster-reveal-v2.wav',
};
export const SHOTS = {
  waterLetter: '/brand/sfx-water-letter-v2.wav',
  waterName: '/brand/sfx-water-name-v2.wav',
};
// How far the track may drift from the card before it is moved back: a seek is audible, so only for a real slip
// (a late frame, a replay).
const SLIP = .15;
// A started track sounds this much later than asked (measured ~60 ms in Chrome), so it starts that far ahead.
const LEAD = .06;

// One file played from `at` seconds of the card's clock; `rate` speeds it up and raises its pitch with it.
// stretch: the track, which follows a retimed clock at its speed with its pitch kept.
function voice(src, at, rate = 1, stretch = false) {
  const audio = new Audio(brandUrl(src));
  audio.preload = 'auto';
  audio.preservesPitch = stretch;
  audio.defaultPlaybackRate = audio.playbackRate = rate;
  let on = false;
  const halt = () => { if (on) audio.pause(); on = false; };
  return {
    halt,
    // refused(): called when the browser will not play sound without a click
    // speed: how fast the clock runs (a stretched track only)
    sync(age, volume, refused, speed = 1) {
      const local = (age - at) * rate, end = Number.isFinite(audio.duration) ? audio.duration : Infinity;
      if (volume <= 0 || local < -LEAD || local >= end) { halt(); return; }
      audio.volume = Math.min(1, volume);
      if (stretch) {
        // the range every browser plays; past it the track slips and is moved back
        const want = Math.min(4, Math.max(.25, speed));
        if (Math.abs(audio.playbackRate - want) > .01) audio.playbackRate = want;
      }
      if (!on) {
        on = true;
        audio.currentTime = Math.max(0, local + LEAD * rate);
        audio.play().catch(error => { on = false; if (error?.name === 'NotAllowedError') refused(); });
      } else if (Math.abs(audio.currentTime - local) > SLIP) {
        audio.currentTime = Math.max(0, local);
      }
    },
  };
}

// shots: [{ src, at }] played besides the card's track
export function createRevealSound(tier, shots = []) {
  const src = TRACKS[tier];
  if (!src) return null;
  const track = voice(src, 0, 1, true), extra = shots.map(shot => voice(shot.src, shot.at, shot.rate));
  let refused = false;
  const refuse = () => { refused = true; };
  const halt = () => { track.halt(); extra.forEach(v => v.halt()); };
  return {
    // age: the card's clock; volume 0..1 (0 when the show is muted); speed: how fast the card's clock runs;
    // real: seconds since the card arrived (the same as age unless the reveal is retimed)
    sync(age, volume, speed = 1, real = age) {
      // Without a recent click the browser may refuse sound: then the reveal stays silent rather than retrying.
      if (refused) { halt(); return; }
      track.sync(age, volume, refuse, speed);
      for (const v of extra) v.sync(real, volume, refuse);
    },
    stop: halt,
  };
}
