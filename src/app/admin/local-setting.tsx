'use client';

// Admin › Cài đặt local: a step-by-step guide that takes a machine with nothing on it to the whole show running
// locally — Node.js, the source (public on GitHub), the effect clips (kept out of the repo, served here from
// MEDIA_DIR), a .env.local (LOTTERY_LOCAL=1: no login, test list only, data/ on that machine; PORT) and the first
// run through scripts/local.mjs, which also keeps the copy up to date. Windows first, macOS beside it. The steps
// ticked off, the system and the port are kept in this browser.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, ChevronDownIcon, CopyIcon, DownloadIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons';
import { clipUrl } from '@/lib/clips';
import type { VideoQuality } from '@/lib/types';
import { versionLabel, type Version } from '@/lib/version';

const SOURCE_ZIP = 'https://github.com/s3777091/lottery/archive/refs/heads/main.zip';
const NODE_DOWNLOAD = 'https://nodejs.org/en/download';
const GUIDE_KEY = 'lottery:localGuide';

type Os = 'windows' | 'mac';
type Info = {
  version: Version | null; latest: Version | null; update: boolean;
  local: boolean;
  auth: 'off' | 'supabase' | 'missing';
  storage: 'file' | 'database';
  mediaSet: boolean;
  clips: { quality: VideoQuality; files: { name: string; size: number | null }[] }[];
};
type Line = { cmd: string; out?: string };

const MB = (b: number) => `${(b / 1048576).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} MB`;

/* ---------- building blocks ---------- */

function useCopy(): [string | null, (key: string, text: string) => void] {
  const [done, setDone] = useState<string | null>(null);
  return [done, (key, text) => {
    void navigator.clipboard?.writeText(text).then(() => { setDone(key); window.setTimeout(() => setDone((d) => (d === key ? null : d)), 1600); });
  }];
}

/** A terminal window: every command has its own copy button, the outputs are shown as comments. */
function Terminal({ os, lines, title }: { os: Os; lines: Line[]; title?: string }) {
  const [done, copy] = useCopy();
  const prompt = os === 'windows' ? 'PS>' : '$';
  const all = lines.map((l) => l.cmd).join('\n');
  return (
    <div className="lg-term">
      <div className="lg-term-bar">
        <span className="lg-term-dots" aria-hidden="true"><i /><i /><i /></span>
        <span className="lg-term-title">{title ?? (os === 'windows' ? 'Windows PowerShell' : 'Terminal')}</span>
        {lines.length > 1 && <button type="button" className="lg-term-all" onClick={() => copy('all', all)}>
          {done === 'all' ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />} {done === 'all' ? 'Đã chép' : 'Chép tất cả'}
        </button>}
      </div>
      <div className="lg-term-body">
        {lines.map((l, i) => (
          <div key={i} className="lg-term-line">
            <span className="lg-term-prompt" aria-hidden="true">{prompt}</span>
            <code>{l.cmd}</code>
            <button type="button" className="lg-term-copy" aria-label={`Chép lệnh ${l.cmd}`} title="Chép lệnh" onClick={() => copy(String(i), l.cmd)}>
              {done === String(i) ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
            </button>
            {l.out && <span className="lg-term-out">{l.out}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

const Tip = ({ children, warn }: { children: ReactNode; warn?: boolean }) => (
  <div className={warn ? 'lg-tip warn' : 'lg-tip'}>{warn && <ExclamationTriangleIcon aria-hidden="true" />}<div>{children}</div></div>
);
const K = ({ children }: { children: ReactNode }) => <kbd className="lg-kbd">{children}</kbd>;
const P = ({ children }: { children: ReactNode }) => <code className="lg-path">{children}</code>;

/** Every effect clip, both qualities, in one .zip (api/local/clips): a single download, nothing for the browser to
 *  hold back, and the machine then plays whichever quality it is set to. Single files stay listed underneath. */
function Clips({ info }: { info: Info | null }) {
  const groups = (info?.clips ?? []).map((c) => ({ quality: c.quality, files: c.files.filter((f) => f.size !== null) }))
    .filter((g) => g.files.length).sort((a, b) => (a.quality === '1080p' ? -1 : b.quality === '1080p' ? 1 : 0));
  const count = groups.reduce((a, g) => a + g.files.length, 0);
  const total = groups.reduce((a, g) => a + g.files.reduce((b, f) => b + (f.size ?? 0), 0), 0);
  const all = info?.clips.reduce((a, c) => a + c.files.length, 0) || 24;
  const label = (q: VideoQuality) => (q === '2k' ? '2K' : '1080p');
  return (
    <div className="lg-pack recommended">
      <div className="lg-pack-head">
        <div>
          <strong>Toàn bộ video hiệu ứng</strong>
          <p>{!info ? 'Đang kiểm tra…' : count
            ? `${count} video (${groups.map((g) => label(g.quality)).join(' + ')}) trong 1 file .zip · khoảng ${MB(total)}`
            : 'Máy chủ này chưa có video'}</p>
        </div>
        {count
          ? <a className="btn gold small" href="/api/local/clips" download="lottery-media.zip">
            <DownloadIcon aria-hidden="true" /> Tải cả {count} video (.zip)
          </a>
          : <button type="button" className="btn gold small" disabled><DownloadIcon aria-hidden="true" /> Tải cả {all} video (.zip)</button>}
      </div>
      {count > 0 && (
        <details className="lg-pack-files">
          <summary>Xem từng tệp <ChevronDownIcon aria-hidden="true" /></summary>
          {groups.map((g) => (
            <ul key={g.quality} role="list" aria-label={`Video ${label(g.quality)}`}>
              {g.files.map((f) => <li key={f.name}><a href={clipUrl(f.name)} download={f.name}>{f.name}</a><span>{MB(f.size!)}</span></li>)}
            </ul>
          ))}
        </details>
      )}
    </div>
  );
}

/* ---------- the steps ---------- */

type Step = { id: string; title: string; hint: string; time: string; body: ReactNode };

function PortField({ port, setPort }: { port: string; setPort: (p: string) => void }) {
  const n = Number(port), ok = Number.isInteger(n) && n >= 1024 && n <= 65535;
  return (
    <label className="lg-port">
      <span>Cổng (PORT)</span>
      <input inputMode="numeric" value={port} maxLength={5} onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} aria-invalid={!ok} />
      <small className={ok ? '' : 'warn'}>{ok ? <>Mở bằng <code>localhost:{n}</code></> : 'Từ 1024 đến 65535'}</small>
    </label>
  );
}

function steps(os: Os, info: Info | null, port: string, setPort: (p: string) => void): Step[] {
  const win = os === 'windows';
  const src = win ? 'C:\\lottery-main' : '~/lottery-main';
  const media = win ? 'C:\\lottery-media' : '~/lottery-media';
  const shell = win ? 'PowerShell' : 'Terminal';
  const p = Number(port) >= 1024 && Number(port) <= 65535 ? port : '3000';
  const openShell = win ? <><K>Start</K>, gõ <b>PowerShell</b>, <K>Enter</K></> : <><K>⌘</K> + <K>Space</K>, gõ <b>Terminal</b>, <K>Enter</K></>;
  return [
    {
      id: 'prepare', title: 'Chuẩn bị máy', hint: 'Yêu cầu tối thiểu', time: '1 phút',
      body: <>
        <ul className="lg-check">
          <li><CheckIcon aria-hidden="true" />{win ? 'Windows 10/11 64-bit' : 'macOS 12 trở lên'}, RAM 4 GB+, trống 3 GB</li>
          <li><CheckIcon aria-hidden="true" />Chrome hoặc Edge, có Internet lúc cài</li>
        </ul>
        <Tip>Mở trang này ngay trên máy cần cài để tải thẳng về máy đó.</Tip>
      </>,
    },
    {
      id: 'node', title: 'Cài Node.js', hint: 'Nền tảng chạy chương trình', time: '5 phút',
      body: <>
        <ol className="lg-sub">
          <li>Tải bản <b>LTS</b>, chọn <b>{win ? 'Windows Installer (.msi)' : 'macOS Installer (.pkg)'}</b>.
            <a className="btn gold small lg-inline-btn" href={NODE_DOWNLOAD} target="_blank" rel="noreferrer"><DownloadIcon aria-hidden="true" /> Trang tải Node.js</a></li>
          <li>Mở tệp vừa tải, bấm {win ? 'Next' : 'Continue'} đến hết, giữ mặc định.</li>
          <li>Mở {shell} ({openShell}) và kiểm tra:</li>
        </ol>
        <Terminal os={os} lines={[{ cmd: 'node -v', out: '# v22 trở lên là được' }]} />
        {win && <Tip warn>Nếu báo <i>running scripts is disabled</i>, chạy lệnh dưới, gõ <b>Y</b>:
          <Terminal os={os} lines={[{ cmd: 'Set-ExecutionPolicy -Scope CurrentUser RemoteSigned' }]} /></Tip>}
      </>,
    },
    {
      id: 'source', title: 'Tải mã nguồn', hint: `Giải nén ra ${src}`, time: '2 phút',
      body: <>
        <a className="btn gold lg-big-btn" href={SOURCE_ZIP} rel="noreferrer"><DownloadIcon aria-hidden="true" /> Tải mã nguồn (.zip)</a>
        <p>Rồi giải nén:</p>
        <Terminal os={os} lines={win
          ? [{ cmd: 'Expand-Archive "$env:USERPROFILE\\Downloads\\lottery-main.zip" -DestinationPath C:\\ -Force' }]
          : [{ cmd: 'unzip -oq ~/Downloads/lottery-main.zip -d ~' }]} />
      </>,
    },
    {
      id: 'media', title: 'Tải video hiệu ứng', hint: `Đặt vào ${media}`, time: '5 phút',
      body: <>
        <p>Một file <b>.zip</b> chứa đủ video bản 1080p và 2K: máy đặt chất lượng nào cũng có sẵn.</p>
        <div className="lg-packs one">
          <Clips info={info} />
        </div>
        {info && !info.clips.some((c) => c.files.some((f) => f.size !== null)) && <Tip warn>Máy chủ này không có video: mở trang này trên bản cloud để tải.</Tip>}
        <p>Tải xong, giải nén vào thư mục video:</p>
        <Terminal os={os} lines={win
          ? [{ cmd: 'Get-ChildItem "$env:USERPROFILE\\Downloads\\lottery-media*.zip" | ForEach-Object { Expand-Archive $_.FullName -DestinationPath C:\\lottery-media -Force }' }]
          : [{ cmd: 'for f in ~/Downloads/lottery-media*.zip; do unzip -oq "$f" -d ~/lottery-media; done' }]} />
      </>,
    },
    {
      id: 'env', title: 'Cấu hình .env.local', hint: 'Ẩn đăng nhập, chọn cổng', time: '1 phút',
      body: <>
        <PortField port={port} setPort={setPort} />
        <Terminal os={os} title={`${shell} · tạo ${win ? 'C:\\lottery-main\\.env.local' : '~/lottery-main/.env.local'}`} lines={win
          ? [{ cmd: `Set-Content -Path C:\\lottery-main\\.env.local -Value "LOTTERY_LOCAL=1","PORT=${p}","MEDIA_DIR=C:\\lottery-media"` }]
          : [{ cmd: `printf "LOTTERY_LOCAL=1\\nPORT=${p}\\nMEDIA_DIR=$HOME/lottery-media\\n" > ~/lottery-main/.env.local` }]} />
        <div className="lg-env">
          <div><code>LOTTERY_LOCAL=1</code><span>Không đăng nhập, không cloud. Chỉ có danh sách thử.</span></div>
          <div><code>PORT={p}</code><span>Cổng chạy, mở bằng <code>localhost:{p}</code>.</span></div>
          <div><code>MEDIA_DIR</code><span>Thư mục video ở bước 4.</span></div>
        </div>
      </>,
    },
    {
      id: 'run', title: 'Chạy chương trình', hint: 'Lần đầu tự cài và build', time: '~10 phút',
      body: <>
        {win
          ? <p>Vào <P>{src}</P>, <b>bấm đúp</b> <P>chay-ban-local.cmd</P>. Lần đầu sẽ tự cài và build trong vài phút, xong tự mở trang quản trị.</p>
          : <p>Trong Terminal chạy lệnh sau. Lần đầu sẽ tự cài và build trong vài phút, xong tự mở trang quản trị.</p>}
        {!win && <Terminal os={os} lines={[{ cmd: 'cd ~/lottery-main && npm run local -- --open' }]} />}
        <div className="lg-links">
          <a href={`http://localhost:${p}/admin`} target="_blank" rel="noreferrer"><span>Quản trị</span><code>localhost:{p}/admin</code></a>
          <a href={`http://localhost:${p}/lottery`} target="_blank" rel="noreferrer"><span>Màn chiếu</span><code>localhost:{p}/lottery</code></a>
        </div>
        <Tip warn>Giữ cửa sổ đen mở trong suốt buổi quay số. Đóng cửa sổ là tắt chương trình.</Tip>
      </>,
    },
    {
      id: 'daily', title: 'Cập nhật và sao lưu', hint: 'Tự cập nhật mỗi lần mở', time: '1 phút',
      body: <>
        <ul className="lg-check">
          <li><CheckIcon aria-hidden="true" />Mỗi lần mở, chương trình tự kiểm tra bản mới trên GitHub và cập nhật. Dữ liệu được giữ nguyên.</li>
          <li><CheckIcon aria-hidden="true" />Sao lưu: chép thư mục <P>{win ? 'C:\\lottery-main\\data' : '~/lottery-main/data'}</P>.</li>
          <li><CheckIcon aria-hidden="true" />Màn chiếu: mở trang màn chiếu, kéo sang màn hình chiếu, bấm <K>F</K>.</li>
        </ul>
      </>,
    },
  ];
}

const FAQ: [string, ReactNode][] = [
  ['Không mở được trang', <>Chương trình chưa chạy: mở lại <code>chay-ban-local.cmd</code> (macOS: lệnh ở bước 6) và đợi chữ “Ready”.</>],
  ['Báo cổng đang bận', <>Đổi <code>PORT</code> trong <code>.env.local</code> sang số khác, ví dụ <code>1820</code>, rồi mở lại.</>],
  ['Không có video hiệu ứng', <>Kiểm tra <code>MEDIA_DIR</code> và giữ nguyên tên tệp video, rồi mở lại chương trình.</>],
  ['Vẫn hiện màn đăng nhập', <>Tệp phải tên đúng <code>.env.local</code> (không có đuôi <code>.txt</code>), nằm cạnh <code>package.json</code>.</>],
];

/* ---------- the page ---------- */

export function LocalSetting() {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState('');
  const [os, setOs] = useState<Os>('windows');
  const [done, setDone] = useState<string[]>([]);
  const [current, setCurrent] = useState(0);
  const [port, setPortState] = useState('3000');

  useEffect(() => {
    fetch('/api/local', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then(setInfo)
      .catch(() => setError('Không đọc được thông tin máy chủ.'));
    try {
      const saved = JSON.parse(window.localStorage.getItem(GUIDE_KEY) || '{}');
      if (Array.isArray(saved.done)) setDone(saved.done.filter((d: unknown) => typeof d === 'string'));
      if (typeof saved.port === 'string' && /^\d{1,5}$/.test(saved.port)) setPortState(saved.port);
      setOs(saved.os === 'mac' || saved.os === 'windows' ? saved.os : /Mac/i.test(navigator.platform) ? 'mac' : 'windows');
    } catch { /* starts fresh */ }
  }, []);
  const remember = (next: { done?: string[]; os?: Os; port?: string }) => {
    try { window.localStorage.setItem(GUIDE_KEY, JSON.stringify({ done: next.done ?? done, os: next.os ?? os, port: next.port ?? port })); } catch { /* kept for this visit */ }
  };
  const setPort = (v: string) => { setPortState(v); remember({ port: v }); };

  // both systems' steps are laid out (only one shown), so switching Windows / macOS does not resize the card either
  const both = useMemo(() => ({ windows: steps('windows', info, port, setPort), mac: steps('mac', info, port, setPort) }), [info, port]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = both[os];
  const step = list[current];
  const finished = list.filter((s) => done.includes(s.id)).length;
  const toggle = (id: string, on: boolean) => {
    const next = on ? [...new Set([...done, id])] : done.filter((d) => d !== id);
    setDone(next); remember({ done: next });
  };
  const completeAndNext = () => {
    toggle(step.id, true);
    if (current < list.length - 1) setCurrent(current + 1);
  };
  const pct = Math.round((finished / list.length) * 100);
  const R = 26, C = 2 * Math.PI * R;

  return (
    <section className="panel lg" aria-labelledby="lg-title">
      <header className="lg-hero">
        <div className="lg-hero-text">
          <span className="lg-eyebrow">Cài đặt local</span>
          <h2 id="lg-title">Cài trên máy mới</h2>
          <p>Chạy trên chính máy của bạn: không đăng nhập, không cloud, chỉ có danh sách thử.</p>
          <div className="lg-chips">
            <span>~20 phút</span><span>3 GB trống</span><span>Tự cập nhật</span>
          </div>
        </div>
        <div className="lg-ring" role="img" aria-label={`Đã xong ${finished} trên ${list.length} bước`}>
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r={R} className="track" />
            <circle cx="32" cy="32" r={R} className="bar" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} />
          </svg>
          <div><strong>{finished}/{list.length}</strong><span>bước xong</span></div>
        </div>
      </header>

      <div className="lg-server" role="status">
        {error ? <p className="warn">{error}</p> : !info ? ['Máy chủ này', 'Phiên bản', 'Đăng nhập', 'Video hiệu ứng'].map((k) => (
          <div key={k} aria-busy="true"><span>{k}</span><strong className="muted">…</strong></div>
        )) : <>
          <div><span>Máy chủ này</span><strong className={info.local ? 'on' : ''}>{info.local ? 'Bản local' : 'Bản cloud'}</strong></div>
          <div><span>Phiên bản</span><strong title={info.version?.subject}>{info.version ? versionLabel(info.version) : 'Không rõ'}</strong>
            {info.update && info.latest && <em className="lg-new" title={`${versionLabel(info.latest)} · ${info.latest.subject}`}>Có bản mới</em>}</div>
          <div><span>Đăng nhập</span><strong>{info.auth === 'off' ? 'Đã tắt' : info.auth === 'supabase' ? 'Supabase' : 'Chưa cấu hình'}</strong></div>
          <div><span>Video hiệu ứng</span><strong>{info.clips.map((c) => `${c.quality === '2k' ? '2K' : '1080p'} ${c.files.filter((f) => f.size !== null).length}/${c.files.length}`).join(' · ')}</strong></div>
        </>}
      </div>

      <div className="lg-toolbar">
        <span>Máy cần cài chạy</span>
        <div className="lg-seg" role="radiogroup" aria-label="Hệ điều hành của máy cần cài">
          {([['windows', 'Windows'], ['mac', 'macOS']] as [Os, string][]).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={os === k} className={os === k ? 'on' : ''} onClick={() => { setOs(k); remember({ os: k }); }}>{l}</button>
          ))}
        </div>
      </div>

      <div className="lg-body">
        <nav className="lg-rail" aria-label="Các bước cài đặt">
          <ol>
            {list.map((s, i) => {
              const isDone = done.includes(s.id);
              return (
                <li key={s.id} className={`${isDone ? 'done' : ''}${i === current ? ' current' : ''}`}>
                  <button type="button" onClick={() => setCurrent(i)} aria-current={i === current ? 'step' : undefined}>
                    <span className="lg-dot">{isDone ? <CheckIcon aria-hidden="true" /> : i + 1}</span>
                    <span className="lg-rail-text"><strong>{s.title}</strong><small>{s.hint}</small></span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <article className="lg-card" aria-labelledby="lg-step-title">
          <div className="lg-card-head">
            <span>Bước {current + 1}/{list.length} · {step.time}</span>
            <label className="lg-done-toggle">
              <input type="checkbox" checked={done.includes(step.id)} onChange={(e) => toggle(step.id, e.target.checked)} /> Đã xong
            </label>
          </div>
          <h3 id="lg-step-title">{step.title}</h3>
          {/* every step sits in the same cell, the card as tall as the tallest one: changing step moves nothing */}
          <div className="lg-panes">
            {(['windows', 'mac'] as Os[]).flatMap((o) => both[o].map((s, i) => {
              const on = o === os && i === current;
              return <div key={`${o}-${s.id}`} className={on ? 'lg-card-body on' : 'lg-card-body'} aria-hidden={!on} inert={!on}>{s.body}</div>;
            }))}
          </div>
          <div className="lg-card-foot">
            <button type="button" className="btn ghost small" disabled={current === 0} onClick={() => setCurrent(current - 1)}>
              <ArrowLeftIcon aria-hidden="true" /> Bước trước
            </button>
            <button type="button" className="btn gold small" onClick={completeAndNext}>
              {current < list.length - 1 ? <>Xong, sang bước {current + 2} <ArrowRightIcon aria-hidden="true" /></> : <><CheckIcon aria-hidden="true" /> Hoàn tất</>}
            </button>
          </div>
        </article>
      </div>

      <section className="lg-faq" aria-labelledby="lg-faq-title">
        <h3 id="lg-faq-title">Sự cố thường gặp</h3>
        {FAQ.map(([q, a]) => (
          <details key={q}><summary>{q}<ChevronDownIcon aria-hidden="true" /></summary><p>{a}</p></details>
        ))}
      </section>

      <p className="screen-setting-notice warn lg-warning">
        <ExclamationTriangleIcon aria-hidden="true" />
        <span>Bản local không có đăng nhập và chỉ mở được trên chính máy đó. Không bật <code>LOTTERY_LOCAL=1</code> trên máy chủ cloud.</span>
      </p>
    </section>
  );
}
