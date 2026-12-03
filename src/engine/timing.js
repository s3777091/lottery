// Hand-tuned timing for the reveals (Settings.revealTiming). A reveal is choreographed on its own clock (seconds since
// the card arrived); a setting replays one stretch of that clock, [a, b], over a chosen number of seconds and with a
// chosen pace, so everything in that stretch (art, camera, sparks, sound) keeps in step.

// pace: how the stretch is played through. None of them stops dead, so a stretched sound never stalls.
export const CURVES = {
  linear: p => p,
  'ease-in': p => .4 * p + .6 * p * p,
  'ease-out': p => 1 - CURVES['ease-in'](1 - p),
  'ease-in-out': p => .4 * p + .6 * p * p * (3 - 2 * p),
};
const curveOf = name => CURVES[name] || CURVES.linear;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
function slope(c, p) { const h = 1e-3, a = clamp01(p - h), b = clamp01(p + h); return (c(b) - c(a)) / (b - a); }
function inverse(c, y) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (c(mid) < y) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// segments: [{ a, b, d, curve }]: the reveal's stretch [a, b] played over d real seconds. Sorted, apart.
// Returns the clock between real seconds (since the card arrived) and the reveal's own, and its speed.
export function makeWarp(segments) {
  const segs = segments.filter(s => s && s.b > s.a && s.d > 0 && (Math.abs(s.d - (s.b - s.a)) > 1e-3 || (s.curve && s.curve !== 'linear')))
    .sort((x, y) => x.a - y.a).map(s => ({ ...s, c: curveOf(s.curve) }));
  if (!segs.length) return null;
  return {
    // real seconds → the reveal's seconds
    toEngine(r) {
      let shift = 0;
      for (const s of segs) {
        const ra = s.a + shift;
        if (r < ra) return r - shift;
        if (r < ra + s.d) return s.a + (s.b - s.a) * s.c((r - ra) / s.d);
        shift += s.d - (s.b - s.a);
      }
      return r - shift;
    },
    // the reveal's seconds → real seconds
    toReal(e) {
      let shift = 0;
      for (const s of segs) {
        if (e < s.a) return e + shift;
        if (e < s.b) return s.a + shift + s.d * inverse(s.c, (e - s.a) / (s.b - s.a));
        shift += s.d - (s.b - s.a);
      }
      return e + shift;
    },
    // how fast the reveal's clock runs against the real one
    speed(r) {
      let shift = 0;
      for (const s of segs) {
        const ra = s.a + shift;
        if (r < ra) return 1;
        if (r < ra + s.d) return (s.b - s.a) / s.d * slope(s.c, (r - ra) / s.d);
        shift += s.d - (s.b - s.a);
      }
      return 1;
    },
  };
}

// The group flag: the wait before pair i of n launches (gap: the base wait, curve: how it changes over the list).
// "ease-in" (speeding up) shortens the waits as the list goes on, "ease-out" lengthens them.
export function flagGap(gap, curve, i, n) {
  const p = n > 1 ? i / (n - 1) : 0;
  const m = curve === 'ease-in' ? 1.6 - 1.2 * p : curve === 'ease-out' ? .4 + 1.2 * p
    : curve === 'ease-in-out' ? 1.45 - 1.1 * Math.sin(Math.PI * p) : 1;
  return Math.max(0, gap * m);
}
