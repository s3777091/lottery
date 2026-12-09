'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckIcon, TrashIcon, UploadIcon } from '@radix-ui/react-icons';
import type { BackgroundFile, Settings, State } from '@/lib/types';
import { BACKGROUND_MAX_BYTES, backgroundUrl, isVideoBackground } from '@/lib/types';
import { DEFAULT_BACKGROUND } from '@/lib/clips';
import { useShowBusy } from '@/lib/show-busy';

const MB = (b: number) => `${(b / 1048576).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;
const ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4,video/webm';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init });
  if (r.status === 401) { window.location.href = '/login?next=/admin'; throw new Error('Phiên đăng nhập đã hết hạn.'); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Lỗi máy chủ');
  return j as T;
}

// XHR rather than fetch: an 80 MB video takes a while on the venue network, and only XHR reports upload progress.
function upload(file: File, onProgress: (share: number) => void): Promise<{ name: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/backgrounds');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status === 401) { window.location.href = '/login?next=/admin'; return; }
      let body: { name?: string; error?: string } = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && body.name) resolve({ name: body.name });
      else reject(new Error(body.error || 'Không tải được tệp lên.'));
    };
    xhr.onerror = () => reject(new Error('Mất kết nối khi tải tệp lên.'));
    xhr.send(file);
  });
}

function Thumb({ name }: { name: string }) {
  if (!name) return <img src={DEFAULT_BACKGROUND} alt="" />;
  // #t= shows a frame from inside the video instead of a black first frame
  if (isVideoBackground(name)) return <video src={`${backgroundUrl(name)}#t=1`} muted preload="metadata" playsInline />;
  return <img src={backgroundUrl(name)} alt="" />;
}

/** The idle screen's background (picture or looping video) and how dark the veil over it is. */
export function BackgroundSetting({ settings, onChange, say }: { settings: Settings; onChange: (s: State) => void; say: (m: string) => void }) {
  const [files, setFiles] = useState<BackgroundFile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [dim, setDim] = useState(settings.idleDim ?? 1);
  const dimTimer = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const current = settings.idleBackground || '';
  // the looping preview rests while the show page plays a draw (lib/show-busy.ts)
  const previewRef = useRef<HTMLVideoElement>(null);
  const showBusy = useShowBusy();
  useEffect(() => {
    const video = previewRef.current;
    if (!video) return;
    if (showBusy) video.pause();
    else void video.play().catch(() => {});
  }, [showBusy, current]);

  const reload = () => call<BackgroundFile[]>('/api/backgrounds').then(setFiles).catch((e) => say((e as Error).message));
  useEffect(() => { void reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => window.clearTimeout(dimTimer.current), []);

  const saveSettings = (patch: Partial<Settings>) => call<State>('/api/state', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: patch }),
  }).then(onChange);

  async function choose(name: string) {
    if (name === current) return;
    setBusy(true);
    try {
      await saveSettings({ idleBackground: name });
      say('Đã đổi nền màn quay.');
    } catch (e) { say((e as Error).message); }
    finally { setBusy(false); }
  }

  async function add(file: File) {
    const video = file.type.startsWith('video/');
    const limit = video ? BACKGROUND_MAX_BYTES.video : BACKGROUND_MAX_BYTES.image;
    if (file.size > limit) { say(`${video ? 'Video' : 'Ảnh'} nền tối đa ${MB(limit)}.`); return; }
    setBusy(true);
    setProgress(0);
    try {
      const { name } = await upload(file, setProgress);
      await reload();
      await saveSettings({ idleBackground: name });
      say('Đã tải lên và dùng nền mới.');
    } catch (e) { say((e as Error).message); }
    finally { setBusy(false); setProgress(null); }
  }

  async function remove(name: string) {
    if (!window.confirm(name === current ? 'Xoá nền đang dùng? Màn quay sẽ trở về nền mặc định.' : 'Xoá nền này?')) return;
    setBusy(true);
    try {
      await call('/api/backgrounds?name=' + encodeURIComponent(name), { method: 'DELETE' });
      await reload();
      // the server resets the choice when the deleted file was in use
      if (name === current) onChange(await call<State>('/api/state'));
      say('Đã xoá nền.');
    } catch (e) { say((e as Error).message); }
    finally { setBusy(false); }
  }

  function changeDim(value: number) {
    setDim(value);
    window.clearTimeout(dimTimer.current);
    dimTimer.current = window.setTimeout(() => {
      saveSettings({ idleDim: value }).catch((e) => say((e as Error).message));
    }, 400);
  }

  const options = ['', ...(files ?? []).map((f) => f.name)];
  const sizeOf = (name: string) => files?.find((f) => f.name === name)?.size;
  const previewVideo = current && isVideoBackground(current);

  return (
    <section className="show-title-settings bg-settings" aria-labelledby="bg-settings-title">
      <fieldset disabled={busy}>
        <div className="show-content-header">
          <h2 id="bg-settings-title">Nền màn quay</h2>
          <button type="button" className="btn small" onClick={() => input.current?.click()}>
            <UploadIcon aria-hidden="true" /> {progress === null ? 'Tải nền lên' : `Đang tải ${Math.round(progress * 100)}%`}
          </button>
          <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void add(file);
          }} />
        </div>

        <div className="bg-layout">
          <div className="bg-preview" style={previewVideo ? undefined : { backgroundImage: `url(${current ? backgroundUrl(current) : DEFAULT_BACKGROUND})` }}>
            {previewVideo && <video key={current} ref={previewRef} src={backgroundUrl(current)} autoPlay={!showBusy} muted loop playsInline />}
            <div className="bg-preview-veil" style={{ opacity: dim }} />
            <div className="bg-preview-title">
              <b>{settings.title || 'YEAR END PARTY 2026'}</b>
              <span>{settings.subtitle}</span>
            </div>
            <span className="bg-preview-spin">QUAY</span>
          </div>

          <div className="bg-side">
            <ul className="bg-options" role="list" aria-label="Các nền đã tải lên">
              {options.map((name) => {
                const size = sizeOf(name);
                return <li key={name || 'default'} className={name === current ? 'bg-option selected' : 'bg-option'}>
                  <button type="button" className="bg-pick" aria-pressed={name === current} onClick={() => void choose(name)}
                    aria-label={name ? `Dùng nền ${isVideoBackground(name) ? 'video' : 'ảnh'} ${name}` : 'Dùng nền mặc định'}>
                    <Thumb name={name} />
                    <span className="bg-option-label">
                      {name === current && <CheckIcon aria-hidden="true" />}
                      {name ? `${isVideoBackground(name) ? 'Video' : 'Ảnh'}${size ? ` · ${MB(size)}` : ''}` : 'Mặc định'}
                    </span>
                  </button>
                  {name && <button type="button" className="btn danger small icon-only bg-delete" aria-label={`Xoá nền ${name}`} title="Xoá nền" onClick={() => void remove(name)}>
                    <TrashIcon aria-hidden="true" />
                  </button>}
                </li>;
              })}
            </ul>
            {files === null && <p className="muted">Đang tải danh sách nền…</p>}

            <label className="bg-dim" htmlFor="bg-dim">
              <span>Lớp phủ tối <output htmlFor="bg-dim">{Math.round(dim * 100)}%</output></span>
              <input id="bg-dim" type="range" min={0} max={100} step={5} value={Math.round(dim * 100)}
                onChange={(e) => changeDim(Number(e.target.value) / 100)} />
            </label>
          </div>
        </div>
        <p className="muted bg-hint">
          Ảnh JPG, PNG, WebP tối đa {MB(BACKGROUND_MAX_BYTES.image)}; video MP4, WebM tối đa {MB(BACKGROUND_MAX_BYTES.video)} (phát lặp, không tiếng).
          Nên dùng khung 16:9, ít nhất 1920×1080. Nền đổi ngay trên màn chiếu khi đang chờ quay.
        </p>
      </fieldset>
    </section>
  );
}
