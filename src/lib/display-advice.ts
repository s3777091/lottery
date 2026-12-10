// Exact numbers for the projector screen, and what has to be designed to fit it.
//
// No browser API gives a screen's refresh rate. It shows in the timestamps of requestAnimationFrame: every frame
// starts on a vertical sync, so frame k starts at t0 + k·period. One interval says little (each stamp jitters by a
// fraction of a millisecond), but a straight line through a few hundred stamps pins the period to within a few
// microseconds: enough to tell 59,94 Hz from 60 Hz. A frame the machine drew late skips whole periods, so each
// interval is counted in periods first; an interval that is no clean number of periods breaks the line into pieces
// that share one slope.
//
// Only type imports here: the module runs as plain TypeScript in the tests too.
import type { ScreenFit } from './screen';

export type Refresh = {
  /** measured rate, Hz */
  hz: number;
  /** its standard error, Hz */
  err: number;
  /** the standard rate it is (59.94, 60, 50…), null for none */
  nominal: number | null;
  /** frames measured, and vertical syncs the machine let pass without a new frame */
  frames: number; missed: number;
};

const NOMINAL = [24000 / 1001, 24, 25, 30000 / 1001, 30, 48, 50, 60000 / 1001, 60, 72, 75, 85, 90, 100, 120000 / 1001, 120,
  144, 165, 170, 175, 180, 200, 240, 360];

export function refreshRate(stamps: readonly number[]): Refresh | null {
  const t = stamps.filter((v, i) => Number.isFinite(v) && (i === 0 || v > stamps[i - 1]));
  if (t.length < 31) return null;
  const iv = t.slice(1).map((v, i) => v - t[i]);
  let period = [...iv].sort((a, b) => a - b)[iv.length >> 1];
  if (!(period > 2)) return null; // under 2 ms is no vsync
  let result: Refresh | null = null;
  for (let pass = 0; pass < 3; pass++) {
    // Pieces of the line: runs of stamps whose intervals are clean multiples of the period.
    const pieces: { k: number[]; t: number[] }[] = [];
    let cur = { k: [0], t: [t[0]] }, k = 0, missed = 0;
    for (let i = 0; i < iv.length; i++) {
      const n = Math.max(1, Math.round(iv[i] / period));
      if (Math.abs(iv[i] / period - n) > 0.3) { // ambiguous: start a new piece
        if (cur.k.length > 1) pieces.push(cur);
        k = 0; cur = { k: [0], t: [t[i + 1]] };
        continue;
      }
      k += n; missed += n - 1;
      cur.k.push(k); cur.t.push(t[i + 1]);
    }
    if (cur.k.length > 1) pieces.push(cur);
    // one slope through all pieces, each with its own start
    let sxy = 0, sxx = 0, points = 0;
    for (const p of pieces) {
      const mk = p.k.reduce((a, b) => a + b, 0) / p.k.length, mt = p.t.reduce((a, b) => a + b, 0) / p.t.length;
      for (let i = 0; i < p.k.length; i++) { sxy += (p.k[i] - mk) * (p.t[i] - mt); sxx += (p.k[i] - mk) ** 2; }
      points += p.k.length;
    }
    if (sxx <= 0 || points < 30) return result;
    const slope = sxy / sxx;
    let sse = 0;
    for (const p of pieces) {
      const mk = p.k.reduce((a, b) => a + b, 0) / p.k.length, mt = p.t.reduce((a, b) => a + b, 0) / p.t.length;
      for (let i = 0; i < p.k.length; i++) sse += (p.t[i] - mt - slope * (p.k[i] - mk)) ** 2;
    }
    const dof = Math.max(1, points - pieces.length - 1);
    const se = Math.sqrt(sse / dof / sxx);
    period = slope;
    const hz = 1000 / slope;
    const near = NOMINAL.reduce((a, b) => Math.abs(b - hz) < Math.abs(a - hz) ? b : a);
    result = {
      hz, err: (hz * se) / slope, frames: points, missed,
      nominal: Math.abs(near - hz) / near < 0.004 ? near : null,
    };
  }
  return result;
}

/** 59.94 → "59,94"; 60 → "60"; 23.976 → "23,976" */
export const hzText = (v: number, digits = 2) => {
  const s = v.toFixed(digits);
  return (s.includes('.') ? s.replace(/\.?0+$/, '') : s).replace('.', ',');
};
const nominalText = (v: number) => hzText(v, 3);

const NAMES: Record<string, string> = {
  '1280x720': 'HD 720p', '1366x768': 'HD 768p', '1600x900': 'HD+ 900p', '1920x1080': 'Full HD 1080p', '1920x1200': 'WUXGA',
  '2048x1080': 'DCI 2K', '2560x1080': 'UW-FHD', '2560x1440': 'QHD 1440p', '2560x1600': 'WQXGA', '3440x1440': 'UW-QHD',
  '3840x1080': 'Super-UW FHD', '3840x2160': '4K UHD', '4096x2160': 'DCI 4K', '5120x2880': '5K', '7680x4320': '8K UHD',
  '1280x800': 'WXGA', '1024x768': 'XGA', '1440x900': 'WXGA+', '1680x1050': 'WSXGA+',
};
/** Resolutions the OS reports a pixel off after a fractional scale (125%, 175%…) snap to the standard one. */
export function exactResolution(width: number, height: number): { width: number; height: number; name: string } {
  for (const key of Object.keys(NAMES)) {
    const [w, h] = key.split('x').map(Number);
    if (Math.abs(w - width) <= 2 && Math.abs(h - height) <= 2) return { width: w, height: h, name: NAMES[key] };
  }
  return { width: Math.round(width), height: Math.round(height), name: '' };
}

export const ratioText = (a: number) => {
  const known: [number, string][] = [[16 / 9, '16:9'], [16 / 10, '16:10'], [4 / 3, '4:3'], [21 / 9, '21:9'], [32 / 9, '32:9'], [2, '2:1'], [3, '3:1'], [4, '4:1']];
  const hit = known.find(([k]) => Math.abs(k - a) / k < 0.006);
  return hit ? hit[1] : `${a.toFixed(3).replace('.', ',')}:1`;
};

/** Frame rates a video should have to play evenly at this refresh rate (each frame held the same number of syncs). */
export function evenFps(hz: number): number[] {
  const out: number[] = [];
  for (let m = 1; m <= 6 && out.length < 2; m++) { const f = hz / m; if (f <= 60.5 && f >= 23) out.push(f); }
  return out;
}
/** Does a video at fps play evenly at hz? (a 0.2% drift, 30 fps on 59.94 Hz, is one repeated frame in 17 s) */
export const evenCadence = (fps: number, hz: number) => {
  const r = hz / fps;
  return r >= 0.998 && Math.abs(r - Math.round(r)) / Math.round(r) < 0.002;
};

export type Media = { kind: 'image' | 'video'; width: number; height: number; fps: number | null; isDefault: boolean };
export type Advice = {
  key: 'signal' | 'stage' | 'background' | 'clips' | 'wall';
  title: string;
  /** the exact size to design at, when there is one */
  size?: string;
  level: 'ok' | 'warn' | 'info';
  text: string;
};

const px = (w: number, h: number) => `${Math.round(w)} × ${Math.round(h)} px`;
const n = (v: number) => Math.round(v).toLocaleString('vi-VN');

/**
 * What to design, at which exact size, for the screen that was measured. fit is fitFor(signal.width, signal.height,
 * …) — the show's own layout in signal pixels — so every size below is a pixel of what the machine sends out.
 */
export function designAdvice(o: {
  signal: { width: number; height: number };
  fit: ScreenFit;
  refresh: Pick<Refresh, 'hz' | 'nominal'> | null;
  background: Media | null;
  /** frame rates of the effect clips */
  clipFps?: number[];
  wall?: boolean;
}): Advice[] {
  const { signal, fit, refresh, background } = o;
  const out: Advice[] = [];
  const res = exactResolution(signal.width, signal.height);
  const hz = refresh ? (refresh.nominal ?? refresh.hz) : null;

  // ---- the signal ----
  out.push({
    key: 'signal', title: 'Tín hiệu máy xuất ra', size: px(res.width, res.height), level: 'info',
    text: `${res.name ? `${res.name} · ` : ''}tỷ lệ ${ratioText(res.width / res.height)}${hz ? ` · ${nominalText(hz)} Hz` : ''}. `
      + 'Đây là khung chuẩn để làm mọi thiết kế cho màn chiếu.',
  });

  // ---- the 16:9 stage: where the background, the clips and the cards are ----
  const DW = Math.round(fit.stageW), DH = Math.round(fit.stageH);
  const centre = fit.width - 2 * fit.side;
  const barX = Math.max(0, (centre - fit.stageW) / 2) * fit.scaleX, barY = Math.max(0, (fit.height - fit.stageH) / 2);
  const realW = fit.stageW * fit.scaleX; // signal pixels across the stage after the squeeze
  const notes: string[] = [];
  if (barX >= 1) notes.push(`Hai bên khung còn dải đen, mỗi bên ${n(barX)} px tín hiệu.`);
  if (barY >= 1) notes.push(`Trên và dưới khung còn dải đen, mỗi dải ${n(barY)} px.`);
  if (fit.corrected) notes.push(`Bộ xử lý LED kéo giãn ngang ×${(1 / fit.scaleX).toFixed(2).replace('.', ',')}: khung chỉ nhận ${n(realW)} px tín hiệu theo chiều ngang, nên nét chữ, đường viền dọc trong thiết kế phải dày ít nhất ${Math.max(2, Math.ceil(1 / fit.scaleX + 0.5))} px để không bị mờ hoặc mất.`);
  out.push({
    key: 'stage', title: 'Khung quay số 16:9', size: px(DW, DH), level: notes.length ? 'warn' : 'ok',
    text: notes.length ? notes.join(' ') : 'Khung phủ kín màn hình, không có dải đen.',
  });

  // ---- the spin screen's background: shown with cover in the stage ----
  const bgTitle = background?.kind === 'video' ? 'Video nền màn quay' : 'Ảnh nền màn quay';
  if (!background) {
    out.push({ key: 'background', title: bgTitle, size: px(DW, DH), level: 'info', text: `Thiết kế đúng ${px(DW, DH)}, tỷ lệ 16:9.` });
  } else {
    const { width: w, height: h } = background;
    const issues: string[] = [];
    const a = w / h, stageA = fit.stageW / fit.stageH;
    let visW = w, visH = h;
    if (a / stageA > 1.005) {
      visW = h * stageA;
      issues.push(`bị cắt mỗi bên trái/phải ${n((w - visW) / 2)} px vì tỷ lệ ${ratioText(a)}, không phải 16:9`);
    } else if (stageA / a > 1.005) {
      visH = w / stageA;
      issues.push(`bị cắt mỗi cạnh trên/dưới ${n((h - visH) / 2)} px vì tỷ lệ ${ratioText(a)}, không phải 16:9`);
    }
    const scale = DH / visH;
    if (scale > 1.05) issues.push(`bị phóng to ×${scale.toFixed(2).replace('.', ',')} nên nhoè`);
    let fpsNote = '';
    if (background.kind === 'video' && hz) {
      const good = evenFps(hz).map((f) => `${nominalText(f)}`).join(' hoặc ');
      if (background.fps && !evenCadence(background.fps, hz)) issues.push(`chạy ${nominalText(background.fps)} fps trên màn ${nominalText(hz)} Hz nên giật nhịp, cần xuất lại ở ${good} fps`);
      else if (background.fps) fpsNote = ` ${nominalText(background.fps)} fps khớp nhịp ${nominalText(hz)} Hz.`;
      else fpsNote = ` Nên xuất ở ${good} fps cho khớp ${nominalText(hz)} Hz.`;
    }
    const what = `${background.isDefault ? `${background.kind === 'video' ? 'Video' : 'Ảnh'} mặc định` : `${background.kind === 'video' ? 'Video' : 'Ảnh'} đang dùng`} ${px(w, h)}`;
    if (issues.length) {
      out.push({ key: 'background', title: bgTitle, size: px(DW, DH), level: 'warn',
        text: `${what} ${issues.join('; ')}. Nên thiết kế lại đúng ${px(DW, DH)}.` });
    } else if (scale < 0.6) {
      out.push({ key: 'background', title: bgTitle, size: px(DW, DH), level: 'info',
        text: `${what} lớn hơn cần thiết (màn chỉ hiện ${px(DW, DH)}). Xuất đúng cỡ này cho nhẹ, tải nhanh hơn.${fpsNote}` });
    } else {
      out.push({ key: 'background', title: bgTitle, size: px(DW, DH), level: 'ok',
        text: `${what} ${Math.abs(scale - 1) < 0.01 ? 'khớp đúng từng điểm ảnh' : 'đủ nét, không bị cắt'}.${fpsNote}` });
    }
  }

  // ---- the effect clips: their frame rate against the refresh rate ----
  if (hz && o.clipFps?.length) {
    const uneven = o.clipFps.filter((f) => !evenCadence(f, hz));
    out.push(uneven.length ? {
      key: 'clips', title: 'Video hiệu ứng', level: 'warn',
      text: `Video hiệu ứng làm ở ${o.clipFps.join('/')} fps, màn chạy ${nominalText(hz)} Hz nên chuyển động sẽ giật nhịp. `
        + 'Đặt máy xuất 60 Hz (Windows: Cài đặt › Hệ thống › Màn hình › Màn hình nâng cao › Tần số làm mới) nếu màn chiếu nhận được, rồi đo lại.',
    } : {
      key: 'clips', title: 'Video hiệu ứng', level: 'ok',
      text: `${o.clipFps.join('/')} fps khớp nhịp màn ${nominalText(hz)} Hz.`,
    });
  }

  // ---- a three-LED wall: where each LED is in the signal ----
  if (o.wall && fit.side > 0) {
    const s = Math.round(fit.side * fit.scaleX), right = res.width - s;
    out.push({
      key: 'wall', title: 'Bản đồ điểm ảnh LED 3 tấm', level: 'info',
      size: `${px(fit.side, res.height)} mỗi LED phụ`,
      text: `Trong tín hiệu ${res.width} px: LED trái x 0–${s}, LED giữa x ${s}–${right}, LED phải x ${right}–${res.width}. `
        + `Gửi bản đồ này cho kỹ thuật LED khi chia hình. Nếu làm hình riêng cho LED phụ, thiết kế ở ${px(fit.side, res.height)}.`,
    });
  }
  return out;
}
