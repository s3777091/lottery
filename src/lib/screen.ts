// The shape of the real screen the show is projected on, kept per machine (per browser) like the effect package.
//
// The browser only knows its own window. A venue LED wall is often not 16:9, and its processor may take the laptop's
// 1920×1080 signal and stretch it over the whole wall: every circle turns into an ellipse and every name gets wider.
// The browser cannot see that stretch, so the operator tells it the wall's real shape (from its size in pixels or
// metres, or by tuning the round test circle on the wall itself). The show is then laid out for that shape and
// squeezed by the inverse amount, so after the processor's stretch everything is round again.
// With no stored shape the screen is taken to be the window: nothing is stretched, and the 16:9 stage letterboxes.
export const SCREEN_KEY = 'lottery:screenAspect';

// a wall wider than 8:1 or narrower than 1:3 is a typo
const MIN = 1 / 3, MAX = 8;
export const clampAspect = (a: number) => Math.min(MAX, Math.max(MIN, a));

/** The real screen's width / height, or null when it has the window's own shape. */
export function screenAspect(): number | null {
  try {
    const v = Number(window.localStorage.getItem(SCREEN_KEY));
    return Number.isFinite(v) && v > 0 ? clampAspect(v) : null;
  } catch {
    return null;
  }
}

/** null: the screen has the window's shape (no correction). */
export function setScreenAspect(aspect: number | null) {
  try {
    if (aspect === null) window.localStorage.removeItem(SCREEN_KEY);
    else window.localStorage.setItem(SCREEN_KEY, String(Math.round(clampAspect(aspect) * 10000) / 10000));
  } catch {
    throw new Error('Trình duyệt chưa cho phép lưu tỷ lệ màn hình.');
  }
  // the show page on this tab lays itself out again (other tabs follow the storage event)
  window.dispatchEvent(new Event('resize'));
}

// A wall of three LEDs side by side, fed by this one machine: a wide centre LED and two narrow ones at its sides
// (e.g. 1,92 m + 8 m + 1,92 m, 4,48 m high). The show plays on the centre LED and the side LEDs show the side texts
// (led-sides.tsx). The sizes are kept as entered, in any one unit; saving them also stores the whole wall's shape
// as the screen's aspect, so a processor that stretches the signal over the three LEDs is corrected as above.
export const WALL_KEY = 'lottery:ledWall';
export type Wall = { center: number; side: number; height: number };

function validWall(w: Partial<Wall> | null): w is Wall {
  if (!w) return false;
  const { center, side, height } = w;
  if (![center, side, height].every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)) return false;
  return side! < center! && (center! + 2 * side!) / height! <= MAX;
}

export function storedWall(): Wall | null {
  try {
    const w = JSON.parse(window.localStorage.getItem(WALL_KEY) || 'null') as Partial<Wall> | null;
    return validWall(w) ? w : null;
  } catch {
    return null;
  }
}

/** One side LED's share of the whole wall's width (0: no side LEDs). */
export const wallSide = (w: Wall | null) => w ? w.side / (w.center + 2 * w.side) : 0;

/** null: a single screen again (the stored aspect is cleared with it). */
export function setWall(wall: Wall | null) {
  if (wall && !validWall(wall)) throw new Error('Kích thước màn LED không hợp lệ.');
  try {
    if (wall) window.localStorage.setItem(WALL_KEY, JSON.stringify(wall));
    else window.localStorage.removeItem(WALL_KEY);
  } catch {
    throw new Error('Trình duyệt chưa cho phép lưu kích thước màn LED.');
  }
  setScreenAspect(wall ? (wall.center + 2 * wall.side) / wall.height : null);
}

export type ScreenFit = {
  /** the layout box, in CSS px of the window's height: the real screen's shape */
  width: number; height: number;
  /** squeeze applied to the layout box so the processor's stretch restores it; 1 when nothing is stretched */
  scaleX: number;
  /** the 16:9 stage inside the layout box (inside its centre LED on a three-LED wall) */
  stageW: number; stageH: number;
  aspect: number; corrected: boolean;
  /** width of each side LED in the layout box; 0 on a single screen */
  side: number;
};

export const fitScreen = (vw: number, vh: number): ScreenFit => fitFor(vw, vh, screenAspect(), storedWall());

/** fitScreen for any window size and setting: Admin lays out the projector it measured without being on it. */
export function fitFor(vw: number, vh: number, stored: number | null, wall: Wall | null): ScreenFit {
  const aspect = stored ?? vw / vh;
  const width = vh * aspect, height = vh;
  const scaleX = vw / width;
  const corrected = Math.abs(scaleX - 1) > 0.002;
  const box = corrected ? width : vw;
  const side = box * wallSide(wall);
  const stageW = Math.min(box - 2 * side, (height * 16) / 9);
  return { width: box, height, scaleX: corrected ? scaleX : 1, stageW, stageH: (stageW * 9) / 16, aspect, corrected, side };
}

/**
 * Sizes the show's root to the real screen's shape; its stylesheet scales every size from --stage-w. On a three-LED
 * wall the root covers only the centre LED, so everything in it (the scenes, the winner lists, the buttons, the
 * toasts) stays off the side LEDs; the transform also makes it the box of its fixed-position children.
 */
export function applyScreen(show: HTMLElement, fit: ScreenFit) {
  show.style.setProperty('--stage-w', `${fit.stageW}px`);
  if (fit.corrected || fit.side > 0) {
    show.style.left = `${fit.side * fit.scaleX}px`;
    show.style.width = `${fit.width - 2 * fit.side}px`;
    show.style.right = 'auto';
    show.style.transformOrigin = '0 0';
    show.style.transform = `scaleX(${fit.scaleX})`;
  } else {
    for (const p of ['left', 'width', 'right', 'transform-origin', 'transform']) show.style.removeProperty(p);
  }
}

// How wide this machine draws the overlay (the columns, the winner card and its name), set by the screen measurement
// (screen-check.tsx) from how fast the machine draws: 2560 is as sharp as the 2K clip and the card artwork allow,
// 1920 and 1280 are for machines that cannot keep 60 frames a second at that size. The 1080p package never goes past
// 1920, and the show itself still drops lower if it starts to stutter (Overlay.adapt).
export const OVERLAY_KEY = 'lottery:overlayWidth';
export const OVERLAY_WIDTHS = [1280, 1920, 2560] as const;

export function storedOverlayWidth(): number | null {
  try {
    const v = Number(window.localStorage.getItem(OVERLAY_KEY));
    return (OVERLAY_WIDTHS as readonly number[]).includes(v) ? v : null;
  } catch {
    return null;
  }
}

export function setOverlayWidth(width: number | null) {
  try {
    if (width === null) window.localStorage.removeItem(OVERLAY_KEY);
    else window.localStorage.setItem(OVERLAY_KEY, String(width));
  } catch { /* the show keeps its default */ }
  window.dispatchEvent(new Event('resize'));
}

/** The overlay width for the clips this machine plays. */
export const overlayWidth = (quality: string) => Math.min(storedOverlayWidth() ?? 2560, quality === '2k' ? 2560 : 1920);

// ---- the screen measurement in Admin (screen-setting.tsx) ----
// The projector screen it found, what the ball run measured on it, and what it set from that.
export const MEASURE_KEY = 'lottery:screenMeasure';
export type ScreenReport = {
  at: number;
  /** the screen the run was shown on: CSS size and pixel ratio; external: not the laptop's own panel */
  screen: { label: string; width: number; height: number; dpr: number; external: boolean; count: number; onTarget: boolean };
  /** refresh rate to a few thousandths of a hertz, its standard error, and the standard rate it is (59.94, 60…) */
  hz: number; hzErr?: number; nominal?: number | null; frameMs: number; slow: number; valid: boolean;
  /** the signal in device pixels, exact: the fullscreen run's own surface, or the screen's size × its scale */
  px?: { width: number; height: number };
  /** what was applied: the clip encoding and the overlay width (null: nothing was changed) */
  quality: '2k' | '1080p' | null; overlay: number | null;
};

/**
 * The clips and overlay that suit a screen: 2K clips only pay off on a signal wider than 1080p and on a machine that
 * draws fast enough; on a 1920-wide signal (most LED processors take 1920×1080) the 1080p clips look the same and
 * cost half. drawWidth is the overlay width the ball run allows (1280, 1920 or 2560).
 */
export function recommend(signalWidth: number, drawWidth: number): { quality: '2k' | '1080p'; overlay: number } {
  const quality = signalWidth > 2112 && drawWidth >= 1920 ? '2k' : '1080p';
  return { quality, overlay: drawWidth };
}

export function lastReport(): ScreenReport | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(MEASURE_KEY) || 'null');
    return v && typeof v.at === 'number' ? v as ScreenReport : null;
  } catch {
    return null;
  }
}

export function saveReport(r: ScreenReport) {
  try { window.localStorage.setItem(MEASURE_KEY, JSON.stringify(r)); } catch { /* shown once, not kept */ }
}
