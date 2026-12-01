// The sound of a live winner-card reveal: one track per card, built by tools/ai-card-sounds.cjs with every sound on
// a beat of the card's animation, so it only has to follow the card's clock (seconds since the card arrived).
import { brandUrl } from '../lib/brand';

const TRACKS = {
  tiger: '/brand/sfx-tiger-reveal-v1.wav',
  water: '/brand/sfx-water-reveal-v1.wav',
  rooster: '/brand/sfx-rooster-reveal-v1.wav',
};
// How far the track may drift from the card before it is moved back: a seek is audible, so only for a real slip
// (a late frame, a replay).
const SLIP = .15;
// A started track sounds this much later than asked (measured ~60 ms in Chrome), so it starts that far ahead.
const LEAD = .06;

export function createRevealSound(tier) {
  const src = TRACKS[tier];
  if (!src) return null;
  const audio = new Audio(brandUrl(src));
  audio.preload = 'auto';
  let on = false, refused = false;
  const halt = () => { if (on) audio.pause(); on = false; };
  return {
    // age: seconds since the card arrived; volume 0..1 (0 when the show is muted)
    sync(age, volume) {
      const end = Number.isFinite(audio.duration) ? audio.duration : Infinity;
      if (refused || volume <= 0 || age < 0 || age >= end) { halt(); return; }
      audio.volume = Math.min(1, volume);
      if (!on) {
        on = true;
        audio.currentTime = age + LEAD;
        // Without a recent click the browser may refuse sound: then the reveal stays silent rather than retrying.
        audio.play().catch(error => { on = false; if (error?.name === 'NotAllowedError') refused = true; });
      } else if (Math.abs(audio.currentTime - age) > SLIP) {
        audio.currentTime = age;
      }
    },
    stop: halt,
  };
}
