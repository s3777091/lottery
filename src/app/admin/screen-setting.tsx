'use client';

// The projector screen on this machine.
//
// "Đo màn hình" measures it with no one at the wall: the browser lists the screens connected to this machine (Chrome's
// window management API, asked once), takes the projector (the screen that is not the laptop's own panel, or the
// largest), goes fullscreen on it and runs the ball out to its four corners while it measures the refresh rate and
// how fast this machine draws. Then it sets, and keeps on this machine:
//   - the effect clips: 2K only for a signal wider than 1080p on a machine fast enough, 1080p otherwise;
//   - how sharp the cards and names are drawn (lib/screen.ts, overlayWidth).
// A screen of any shape is handled by the show itself (the 16:9 stage letterboxes). What no browser can see is an LED
// processor that stretches the signal over a wall of another shape: for that the wall's real size goes in by hand.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DimensionsIcon, ExclamationTriangleIcon, ResetIcon } from '@radix-ui/react-icons';
import { MEASURE_KEY, SCREEN_KEY, WALL_KEY, lastReport, recommend, saveReport, screenAspect, setOverlayWidth, setScreenAspect, setWall, storedWall, type ScreenFit, type ScreenReport, type Wall } from '@/lib/screen';
import { QUALITY_KEY, setMachineQuality } from '@/lib/quality';
import { packageStatus } from '@/lib/clips';
import { BallRun, type Measure } from '../lottery/screen-check';

type ScreenLike = { width: number; height: number; devicePixelRatio?: number; isInternal?: boolean; isPrimary?: boolean; label?: string };
type Found = { target: ScreenLike | null; info: Omit<ScreenReport['screen'], 'onTarget'> };

const ratio = (a: number) => {
  const known: [number, string][] = [[16 / 9, '16:9'], [16 / 10, '16:10'], [4 / 3, '4:3'], [21 / 9, '21:9'], [32 / 9, '32:9']];
  const hit = known.find(([k]) => Math.abs(k - a) / k < 0.01);
  return hit ? hit[1] : `${a.toFixed(2)}:1`;
};

// Three LEDs side by side on one signal: the show on the centre one, the side texts (Admin → Tiêu đề màn chiếu) on
// the two narrow ones. The sizes go in as the venue gives them, in metres or pixels.
const num = (v: string) => Number(v.trim().replace(',', '.'));
const decimal = (v: number | undefined) => v === undefined ? '' : String(v).replace('.', ',');

function ScreenDiagram({ aspect, sideFraction = 0 }: { aspect: number; sideFraction?: number }) {
  const width = Math.min(168, 46 * aspect);
  return (
    <div className="screen-diagram" aria-hidden="true">
      <div className="screen-diagram-frame" style={{ width, height: width / aspect }}>
        {sideFraction > 0 && <i style={{ width: `${sideFraction * 100}%` }} />}
        <span />
        {sideFraction > 0 && <i style={{ width: `${sideFraction * 100}%` }} />}
      </div>
    </div>
  );
}

function WallPanel({ wall, onSave }: { wall: Wall | null; onSave: (w: Wall | null) => void }) {
  const [center, setCenter] = useState('');
  const [side, setSide] = useState('');
  const [height, setHeight] = useState('');
  useEffect(() => { setCenter(decimal(wall?.center)); setSide(decimal(wall?.side)); setHeight(decimal(wall?.height)); }, [wall]);
  const next: Wall = { center: num(center), side: num(side), height: num(height) };
  const ok = [next.center, next.side, next.height].every((v) => Number.isFinite(v) && v > 0) && next.side < next.center
    && (next.center + 2 * next.side) / next.height <= 8;
  const total = next.center + 2 * next.side;
  const previewWall = ok ? next : (wall ?? { center: 8, side: 1.92, height: 4.48 });
  const previewWidth = previewWall.center + 2 * previewWall.side;
  return (
    <div className="screen-setting-panel screen-setting-wall">
      <div className="screen-setting-heading"><h3>Màn LED 3 tấm</h3><span className={wall ? 'screen-state active' : 'screen-state'}>{wall ? 'Đang bật' : 'Đang tắt'}</span></div>
      <ScreenDiagram aspect={previewWidth / previewWall.height} sideFraction={previewWall.side / previewWidth} />
      <p className="screen-setting-status" role="status">
        {wall ? <>Kích thước đã lưu <strong>{decimal(wall.side)} + {decimal(wall.center)} + {decimal(wall.side)} × {decimal(wall.height)}</strong></> : 'Khi bật, LED giữa quay số và hai LED phụ hiển thị chữ.'}
      </p>
      <form className="screen-setting-form" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(next); }}>
        <div className="screen-setting-fields screen-setting-fields-3">
          <label className="field"><span>Rộng LED giữa</span>
            <input inputMode="decimal" value={center} onChange={(e) => setCenter(e.target.value)} placeholder="VD 8" aria-describedby="wall-hint" /></label>
          <label className="field"><span>Rộng mỗi LED phụ</span>
            <input inputMode="decimal" value={side} onChange={(e) => setSide(e.target.value)} placeholder="VD 1,92" aria-describedby="wall-hint" /></label>
          <label className="field"><span>Chiều cao</span>
            <input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} placeholder="VD 4,48" aria-describedby="wall-hint" /></label>
        </div>
        <p id="wall-hint" className={(center || side || height) && !ok ? 'warn' : 'muted'}>
          {(center || side || height) && !ok ? 'Nhập ba số dương, LED phụ hẹp hơn LED giữa.'
            : ok ? `Cả dãy ${decimal(Math.round(total * 1000) / 1000)} × ${decimal(next.height)}, tỷ lệ ${(total / next.height).toFixed(3)} : 1. Máy xuất một hình cho cả 3 LED.`
            : 'Cùng một đơn vị (m hoặc px). Máy này xuất một hình trải qua cả 3 LED.'}
        </p>
        <div className="screen-setting-actions">
          <button type="submit" className="btn small" disabled={!ok}>
            Lưu cấu hình LED
          </button>
          <button type="button" className="btn ghost small" disabled={!wall} onClick={() => onSave(null)}>
            <ResetIcon aria-hidden="true" /> Tắt chế độ 3 tấm
          </button>
        </div>
      </form>
    </div>
  );
}

// The projector among the screens of this machine: not the laptop's own panel, else the one with the most pixels.
async function findScreen(): Promise<Found> {
  const own = { label: '', width: screen.width, height: screen.height, dpr: window.devicePixelRatio || 1, external: false, count: 1 };
  const api = (window as unknown as { getScreenDetails?: () => Promise<{ screens: ScreenLike[] }> }).getScreenDetails;
  if (!api) return { target: null, info: own };
  try {
    // the first time Chrome asks to allow it; a browser that never answers is not waited on past 15 s
    const { screens } = await Promise.race([api.call(window), new Promise<never>((_, no) => window.setTimeout(() => no(new Error('timeout')), 15000))]);
    if (!screens?.length) return { target: null, info: own };
    const px = (s: ScreenLike) => s.width * s.height * (s.devicePixelRatio || 1) ** 2;
    const outside = screens.filter((s) => s.isInternal === false);
    const pick = [...(outside.length ? outside : screens)].sort((a, b) => px(b) - px(a))[0];
    return {
      target: pick,
      info: { label: pick.label || '', width: pick.width, height: pick.height, dpr: pick.devicePixelRatio || 1, external: pick.isInternal === false, count: screens.length },
    };
  } catch {
    // permission refused: measure the screen this window is on
    return { target: null, info: own };
  }
}

export function ScreenSetting() {
  const [stored, setStored] = useState<number | null>(null);
  const [w, setW] = useState('');
  const [h, setH] = useState('');
  const [error, setError] = useState('');
  const [report, setReport] = useState<ScreenReport | null>(null);
  const [run, setRun] = useState<{ host: HTMLElement; fit: ScreenFit | null; found: Found } | null>(null);
  const [missing, setMissing] = useState(false);
  const [wall, setWallState] = useState<Wall | null>(null);
  const [finding, setFinding] = useState(false);
  // The run's black page lives outside React, so it is tracked here and always taken down: when the run ends, when it
  // is cancelled (Esc, or a click on it), and when this section goes away (a reload of the page part, leaving the tab).
  const live = useRef<{ host: HTMLElement; found: Found; cancel: () => void } | null>(null);
  const takeDown = () => {
    const cur = live.current;
    live.current = null;
    if (!cur) return;
    window.removeEventListener('keydown', onEscape, true);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    cur.host.remove();
    setRun(null);
  };
  function onEscape(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); live.current?.cancel(); }
  }
  useEffect(() => () => { takeDown(); }, []);

  useEffect(() => {
    const sync = () => { setStored(screenAspect()); setReport(lastReport()); setWallState(storedWall()); };
    sync();
    fill(lastReport());
    const onStorage = (e: StorageEvent) => { if (e.key === SCREEN_KEY || e.key === MEASURE_KEY || e.key === WALL_KEY) sync(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  // is the package for the chosen clips on this machine?
  useEffect(() => {
    if (!report?.quality) { setMissing(false); return; }
    let live = true;
    packageStatus(report.quality).then((s) => { if (live) setMissing(s.stored !== s.total); }).catch(() => {});
    return () => { live = false; };
  }, [report]);

  // the measured screen's size goes into the fields, so a correct measurement only needs saving
  function fill(r: ScreenReport | null) {
    if (!r) return;
    setW(String(Math.round(r.screen.width * r.screen.dpr)));
    setH(String(Math.round(r.screen.height * r.screen.dpr)));
  }

  const saveWall = (next: Wall | null) => {
    setError('');
    try {
      setWall(next);
      setWallState(storedWall());
      setStored(screenAspect());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được.');
    }
  };

  const save = (aspect: number | null) => {
    setError('');
    try {
      setScreenAspect(aspect);
      setStored(screenAspect());
      if (aspect === null) { setW(''); setH(''); fill(lastReport()); }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được.');
    }
  };

  async function measure() {
    setError('');
    setFinding(true);
    const found = await findScreen();
    setFinding(false);
    // the run's own black page, fullscreen on the projector when the browser allows it
    takeDown();
    const host = document.createElement('div');
    Object.assign(host.style, { position: 'fixed', inset: '0', zIndex: '9999', background: '#000', cursor: 'pointer' });
    const hint = document.createElement('p');
    hint.textContent = 'Đang đo màn hình… Bấm Esc hoặc nhấp chuột để huỷ.';
    Object.assign(hint.style, { position: 'absolute', left: '0', right: '0', top: '3%', margin: '0', textAlign: 'center', color: '#f8efe0b3', font: '600 18px var(--ui)', pointerEvents: 'none' });
    host.appendChild(hint);
    const cancel = () => { takeDown(); setError('Đã huỷ đo màn hình, chưa đổi cài đặt nào.'); };
    host.addEventListener('click', cancel);
    window.addEventListener('keydown', onEscape, true);
    live.current = { host, found, cancel };
    document.body.appendChild(host);
    try {
      const options = found.target ? ({ screen: found.target } as FullscreenOptions) : undefined;
      host.requestFullscreen?.(options).catch(() => {});
    } catch { /* measured in the window */ }
    setRun({ host, fit: null, found });
    // start on a timer, not on the request: a browser may leave it pending
    window.setTimeout(() => {
      if (live.current?.host !== host) return; // cancelled meanwhile
      const r = host.getBoundingClientRect(), width = r.width || window.innerWidth, height = r.height || window.innerHeight;
      const stageW = Math.min(width, (height * 16) / 9);
      setRun({ host, found, fit: { width, height, scaleX: 1, stageW, stageH: (stageW * 9) / 16, aspect: width / height, corrected: false, side: 0 } });
    }, 700);
  }

  function finish(m: Measure) {
    const cur = live.current;
    if (!cur) return;
    const { host, found } = cur;
    const onTarget = Boolean(document.fullscreenElement === host);
    takeDown();
    // the signal the projector gets, in device pixels: the found screen's, or this window's when it was measured in place
    const signal = onTarget || !found.target ? Math.round(found.info.width * found.info.dpr) : Math.round(m.vw * m.dpr);
    const valid = m.overlay !== null;
    let quality: ScreenReport['quality'] = null, overlay: number | null = null;
    if (valid) {
      const r = recommend(signal, m.overlay!);
      quality = r.quality; overlay = r.overlay;
      try {
        setMachineQuality(quality);
        // the package cards on this page follow at once (other tabs get the real storage event)
        window.dispatchEvent(new StorageEvent('storage', { key: QUALITY_KEY }));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không lưu được gói video.');
      }
      setOverlayWidth(overlay);
    }
    const next: ScreenReport = {
      at: Date.now(), screen: { ...found.info, onTarget }, hz: m.hz, frameMs: m.frameMs, slow: m.slow, valid, quality, overlay,
    };
    saveReport(next);
    setReport(next);
    fill(next);
  }

  const width = Number(w.replace(',', '.')), height = Number(h.replace(',', '.'));
  const valid = width > 0 && height > 0 && width / height >= 1 / 3 && width / height <= 8;
  const s = report?.screen;
  const devW = s ? Math.round(s.width * s.dpr) : 0, devH = s ? Math.round(s.height * s.dpr) : 0;

  return (
    <section className="screen-setting" aria-labelledby="screen-setting-title">
      <h2 id="screen-setting-title">Màn hình chiếu trên máy này</h2>
      <div className="screen-setting-layout">
        <div className="screen-setting-panel screen-setting-manual">
          <div className="screen-setting-heading"><h3>Tỷ lệ màn chiếu</h3>
            <span className="screen-state">{wall ? 'Theo LED' : stored === null ? 'Tự động' : 'Tùy chỉnh'}</span>
          </div>
          <ScreenDiagram aspect={wall ? (wall.center + 2 * wall.side) / wall.height : valid ? width / height : stored ?? 16 / 9} />
          <p className="screen-setting-status" role="status">Đang dùng <strong>{stored === null ? 'tỷ lệ cửa sổ trình duyệt' : ratio(stored)}</strong>{wall && ' theo cấu hình LED 3 tấm'}.</p>
          <form className="screen-setting-form" onSubmit={(e) => { e.preventDefault(); if (valid && !wall) save(width / height); }}>
            <fieldset className="screen-setting-plain" disabled={Boolean(wall)}>
            <div className="screen-setting-fields">
              <label className="field">
                <span>Chiều rộng</span>
                <input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} placeholder="VD 1920" aria-describedby="screen-size-hint" />
              </label>
              <label className="field">
                <span>Chiều cao</span>
                <input inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} placeholder="VD 1080" aria-describedby="screen-size-hint" />
              </label>
            </div>
            <p id="screen-size-hint" className={(w || h) && !valid ? 'warn' : 'muted'}>
              {(w || h) && !valid ? 'Nhập hai số dương với tỷ lệ từ 1:3 đến 8:1.' : 'Dùng cùng đơn vị cho hai kích thước (px hoặc m).'}
            </p>
            <div className="screen-setting-actions">
              <button type="submit" className="btn small" disabled={!valid}>
                Lưu tỷ lệ
              </button>
              <button type="button" className="btn ghost small" disabled={stored === null} onClick={() => save(null)}>
                <ResetIcon aria-hidden="true" /> Dùng tỷ lệ cửa sổ
              </button>
            </div>
            </fieldset>
          </form>
        </div>

        <WallPanel wall={wall} onSave={saveWall} />

        <div className="screen-setting-panel screen-setting-measure">
          <div className="screen-setting-heading">
            <div className="screen-measure-title"><span className="screen-measure-icon"><DimensionsIcon aria-hidden="true" /></span><div>
              <h3>Đo màn hình chiếu</h3>
              {!report && !finding && !run && <p className="muted">Tự chọn chất lượng video và độ nét phù hợp với màn chiếu.</p>}
            </div></div>
            <button type="button" className="btn gold small" disabled={Boolean(run) || finding} onClick={measure}>
              {finding ? 'Đang tìm…' : run ? 'Đang đo…' : 'Đo màn hình'}
            </button>
          </div>
          {(finding || run) && <p role="status">{finding ? 'Đang tìm màn chiếu…' : 'Đang đo màn hình…'}</p>}
          {finding && <p className="muted">Nếu trình duyệt hỏi quyền quản lý cửa sổ, hãy bấm Cho phép để tìm đúng màn chiếu.</p>}
          {report && s && <dl className="screen-report" aria-label="Kết quả đo màn hình gần nhất">
            <dt>Màn hình chiếu</dt>
            <dd><strong>{devW} × {devH}</strong>{` · ${ratio(devW / devH)}`}{s.label ? ` · ${s.label}` : ''}{s.count > 1 ? ` · ${s.external ? 'màn ngoài' : 'màn lớn nhất'} trong ${s.count} màn` : ''}</dd>
            <dt>Tần số quét</dt><dd>{report.valid ? `khoảng ${report.hz} Hz` : '—'}</dd>
            <dt>Hiệu năng</dt><dd>{!report.valid ? 'Không đo được' : report.overlay === 2560 ? 'Tốt' : report.overlay === 1920 ? 'Khá' : 'Yếu'}{report.valid ? ` · ${report.frameMs} ms/khung · ${report.slow}% khung chậm` : ''}</dd>
            <dt>Đã tự chỉnh</dt>
            <dd>{report.valid ? `Video hiệu ứng ${report.quality === '2k' ? '2K' : '1080p'} · thẻ và tên ${Math.min(report.overlay ?? 1920, report.quality === '2k' ? 2560 : 1920, Math.max(1280, devW))} px` : 'Chưa đổi cài đặt'}</dd>
          </dl>}
          {report && !report.valid && <p className="screen-setting-notice warn">Trang đo bị ẩn hoặc máy vẽ quá chậm trong lúc đo. Hãy để màn đo hiện rồi đo lại.</p>}
          {report?.valid && s && !s.onTarget && s.count > 1 && <p className="screen-setting-notice warn">Không mở được toàn màn hình trên màn chiếu. Hãy kéo cửa sổ sang màn chiếu rồi đo lại.</p>}
          {report?.valid && missing && <p className="screen-setting-notice warn">
            <ExclamationTriangleIcon aria-hidden="true" />
            <span>Gói video {report.quality === '2k' ? '2K' : '1080p'} chưa có trên máy. Tải ở mục <strong>Gói hiệu ứng</strong> phía trên.</span>
          </p>}
        </div>
      </div>
      {error && <p className="screen-setting-notice screen-setting-error warn" role="alert">{error}</p>}
      {run && run.fit && createPortal(<BallRun fit={run.fit} onDone={finish} />, run.host)}
    </section>
  );
}
