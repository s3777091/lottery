'use client';

import CardPreview from './card-preview';
import FolkPreview from './folk-preview';
import { departmentChances, rebalanceDepartment } from '@/lib/eligibility';
import { DesktopIcon, ExitIcon, EyeClosedIcon, EyeOpenIcon, PlusIcon, ResetIcon, TrashIcon } from '@radix-ui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CardPlanEntry, EffectPlanEntry, ListMode, Settings, Person, State, VideoQuality } from '@/lib/types';
import { LIST_LABEL, LIST_MODES, EFFECT_LABEL, GROUP_DRAW_CHOICES, SINGLE_DRAW_CHOICES, TIERS, TIER_LABEL, VIDEO_QUALITIES, groupDrawChoice, isSingleDrawChoice, isTier, isWinnerCount, usesFolkPrint } from '@/lib/types';
import { clearPackage, clipFiles, downloadPackage, packageStatus, type PackageStatus } from '@/lib/clips';
import { machineQuality, setMachineQuality } from '@/lib/quality';
import { guessNameColumn, guessEnglishNameColumn, guessDepartmentColumn, parseFile, type Table } from '@/lib/parse';

type Tab = 'people' | 'prizes' | 'results' | 'odds' | 'show';

async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  // GETs revalidate via ETag (304 when unchanged); writes always go to the server.
  const r = await fetch(url, { method, cache: method === 'GET' ? 'no-cache' : 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  // Session ended (signed out elsewhere or refresh token expired): back to the login page.
  if (r.status === 401) { window.location.href = '/login?next=/admin'; throw new Error('Phiên đăng nhập đã hết hạn.'); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Lỗi máy chủ');
  return j as T;
}

function SignedInUser() {
  const [email, setEmail] = useState('');
  useEffect(() => { fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).then((d) => setEmail(d.user?.email || '')).catch(() => {}); }, []);
  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/login';
  }
  return (
    <>
      {email && <span className="toolbar-email" title={email}>{email}</span>}
      <button className="icon-btn" onClick={logout} aria-label="Đăng xuất" title="Đăng xuất"><ExitIcon width={16} height={16} aria-hidden="true" /></button>
    </>
  );
}

/** Two buttons: the rehearsal list and the uploaded real list. Each keeps its own results. */
function ListSwitch({ state, onChange, say }: { state: State; onChange: (s: State) => void; say: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function pick(mode: ListMode) {
    if (mode === state.mode || busy) return;
    const target = state.lists[mode];
    if (!window.confirm(`Chuyển sang ${LIST_LABEL[mode].toLowerCase()} (${target.people.toLocaleString('vi-VN')} người, ${target.winners} đã trúng)?
Màn chiếu sẽ quay theo danh sách này từ lượt tiếp theo.`)) return;
    setBusy(true);
    try {
      onChange(await api<State>('/api/state', 'PUT', { mode }));
      say(`Đang dùng ${LIST_LABEL[mode].toLowerCase()}.`);
    } catch (e) { say((e as Error).message); }
    setBusy(false);
  }
  // Saved on its own (not with "Lưu cài đặt") so it acts like a switch.
  const badgeOn = state.settings.showModeBadge !== false;
  async function toggleBadge() {
    setBusy(true);
    try {
      onChange(await api<State>('/api/state', 'PUT', { settings: { showModeBadge: !badgeOn } }));
      say(badgeOn ? 'Đã ẩn nhãn "CHẾ ĐỘ THỬ" trên màn chiếu.' : 'Đã hiện nhãn "CHẾ ĐỘ THỬ" trên màn chiếu.');
    } catch (e) { say((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="list-tools">
      <div className={`seg seg-${state.mode}`} role="radiogroup" aria-label="Chọn danh sách">
        <span className="seg-thumb" aria-hidden="true" />
        {LIST_MODES.map((mode) => (
          <button key={mode} role="radio" aria-checked={state.mode === mode} className={state.mode === mode ? 'on' : ''} disabled={busy}
            title={`${LIST_LABEL[mode]}: ${state.lists[mode].people.toLocaleString('vi-VN')} người · ${state.lists[mode].winners} đã trúng`}
            onClick={() => pick(mode)}>
            <span className={`seg-dot ${mode}`} aria-hidden="true" />
            {mode === 'test' ? 'Thử' : 'Thật'}
            <span className="seg-count">{state.lists[mode].people.toLocaleString('vi-VN')}</span>
          </button>
        ))}
      </div>
      <button className={`badge-toggle${badgeOn ? ' on' : ''}`} disabled={busy} onClick={toggleBadge} aria-pressed={badgeOn}
        title={badgeOn ? 'Đang hiện nhãn "CHẾ ĐỘ THỬ" trên màn chiếu — bấm để ẩn' : 'Đang ẩn nhãn "CHẾ ĐỘ THỬ" — bấm để hiện'}>
        {badgeOn ? <EyeOpenIcon aria-hidden="true" /> : <EyeClosedIcon aria-hidden="true" />}
        <span>Nhãn thử</span>
      </button>
    </div>
  );
}

export default function AdminPage() {
  const [state, setState] = useState<State | null>(null);
  const [tab, setTab] = useState<Tab>('people');
  const [msg, setMsg] = useState('');
  const say = (m: string) => { setMsg(m); window.setTimeout(() => setMsg(''), 3500); };

  const reload = useCallback(async () => {
    try {
      const next = await api<State>('/api/state');
      setState((previous) => previous?.version === next.version && previous.drawCount === next.drawCount ? previous : next);
    } catch { /* Retain the last loaded state during temporary connection failures. */ }
  }, []);
  useEffect(() => {
    reload();
    const id = window.setInterval(() => { if (!document.hidden) reload(); }, 4000);
    const onVisible = () => { if (!document.hidden) reload(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [reload]);

  if (!state) return <main className="admin"><p className="muted">Đang tải…</p></main>;

  return (
    <main className="admin">
      <header className="admin-head">
        <div>
          <h1>Quản trị quay số</h1>
          <p className="muted">{LIST_LABEL[state.mode]}: {state.people.length.toLocaleString('vi-VN')} người · {state.winners.length} đã trúng</p>
        </div>
        <div className="admin-toolbar">
          <ListSwitch state={state} onChange={setState} say={say} />
          <span className="toolbar-sep" aria-hidden="true" />
          <SignedInUser />
          <a className="icon-btn gold" href="/lottery" target="_blank" rel="noreferrer" aria-label="Mở màn chiếu" title="Mở màn chiếu"><DesktopIcon width={18} height={18} aria-hidden="true" /></a>
        </div>
      </header>
      <nav className="admin-tabs">
        {([['people', 'Danh sách người chơi'], ['prizes', 'Nội dung thẻ'], ['results', 'Kết quả'], ['odds', 'Tỷ lệ'], ['show', 'Màn chiếu & cài đặt']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </nav>
      {tab === 'people' && <PeopleTab state={state} onSaved={(s) => { setState(s); say('Đã lưu danh sách.'); }} say={say} />}
      {tab === 'prizes' && <PrizesTab />}
      {tab === 'results' && <ResultsTab state={state} onChange={setState} />}
      {tab === 'odds' && <OddsTab state={state} onChange={setState} say={say} />}
      {tab === 'show' && <ShowTab state={state} onChange={setState} say={say} />}
      {msg && <div className="toast">{msg}</div>}
    </main>
  );
}

/* ---------------- People ---------------- */
function PeopleTab({ state, onSaved, say }: { state: State; onSaved: (s: State) => void; say: (m: string) => void }) {
  const [table, setTable] = useState<Table | null>(null);
  const [file, setFile] = useState('');
  const [nameCol, setNameCol] = useState(0);
  const [englishNameCol, setEnglishNameCol] = useState(-1);
  const [departmentCol, setDepartmentCol] = useState(-1);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const t = await parseFile(f);
      if (!t.rows.length) { say('File không có dữ liệu.'); return; }
      const nc = guessNameColumn(t);
      setTable(t);
      setFile(f.name);
      setNameCol(nc);
      setEnglishNameCol(guessEnglishNameColumn(t));
      setDepartmentCol(guessDepartmentColumn(t));
    } catch (e) {
      say((e as Error).message);
    }
  };

  const people: Person[] = useMemo(() => {
    if (!table) return [];
    const seen = new Map<string, number>();
    return table.rows
      .filter((r) => r[nameCol]?.trim())
      .map((r) => {
        const name = r[nameCol].trim().replace(/\s+/g, ' ');
        const englishName = r[englishNameCol]?.trim().replace(/\s+/g, ' ') || '';
        const department = r[departmentCol]?.trim() || '';
        const key = `${name}|${englishName}|${department}`;
        const n = (seen.get(key) || 0) + 1;
        seen.set(key, n);
        return { id: `${key}#${n}`, name, englishName, department };
      });
  }, [table, nameCol, englishNameCol, departmentCol]);

  const save = async () => {
    setBusy(true);
    try {
      onSaved(await api<State>('/api/state', 'PUT', { people, sourceFile: file }));
      setTable(null);
    } catch (e) { say((e as Error).message); }
    setBusy(false);
  };

  const list = state.people.filter((p) => !q || `${p.name} ${p.englishName} ${p.department}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <section className="panel">
      <div className="upload">
        <label className="drop">
          <input type="file" accept=".xlsx,.csv,.tsv,.txt" onChange={(e) => onFile(e.target.files?.[0])} />
          <b>Chọn file cho {LIST_LABEL[state.mode].toLowerCase()} (.xlsx hoặc .csv)</b>
          <span>STT · Họ và Tên · English Name · Phòng Ban. English Name hiển thị trên video; phòng ban là văn bản.</span>
        </label>
      </div>

      {table && (
        <div className="preview">
          <div className="row wrap">
            <label className="field inline"><span>Cột họ tên</span>
              <select value={nameCol} onChange={(e) => setNameCol(Number(e.target.value))}>
                {table.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
              </select>
            </label>
            {([['English Name', englishNameCol, setEnglishNameCol], ['Phòng Ban', departmentCol, setDepartmentCol]] as const).map(([label, value, setValue]) => (
              <label className="field inline" key={label}><span>{label}</span>
                <select value={value} onChange={(e) => setValue(Number(e.target.value))}>
                  <option value={-1}>Chọn cột</option>
                  {table.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
            ))}
          </div>
          {people.some((p) => !p.englishName) && <p className="warn">Vui lòng điền English Name cho mọi người trước khi lưu.</p>}
          <table className="grid">
            <thead><tr><th>STT</th><th>Họ và Tên</th><th>English Name</th><th>Phòng Ban</th></tr></thead>
            <tbody>
              {people.slice(0, 12).map((p, i) => <tr key={p.id}><td>{i + 1}</td><td><b>{p.name}</b></td><td>{p.englishName || '—'}</td><td className="muted">{p.department}</td></tr>)}
            </tbody>
          </table>
          <div className="row">
            <button className="btn gold" disabled={busy || !people.length || englishNameCol < 0 || departmentCol < 0 || new Set([nameCol, englishNameCol, departmentCol]).size !== 3 || people.some((p) => !p.englishName)} onClick={save}>Lưu {people.length.toLocaleString('vi-VN')} người từ “{file}”</button>
            <button className="btn ghost" onClick={() => setTable(null)}>Huỷ</button>
            {state.winners.length > 0 && <span className="warn">Lưu danh sách mới sẽ giữ kết quả đã quay, nhưng người vắng mặt được đặt lại.</span>}
          </div>
        </div>
      )}

      <div className="row between">
        <h2>{LIST_LABEL[state.mode]} <small className="muted">{state.people.length.toLocaleString('vi-VN')} người</small></h2>
        <input className="search" placeholder="Tìm tên…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {state.people.length === 0 ? (
        <p className="empty">Chưa có người tham gia. Hãy tải file XLSX/CSV ở trên.</p>
      ) : (
        <table className="grid">
          <thead><tr><th>STT</th><th>Họ và Tên</th><th>English Name</th><th>Phòng Ban</th></tr></thead>
          <tbody>
            {list.slice(0, 300).map((p, i) => {
              return (
                <tr key={p.id}>
                  <td>{i + 1}</td><td>{p.name}</td><td>{p.englishName || '—'}</td><td className="muted">{p.department}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {list.length > 300 && <p className="muted">… và {list.length - 300} người nữa (dùng ô tìm kiếm).</p>}
    </section>
  );
}

/* ---------------- Prizes ---------------- */
function PrizesTab() {
  return <section className="panel">
    <div className="prize-card-previews">
      {TIERS.map((tier) => <CardPreview key={tier} name="Thẻ người trúng" tier={tier} />)}
      <FolkPreview />
    </div>
  </section>;
}

/* ---------------- Results ---------------- */
function ResultsTab({ state, onChange }: { state: State; onChange: (s: State) => void }) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportBoth = async () => {
    setExporting(true);
    setExportError('');
    try {
      const files = await Promise.all(['csv', 'xlsx'].map(async (format) => {
        const response = await fetch(`/api/export?format=${format}`);
        if (!response.ok) throw new Error('Export failed');
        return { format, blob: await response.blob() };
      }));
      for (const { format, blob } of files) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `danh-sach-trung-giai${state.mode === 'test' ? '-thu' : ''}.${format}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch {
      setExportError('Không thể xuất file. Vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  };
  const act = async (body: unknown, message: string) => {
    if (!window.confirm(message)) return;
    onChange(await api<State>('/api/action', 'POST', body));
  };
  return <section className="panel">
    <div className="row">
      <button className="btn gold" disabled={exporting} onClick={exportBoth}>{exporting ? 'Đang xuất…' : 'Xuất cả CSV và XLSX'}</button>
      <a className="btn ghost" href="/api/export?format=csv">Tải CSV</a>
      <a className="btn ghost" href="/api/export?format=xlsx">Tải XLSX</a>
      <button className="btn danger" onClick={() => act({ type: 'resetWinners' }, 'Xoá toàn bộ kết quả?')}>Xoá toàn bộ kết quả</button>
    </div>
    {exportError && <p role="alert">{exportError}</p>}
    {state.winners.length === 0 ? <p className="empty">Chưa có người trúng.</p> : <table className="grid">
      <thead><tr><th>STT</th><th>Họ và Tên</th><th>English Name</th><th>Phòng Ban</th><th>Phần thưởng</th><th>Thời gian</th><th></th></tr></thead>
      <tbody>{state.winners.map((w, i) => <tr key={w.drawId}>
        <td>{i + 1}</td><td>{w.name}</td><td>{w.englishName}</td><td>{w.department}</td><td>{w.prizeDescription}</td>
        <td>{new Date(w.time).toLocaleTimeString('vi-VN')}</td>
        <td className="actions"><button className="btn ghost small" onClick={() => act({ type: 'absent', drawId: w.drawId }, w.name + ' vắng mặt?')}>Vắng mặt</button>
        <button className="btn danger small" onClick={() => act({ type: 'deleteWinner', drawId: w.drawId }, 'Xoá kết quả của ' + w.name + '?')}>Xoá</button></td>
      </tr>)}</tbody>
    </table>}
  </section>;
}

/* ---------------- Department odds ---------------- */
function OddsTab({ state, onChange, say }: { state: State; onChange: (s: State) => void; say: (m: string) => void }) {
  const [settings, setSettings] = useState(state.settings);
  const chances = departmentChances({ ...state, settings });
  const save = async (departmentWeights: State['settings']['departmentWeights']) => {
    try {
      const next = await api<State>('/api/state', 'PUT', { settings: { departmentWeights } });
      setSettings(next.settings);
      onChange(next);
      say('Đã lưu tỷ lệ.');
    } catch (e) { say((e as Error).message); }
  };
  return (
    <section className="panel">
      <div>
        <h2>Tỷ lệ trúng theo đội/phòng ban</h2>
        <p className="muted small">Bảng hiển thị tỷ lệ cho lần chọn kế tiếp. Nếu một lượt có nhiều người trúng, hệ thống tính lại tỷ lệ sau mỗi người được chọn.</p>
        <table className="grid"><thead><tr><th>Đội/phòng ban</th><th>Đã trúng</th><th>Còn hợp lệ</th><th>Tỷ lệ trúng</th><th>Trạng thái</th></tr></thead>
          <tbody>{chances.map((g) => <tr key={g.name}><td>{g.name}</td>
            <td>{g.wonCount}</td><td>{g.eligible}</td>
            <td><div className="department-percent"><input type="text" inputMode="decimal" aria-label={g.name + ' (%)'} key={`${g.key}:${g.percent}`} defaultValue={g.percent.toFixed(2).replace('.', ',')} disabled={!g.eligible || chances.filter((x) => x.eligible > 0).length === 1} onBlur={(e) => {
              const displayed = g.percent.toFixed(2).replace('.', ',');
              const text = e.target.value.trim().replace('.', ',');
              if (text === displayed) { e.target.value = displayed; return; }
              const value = Number(text.replace(',', '.'));
              if (/^\d{1,3}(,\d{1,2})?$/.test(text) && value >= 0 && value <= 100) {
                e.target.value = value.toFixed(2).replace('.', ',');
                setSettings({ ...settings, departmentWeights: rebalanceDepartment(chances, g.key, value) });
              } else e.target.value = displayed;
            }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><span>%</span></div></td>
            <td className={!g.eligible ? 'warn' : 'muted'}>{g.eligible ? (g.wonCount > 0 ? `Đang tham gia · đã trúng ${g.wonCount} người` : 'Đang tham gia') : 'Không còn người hợp lệ'}</td></tr>)}</tbody>
        </table>
        <div className="row">
          <button className="btn gold" onClick={() => save(settings.departmentWeights || {})}>Lưu tỷ lệ</button>
          <button className="btn ghost" onClick={() => setSettings({ ...settings, departmentWeights: {} })}>Cân bằng giữa các đội</button>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Show control & settings ---------------- */
function ShowTab({ state, onChange, say }: { state: State; onChange: (s: State) => void; say: (m: string) => void }) {
  const [settings, setSettings] = useState(state.settings);
  return (
    <section className="panel">
      <div>
        <h2>Cài đặt</h2>
        <EffectPackage fallback={settings.videoQuality || '2k'} />
        <label className="field"><span>Tiêu đề</span><input value={settings.title} onChange={(e) => setSettings({ ...settings, title: e.target.value })} /></label>
        <label className="field"><span>Dòng phụ</span><input value={settings.subtitle} onChange={(e) => setSettings({ ...settings, subtitle: e.target.value })} /></label>
        <DrawPlanEditor state={state} settings={settings} setSettings={setSettings} />
        <label className="check">
          <input type="checkbox" checked={Boolean(settings.hideWinnerName)} onChange={(e) => setSettings({ ...settings, hideWinnerName: e.target.checked })} />
          <span>Ẩn tên được chọn — bật thì cảnh cuối video không hiện tên (cả 2 hiệu ứng), tên chỉ lộ ở thẻ kết quả</span>
        </label>
        <div className="row">
          <button className="btn gold" onClick={async () => {
            // nextEffect belongs to the projector/live picker; never overwrite it with this tab's stale copy.
            const { nextEffect: _live, showModeBadge: _badge, departmentWeights: _weights, ...rest } = settings;
            void _live; void _badge; void _weights;
            try {
              onChange(await api<State>('/api/state', 'PUT', { settings: rest }));
              say('Đã lưu cài đặt.');
            } catch (e) { say((e as Error).message); }
          }}>Lưu cài đặt</button>
          <button className="btn danger" onClick={async () => {
            if (!window.confirm(`Khôi phục cài đặt mặc định và xoá ${LIST_LABEL[state.mode].toLowerCase()} cùng kết quả của nó? Danh sách còn lại giữ nguyên.`)) return;
            const reset = await api<State>('/api/action', 'POST', { type: 'resetAll' });
            setSettings(reset.settings);
            onChange(reset);
          }}>Khôi phục mặc định</button>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Effects package on this machine ---------------- */
const MB = (b: number) => `${Math.round(b / 1048576).toLocaleString('vi-VN')} MB`;

// Downloads every effect clip once into this browser, so the show plays them from disk instead of
// streaming them over the venue network (which stutters whenever the network dips).
// Each machine picks the clips it plays: 2K, or 1080p for a weak machine. The choice and the package
// both live in this browser, so the show page on this machine follows them.
const PACKAGE_SIZE: Record<VideoQuality, string> = { '2k': 'khoảng 300 MB', '1080p': 'khoảng 160 MB' };
const QUALITY_NAME: Record<VideoQuality, string> = { '2k': '2K', '1080p': '1080p' };
const QUALITY_DETAIL: Record<VideoQuality, string> = { '2k': '2560×1440 · nét nhất', '1080p': '1920×1080 · nhẹ hơn' };
function EffectPackage({ fallback }: { fallback: VideoQuality }) {
  const [playbackQuality, setPlaybackQuality] = useState<VideoQuality>(fallback);
  const [busy, setBusy] = useState<VideoQuality | null>(null);
  useEffect(() => {
    const sync = () => setPlaybackQuality(machineQuality() || fallback);
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [fallback]);

  const activate = (quality: VideoQuality) => {
    setMachineQuality(quality);
    setPlaybackQuality(quality);
  };

  return (
    <fieldset className="department-settings effect-package">
      <legend>Gói hiệu ứng trên máy này</legend>
      <div className="pkg-options">
        {VIDEO_QUALITIES.map((quality) => (
          <EffectPackageCard key={quality} quality={quality} selected={quality === playbackQuality}
            busy={busy !== null} setBusy={setBusy} activate={activate} />
        ))}
      </div>
    </fieldset>
  );
}

type PackageCardProps = {
  quality: VideoQuality;
  selected: boolean;
  busy: boolean;
  setBusy: (quality: VideoQuality | null) => void;
  activate: (quality: VideoQuality) => void;
};

function EffectPackageCard({ quality, selected, busy, setBusy, activate }: PackageCardProps) {
  const [status, setStatus] = useState<PackageStatus | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    packageStatus(quality).then((result) => { if (current) setStatus(result); })
      .catch(() => { if (current) setError('Không đọc được gói đã lưu. Hãy thử lại.'); });
    return () => { current = false; };
  }, [quality, revision]);
  useEffect(() => {
    const refresh = () => setRevision((n) => n + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  const ready = status !== null && status.stored === status.total;
  const active = ready && selected;
  const name = QUALITY_NAME[quality];
  const partial = !ready && Boolean(status?.stored);

  async function usePackage() {
    setBusy(quality);
    setError('');
    try {
      if (!ready) {
        setProgress({ done: 0, total: 0 });
        await downloadPackage(quality, (done, total) => setProgress({ done, total }));
      }
      const latest = await packageStatus(quality);
      setStatus(latest);
      if (latest.stored !== latest.total) throw new Error('Gói chưa đủ video. Hãy tải phần còn thiếu.');
      activate(quality);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không dùng được gói. Hãy thử lại.');
    } finally {
      setProgress(null);
      setBusy(null);
      setRevision((n) => n + 1);
    }
  }

  async function removePackage() {
    setBusy(quality);
    setError('');
    try {
      await clearPackage(quality);
      setStatus(await packageStatus(quality));
    } catch {
      setError('Không xoá được gói. Hãy thử lại.');
    } finally {
      setBusy(null);
      setRevision((n) => n + 1);
    }
  }

  const badge = progress ? 'Đang tải' : active ? 'Đang dùng' : ready ? 'Đã tải'
    : status ? 'Cần tải' : error ? 'Chưa xác định' : 'Đang kiểm tra';
  const action = ready ? `Dùng ${name} khi quay` : partial ? 'Tải tiếp và dùng' : `Tải và dùng ${name}`;
  return (
    <section className={`pkg-option${active ? ' pkg-active' : ''}`} aria-label={`Gói ${name}`}>
      <div className="pkg-option-head">
        <strong>{name}</strong>
        <span className={`pkg-badge ${active ? 'active' : status && !ready ? 'needs-download' : ''}`} role="status">{badge}</span>
      </div>
      <span className="pkg-option-detail">{QUALITY_DETAIL[quality]}</span>
      <span className="pkg-option-meta">{partial ? `Đã tải ${status?.stored}/${status?.total} video` : `${clipFiles(quality).length} video`} · {ready ? MB(status.bytes) : PACKAGE_SIZE[quality]}</span>
      {progress && <div className="pkg-progress">
        <progress aria-label={`Đang tải ${name}`} value={progress.total ? progress.done : undefined} max={progress.total || 1} />
        <small>{progress.total ? `${MB(progress.done)} / ${MB(progress.total)}` : 'Đang chuẩn bị…'}</small>
      </div>}
      {error && <span className="warn small" role="alert">{error}</span>}
      <div className="pkg-actions">
        {!active && !progress && <button type="button" className="btn gold small" disabled={busy || (!status && !error)} onClick={usePackage}>{action}</button>}
        {Boolean(status?.stored) && !progress && <button type="button" className="btn ghost small" disabled={busy} aria-label={`Xoá gói ${name}`} onClick={removePackage}>Xoá gói</button>}
      </div>
    </section>
  );
}

/* ---------------- Per-draw settings ---------------- */
function DrawPlanEditor({ state, settings, setSettings }: {
  state: State; settings: Settings; setSettings: (s: Settings) => void;
}) {
  const done = state.drawCount;
  const plan = settings.effectPlan ?? [];
  const counts = settings.winnerCountPlan ?? [];
  const cards = settings.cardPlan ?? [];
  const [visibleThrough, setVisibleThrough] = useState(0);
  const lastRound = Math.max(done + 1, plan.length, counts.length, cards.length, visibleThrough);

  const setEntry = (index: number, value: EffectPlanEntry) => {
    const copy: EffectPlanEntry[] = plan.slice();
    while (copy.length <= index) copy.push('');
    copy[index] = value;
    setSettings({ ...settings, effectPlan: copy });
  };
  const withCard = (index: number, value: CardPlanEntry) => {
    const copy: CardPlanEntry[] = cards.slice();
    while (copy.length <= index) copy.push('');
    copy[index] = value;
    while (copy.length && !copy[copy.length - 1]) copy.pop();
    return copy;
  };
  const setCount = (index: number, count: number | null) => {
    const copy = counts.slice();
    while (copy.length <= index) copy.push(null);
    copy[index] = count;
    while (copy.length && copy[copy.length - 1] === null) copy.pop();
    // A card choice means nothing to a print round and the other way round, so switching kinds starts fresh.
    const toPrint = usesFolkPrint(count ?? 1);
    const switched = usesFolkPrint(counts[index] ?? 1) !== toPrint;
    // Only Pháo Hoa Đêm Xuân leads into the print: a group round keeps the chosen Nam/Nữ on that effect.
    const effect = plan[index];
    const effectPlan = toPrint && effect && isSingleDrawChoice(effect) && effect !== groupDrawChoice(effect)
      ? (() => { const p: EffectPlanEntry[] = plan.slice(); p[index] = groupDrawChoice(effect); return p; })()
      : plan;
    setSettings({ ...settings, winnerCountPlan: copy, effectPlan, ...(switched ? { cardPlan: withCard(index, '') } : {}) });
  };
  const setCard = (index: number, value: CardPlanEntry) => setSettings({ ...settings, cardPlan: withCard(index, value) });
  // Remove one upcoming round: later rounds shift up one place.
  const removeRound = (index: number) => {
    const p = plan.slice(); const c = counts.slice(); const t = cards.slice();
    p.splice(index, 1); c.splice(index, 1); t.splice(index, 1);
    while (c.length && c[c.length - 1] == null) c.pop();
    while (p.length && !p[p.length - 1]) p.pop();
    while (t.length && !t[t.length - 1]) t.pop();
    setVisibleThrough(Math.max(0, lastRound - 1));
    setSettings({ ...settings, effectPlan: p, winnerCountPlan: c, cardPlan: t });
  };

  return (
    <fieldset className="department-settings effect-plan">
      <legend>Nâng cấp lượt rút</legend>
      <p className="muted small effect-plan-hint">Lượt 1 người kết thúc bằng <b>thẻ</b>. Lượt từ 2 người trở lên chỉ chạy <b>Pháo Hoa Đêm Xuân</b> (Nam/Nữ) — hiệu ứng duy nhất khớp tranh — rồi nối thẳng sang <b>tranh Rước rồng</b>, danh sách hiện trên vải cờ.</p>
      <table className="grid">
        <thead><tr><th>Lượt</th><th>Số người</th><th>Hiệu ứng</th><th>Thẻ / Tranh</th><th aria-label="Xoá lượt"></th></tr></thead>
        <tbody>
          {Array.from({ length: lastRound - done }, (_, k) => {
            const i = done + k;
            const usesPrint = usesFolkPrint(counts[i] ?? 1);
            const scripted = plan[i] ?? '';
            const value = usesPrint && isSingleDrawChoice(scripted) ? groupDrawChoice(scripted) : scripted;
            return <tr key={i} className={k === 0 ? 'effect-next-row' : undefined}>
              <td><span className="round-no">{i + 1}</span>{k === 0 && <span className="round-next">Tiếp theo</span>}</td>
              <td><label className="count-field">
                <input type="number" min="1" step="1" aria-label={'Số người trúng lượt ' + (i + 1)}
                  placeholder="1" value={counts[i] ?? ''} onChange={(e) => {
                    const { value, valueAsNumber } = e.currentTarget;
                    if (!value || isWinnerCount(valueAsNumber)) setCount(i, value ? valueAsNumber : null);
                  }} />
                <span aria-hidden="true">người</span>
              </label></td>
              <td><select aria-label={'Hiệu ứng lượt ' + (i + 1)} value={value} onChange={(e) => setEntry(i, e.target.value as EffectPlanEntry)}>
                <option value="">{usesPrint ? 'Mặc định · Pháo Hoa Đêm Xuân' : 'Theo mặc định'}</option>
                {usesPrint
                  ? GROUP_DRAW_CHOICES.map((c) => <option key={c} value={c}>{c === 'random' ? 'Pháo Hoa Đêm Xuân · Nam/Nữ ngẫu nhiên' : EFFECT_LABEL[c]}</option>)
                  : SINGLE_DRAW_CHOICES.map((c) => <option key={c} value={c}>{EFFECT_LABEL[c]}</option>)}
              </select></td>
              <td><div className="art-pick">
                <span className={`art-kind ${usesPrint ? 'print' : 'card'}`} aria-hidden="true">{usesPrint ? 'Tranh' : 'Thẻ'}</span>
                {usesPrint
                  ? <span className="art-fixed">Rước rồng</span>
                  : <select aria-label={'Thẻ lượt ' + (i + 1)} value={isTier(cards[i]) ? cards[i] : ''} onChange={(e) => setCard(i, e.target.value as CardPlanEntry)}>
                      <option value="">Ngẫu nhiên</option>
                      {TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}
                    </select>}
              </div></td>
              <td className="effect-plan-delete">
                <button className="btn ghost small icon-only" onClick={() => removeRound(i)} disabled={lastRound - done <= 1}
                  aria-label={'Xoá lượt ' + (i + 1)} title={'Xoá lượt ' + (i + 1)}>
                  <TrashIcon width={16} height={16} aria-hidden="true" />
                </button>
              </td>
            </tr>;
          })}
        </tbody>
      </table>
      <div className="row wrap effect-plan-foot">
        <button className="btn ghost small" onClick={() => setVisibleThrough(lastRound + 1)}>
          <PlusIcon width={14} height={14} aria-hidden="true" />Thêm lượt
        </button>
        <span className="muted small">{done > 0 ? `Đã quay ${done} lượt. ` : ''}Nhấn “Lưu cài đặt” để áp dụng kịch bản.</span>
        <button className="btn ghost small icon-only push-end" onClick={() => {
          setVisibleThrough(0);
          setSettings({ ...settings, effectPlan: plan.slice(0, done), winnerCountPlan: counts.slice(0, done), cardPlan: cards.slice(0, done) });
        }}
          aria-label="Đưa các lượt sắp tới về mặc định" title="Đưa các lượt sắp tới về mặc định">
          <ResetIcon width={16} height={16} aria-hidden="true" />
        </button>
      </div>
    </fieldset>
  );
}
