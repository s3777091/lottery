// node --test tests/ (Node 23.6+ runs the TypeScript module as it is)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designAdvice, evenCadence, exactResolution, hzText, refreshRate } from '../src/lib/display-advice.ts';

// rAF timestamps: one per vsync, some vsyncs skipped, each stamp jittered and rounded to 0,1 ms like Chrome's
function stamps(hz, count, jitter, dropEvery = 0, seed = 7) {
  let r = seed;
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const out = [];
  let k = 0;
  for (let i = 0; i < count; i++) {
    k += dropEvery && i % dropEvery === 0 ? 2 : 1;
    out.push(Math.round((5000 + (k * 1000) / hz + (rand() - 0.5) * 2 * jitter) * 10) / 10);
  }
  return out;
}

test('refresh rate tells 59,94 Hz from 60 Hz, with dropped frames', () => {
  for (const [hz, jitter, drop] of [[60, 0.4, 0], [60000 / 1001, 0.4, 0], [60000 / 1001, 0.9, 7], [50, 0.5, 0], [144, 0.2, 5], [75, 1.2, 3]]) {
    const r = refreshRate(stamps(hz, 300, jitter, drop));
    assert.ok(r, `measured ${hz}`);
    assert.ok(Math.abs(r.hz - hz) < 0.01, `${r.hz} for ${hz}`);
    assert.ok(Math.abs(r.nominal - hz) < 1e-9, `nominal ${r.nominal} for ${hz}`);
    if (drop) assert.ok(r.missed > 0);
  }
  assert.equal(refreshRate([1, 2, 3]), null);
});

test('resolution snaps a fractional scale back to the standard size', () => {
  assert.deepEqual(exactResolution(1919.5, 1080), { width: 1920, height: 1080, name: 'Full HD 1080p' });
  assert.deepEqual(exactResolution(3839.5, 2160.2), { width: 3840, height: 2160, name: '4K UHD' });
  assert.equal(exactResolution(2854, 1080).name, '');
  assert.equal(hzText(60000 / 1001), '59,94');
  assert.equal(hzText(60), '60');
  assert.equal(hzText(120, 3), '120');
});

test('video cadence: 30 fps is even on 60 and 59,94 Hz, not on 50 Hz', () => {
  assert.ok(evenCadence(30, 60));
  assert.ok(evenCadence(30, 60000 / 1001));
  assert.ok(!evenCadence(30, 50));
  assert.ok(!evenCadence(60, 144));
});

const fit16 = { width: 1920, height: 1080, scaleX: 1, stageW: 1920, stageH: 1080, aspect: 16 / 9, corrected: false, side: 0 };

test('advice: a 4:3 picture on a 1080p screen is cropped and must be redesigned at 1920 × 1080', () => {
  const advice = designAdvice({
    signal: { width: 1920, height: 1080 }, fit: fit16, refresh: { hz: 60, nominal: 60 },
    background: { kind: 'image', width: 1440, height: 1080, fps: null, isDefault: false }, clipFps: [30, 60],
  });
  const bg = advice.find((a) => a.key === 'background');
  assert.equal(bg.level, 'warn');
  assert.equal(bg.size, '1920 × 1080 px');
  assert.match(bg.text, /cắt mỗi cạnh trên\/dưới 135 px/);
  assert.equal(advice.find((a) => a.key === 'clips').level, 'ok');
  assert.equal(advice.find((a) => a.key === 'stage').level, 'ok');
});

test('advice: 1080p picture on a 4K screen is blown up; 30 fps video on 50 Hz judders', () => {
  const fit4k = { ...fit16, width: 3840, height: 2160, stageW: 3840, stageH: 2160 };
  const img = designAdvice({ signal: { width: 3840, height: 2160 }, fit: fit4k, refresh: { hz: 60, nominal: 60 },
    background: { kind: 'image', width: 1920, height: 1080, fps: null, isDefault: true } });
  assert.match(img.find((a) => a.key === 'background').text, /phóng to ×2/);
  const vid = designAdvice({ signal: { width: 1920, height: 1080 }, fit: fit16, refresh: { hz: 50, nominal: 50 },
    background: { kind: 'video', width: 1920, height: 1080, fps: 30, isDefault: false }, clipFps: [30, 60] });
  assert.match(vid.find((a) => a.key === 'background').text, /50 hoặc 25 fps/);
  assert.equal(vid.find((a) => a.key === 'clips').level, 'warn');
});

test('advice: a three-LED wall gets its pixel map and the stretch warning', () => {
  // 1,92 + 8 + 1,92 × 4,48 m fed 1920 × 1080: laid out 2854 wide and squeezed back into the signal
  const aspect = 11.84 / 4.48, width = 1080 * aspect, side = (width * 1.92) / 11.84, scaleX = 1920 / width;
  const stageW = Math.min(width - 2 * side, 1920);
  const fit = { width, height: 1080, scaleX, stageW, stageH: (stageW * 9) / 16, aspect, corrected: true, side };
  const advice = designAdvice({ signal: { width: 1920, height: 1080 }, fit, refresh: null, background: null, wall: true });
  const wall = advice.find((a) => a.key === 'wall');
  assert.match(wall.text, /LED trái x 0–311, LED giữa x 311–1609, LED phải x 1609–1920/);
  assert.match(advice.find((a) => a.key === 'stage').text, /kéo giãn ngang ×1,49/);
});
