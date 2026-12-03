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

export type ScreenFit = {
  /** the layout box, in CSS px of the window's height: the real screen's shape */
  width: number; height: number;
  /** squeeze applied to the layout box so the processor's stretch restores it; 1 when nothing is stretched */
  scaleX: number;
  /** the 16:9 stage inside the layout box */
  stageW: number; stageH: number;
  aspect: number; corrected: boolean;
};

export function fitScreen(vw: number, vh: number): ScreenFit {
  const stored = screenAspect();
  const aspect = stored ?? vw / vh;
  const width = vh * aspect, height = vh;
  const scaleX = vw / width;
  const corrected = Math.abs(scaleX - 1) > 0.002;
  const stageW = Math.min(width, (height * 16) / 9);
  return { width: corrected ? width : vw, height, scaleX: corrected ? scaleX : 1, stageW, stageH: (stageW * 9) / 16, aspect, corrected };
}

/** Sizes the show's root to the real screen's shape; its stylesheet scales every size from --stage-w. */
export function applyScreen(show: HTMLElement, fit: ScreenFit) {
  show.style.setProperty('--stage-w', `${fit.stageW}px`);
  if (fit.corrected) {
    show.style.width = `${fit.width}px`;
    show.style.right = 'auto';
    show.style.transformOrigin = '0 0';
    show.style.transform = `scaleX(${fit.scaleX})`;
  } else {
    for (const p of ['width', 'right', 'transform-origin', 'transform']) show.style.removeProperty(p);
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
  hz: number; frameMs: number; slow: number; valid: boolean;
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
