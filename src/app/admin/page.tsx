'use client';

import CardPreview, { pausePreviews } from './card-preview';
import FolkPreview from './folk-preview';
import { departmentChances, departmentRange, eligiblePeople, rebalanceDepartment } from '@/lib/eligibility';
import { ArrowDownIcon, ArrowUpIcon, DesktopIcon, DownloadIcon, ExitIcon, EyeClosedIcon, EyeOpenIcon, PlayIcon, PlusIcon, ResetIcon, TrashIcon } from '@radix-ui/react-icons';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CardPlanEntry, EffectPlanEntry, ListMode, RevealTiming, Settings, Person, State, Tier, TimingCurve, TimingKey, VideoQuality } from '@/lib/types';
import { TIMING_CURVES, TIMING_CURVE_LABEL, TIMING_MAX, TIMING_MIN, LIST_LABEL, LIST_MODES, EFFECT_LABEL, GROUP_DRAW_EFFECTS, CARD_DRAW_EFFECTS, TIERS, TIER_LABEL, VIDEO_QUALITIES, cardDrawChoice, groupDrawChoice, scriptedEffect, isSingleDrawChoice, isTier, isWinnerCount, lotusQueue, usesFolkPrint } from '@/lib/types';
import { TIMING_STRETCHES } from '@/engine/winner-card';
import { FLAG_GAP, FLAG_NAME_DELAY } from '../lottery/group-fireworks';
import { FLAG_REPLACEMENT_DELAY } from '../lottery/group-results';
import { brandUrl } from '@/lib/brand';
import { clearPackage, clipFiles, downloadPackage, packageStatus, type PackageStatus } from '@/lib/clips';
import { ScreenSetting } from './screen-setting';
import { BackgroundSetting } from './background-setting';
import { LocalSetting } from './local-setting';
import { useShowBusy } from '@/lib/show-busy';
import { machineQuality, setMachineQuality } from '@/lib/quality';
import { guessNameColumn, guessEnglishNameColumn, guessDepartmentColumn, parseFile, type Table } from '@/lib/parse';

type Tab = 'people' | 'prizes' | 'results' | 'odds' | 'show' | 'local';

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
  const [local, setLocal] = useState(false);
  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json())
      .then((d) => { setLocal(d.local === true); setEmail(d.user?.email || ''); }).catch(() => {});
  }, []);
  // local mode (LOTTERY_LOCAL=1): no account, nothing to sign out of
  if (local) return <span className="toolbar-email" title="Chế độ local: không đăng nhập, dữ liệu lưu trên máy này">Máy local · không đăng nhập</span>;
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
      {/* local mode has the test list only */}
      <div className={`seg seg-${state.mode}${state.localOnly ? ' seg-single' : ''}`} role="radiogroup" aria-label="Chọn danh sách"
        title={state.localOnly ? 'Bản local chỉ có danh sách thử' : undefined}>
        <span className="seg-thumb" aria-hidden="true" />
        {LIST_MODES.filter((mode) => !state.localOnly || mode === 'test').map((mode) => (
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
  // Super Admin (Ctrl + Y, again to put it away; gone after a reload): the hidden tools of every tab —
  // the list's download, eye and dragon buttons, the odds' lotus, arrows and edits.
  const [superAdmin, setSuperAdmin] = useState(false);
  const [notice, setNotice] = useState<{ on: boolean; at: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.code !== 'KeyY' || e.repeat) return;
      // in a text field Ctrl + Y is still its redo
      const t = e.target;
      if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable))) e.preventDefault();
      setSuperAdmin((on) => {
        setNotice({ on: !on, at: Date.now() });
        return !on;
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), notice.on ? 6000 : 2500);
    return () => window.clearTimeout(id);
  }, [notice]);

  const reload = useCallback(async () => {
    try {
      const next = await api<State>('/api/state');
      setState((previous) => previous?.version === next.version && previous.drawCount === next.drawCount ? previous : next);
    } catch { /* Retain the last loaded state during temporary connection failures. */ }
  }, []);
  // the card previews hold still while the show page (on the projector of an extended desktop) plays a draw
  const showBusy = useShowBusy();
  useEffect(() => { pausePreviews(showBusy); }, [showBusy]);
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
          {superAdmin && <button className="super-admin-pill" onClick={() => { setSuperAdmin(false); setNotice({ on: false, at: Date.now() }); }}
            title="Đang bật quyền Super Admin — bấm hoặc Ctrl + Y để tắt"><DragonIcon size={15} /> Super Admin</button>}
          <ListSwitch state={state} onChange={setState} say={say} />
          <span className="toolbar-sep" aria-hidden="true" />
          <SignedInUser />
          <a className="icon-btn gold" href="/lottery" target="_blank" rel="noreferrer" aria-label="Mở màn chiếu" title="Mở màn chiếu"><DesktopIcon width={18} height={18} aria-hidden="true" /></a>
        </div>
      </header>
      <nav className="admin-tabs">
        {([['people', 'Danh sách người chơi'], ['prizes', 'Nội dung thẻ'], ['results', 'Kết quả'], ['odds', 'Tỷ lệ'], ['show', 'Màn chiếu & cài đặt'], ['local', 'Cài đặt local']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </nav>
      {tab === 'people' && <PeopleTab state={state} superAdmin={superAdmin} onChange={setState} onSaved={(s) => { setState(s); say('Đã lưu danh sách.'); }} say={say} />}
      {tab === 'prizes' && <PrizesTab timing={state.settings.revealTiming} seal={state.settings.groupSeal !== false} />}
      {tab === 'results' && <ResultsTab state={state} onChange={setState} />}
      {tab === 'odds' && <OddsTab state={state} superAdmin={superAdmin} onChange={setState} say={say} />}
      {tab === 'show' && <ShowTab state={state} onChange={setState} say={say} />}
      {tab === 'local' && <LocalSetting />}
      {msg && <div className="toast">{msg}</div>}
      {notice && (notice.on ? (
        <div key={notice.at} className="super-admin-notice" role="status">
          <DragonIcon size={30} />
          <div>
            <b>Đã kích hoạt quyền Super Admin</b>
            <p>Các công cụ ẩn đã hiện ra (tải danh sách, ẩn người, con rồng, hoa sen, chỉnh tỷ lệ). Hãy dùng đúng mục đích — tránh lạm quyền khi sử dụng. Bấm Ctrl + Y lần nữa để tắt.</p>
          </div>
          <button className="icon-btn small" onClick={() => setNotice(null)} aria-label="Đóng thông báo">×</button>
        </div>
      ) : <div key={notice.at} className="toast" role="status">Đã tắt quyền Super Admin.</div>)}
    </main>
  );
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** A modal question with two answers. Esc or the backdrop counts as onDismiss (onCancel when not given). */
function ConfirmDialog({ title, confirm, cancel, danger, onConfirm, onCancel, onDismiss, children }: {
  title: string; confirm: string; cancel: string; danger?: boolean;
  onConfirm: () => void; onCancel: () => void; onDismiss?: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  const dismiss = onDismiss ?? onCancel;
  return (
    <dialog ref={ref} className="confirm-dialog" aria-labelledby="confirm-dialog-title"
      onCancel={(e) => { e.preventDefault(); dismiss(); }}
      onClick={(e) => { if (e.target === e.currentTarget) dismiss(); }}>
      <h3 id="confirm-dialog-title">{title}</h3>
      {children}
      <div className="row">
        <button className={danger ? 'btn danger' : 'btn gold'} onClick={onConfirm}>{confirm}</button>
        <button className="btn ghost" onClick={onCancel} autoFocus>{cancel}</button>
      </div>
    </dialog>
  );
}

/* ---------------- People ---------------- */
function PeopleTab({ state, superAdmin, onChange, onSaved, say }: {
  state: State; superAdmin: boolean; onChange: (s: State) => void; onSaved: (s: State) => void; say: (m: string) => void;
}) {
  const [table, setTable] = useState<Table | null>(null);
  const [file, setFile] = useState('');
  const [nameCol, setNameCol] = useState(0);
  const [englishNameCol, setEnglishNameCol] = useState(-1);
  const [departmentCol, setDepartmentCol] = useState(-1);
  const [q, setQ] = useState('');
  // The download, eye and dragon buttons stay out of sight until Super Admin (Ctrl + Y).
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

  // Replacing a list asks first; with winners on it, a second question decides their fate.
  const [ask, setAsk] = useState<'replace' | 'winners' | null>(null);
  const listName = LIST_LABEL[state.mode].toLowerCase();

  const save = async (clearWinners = false) => {
    setAsk(null);
    setBusy(true);
    try {
      onSaved(await api<State>('/api/state', 'PUT', { people, sourceFile: file, clearWinners }));
      setTable(null);
      say(clearWinners ? `Đã thay ${listName} và xoá người trúng cũ.` : `Đã thay ${listName}: ${people.length.toLocaleString('vi-VN')} người.`);
    } catch (e) { say((e as Error).message); }
    setBusy(false);
  };

  const keepOld = () => {
    setAsk(null);
    setTable(null);
    say(`Tải lên thất bại: ${listName} cũ (${state.people.length.toLocaleString('vi-VN')} người) vẫn được giữ nguyên.`);
  };

  // Keeping the winners: download them first, so the results survive outside the app too.
  const backupThenSave = async () => {
    setAsk(null);
    setBusy(true);
    try {
      const response = await fetch('/api/export?format=xlsx', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      downloadBlob(await response.blob(), `backup-nguoi-trung${state.mode === 'test' ? '-thu' : ''}-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch {
      setBusy(false);
      say(`Không tải được file sao lưu người trúng — chưa thay ${listName}, danh sách cũ vẫn được giữ.`);
      return;
    }
    await save(false);
  };

  const onSave = () => {
    if (!state.people.length) save();
    else setAsk('replace');
  };

  // Eye icon: a hidden person stays on the list but never enters the draw.
  const hiddenIds = useMemo(() => new Set(state.hidden), [state.hidden]);
  const [toggling, setToggling] = useState<Set<string>>(() => new Set());
  const toggleHidden = async (personId: string, hidden: boolean) => {
    setToggling((s) => new Set(s).add(personId));
    try {
      onSaved(await api<State>('/api/action', 'POST', { type: 'hide', personId, hidden }));
    } catch (e) { say((e as Error).message); }
    setToggling((s) => { const next = new Set(s); next.delete(personId); return next; });
  };

  // The dragon: this person wins the next draw first (before the lotus); a second click takes it off.
  const dragonId = state.settings.dragon && state.settings.dragon.mode === state.mode ? state.settings.dragon.personId : null;
  const cannotWin = useMemo(() => new Set([...state.excluded, ...state.winners.map((w) => w.personId)]), [state.excluded, state.winners]);
  const [dragoning, setDragoning] = useState(false);
  const setDragon = async (p: Person) => {
    if (dragoning) return;
    setDragoning(true);
    const on = dragonId !== p.id;
    try {
      onChange(await api<State>('/api/state', 'PUT', { settings: { dragon: on ? p.id : null } }));
      say(on ? `Con rồng: lượt quay tới ${p.name} trúng trước (ưu tiên hơn hoa sen).` : `Đã bỏ con rồng của ${p.name}.`);
    } catch (e) { say((e as Error).message); }
    setDragoning(false);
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
            <button className="btn gold" disabled={busy || !people.length || englishNameCol < 0 || departmentCol < 0 || new Set([nameCol, englishNameCol, departmentCol]).size !== 3 || people.some((p) => !p.englishName)} onClick={onSave}>Lưu {people.length.toLocaleString('vi-VN')} người từ “{file}”</button>
            <button className="btn ghost" onClick={() => setTable(null)}>Huỷ</button>
          </div>
        </div>
      )}

      {ask === 'replace' && (
        <ConfirmDialog
          title={`Xoá ${listName} cũ và tải danh sách mới?`}
          confirm="Đồng ý" cancel="Không đồng ý"
          onConfirm={() => (state.winners.length ? setAsk('winners') : save())}
          onCancel={keepOld}>
          <p>{LIST_LABEL[state.mode]} hiện có <b>{state.people.length.toLocaleString('vi-VN')} người</b>{state.sourceFile && <> (từ “{state.sourceFile}”)</>}.</p>
          <p>Danh sách mới: <b>{people.length.toLocaleString('vi-VN')} người</b> từ “{file}”. Danh sách cũ sẽ bị thay hoàn toàn.</p>
        </ConfirmDialog>
      )}
      {ask === 'winners' && (
        <ConfirmDialog
          title="Xoá cả người đã trúng?"
          confirm="Có, xoá người trúng" cancel="Không, giữ lại" danger
          onConfirm={() => save(true)}
          onCancel={backupThenSave}
          onDismiss={keepOld}>
          <p>{LIST_LABEL[state.mode]} cũ đã có <b>{state.winners.length.toLocaleString('vi-VN')} người trúng</b>.</p>
          <p><b>Có</b>: xoá hết người trúng, danh sách mới bắt đầu quay lại từ đầu.</p>
          <p><b>Không</b>: giữ người trúng và tải file sao lưu người trúng (.xlsx) về máy trước khi thay danh sách.</p>
        </ConfirmDialog>
      )}

      <div className="row between">
        <h2>{LIST_LABEL[state.mode]} <small className="muted">{state.people.length.toLocaleString('vi-VN')} người{superAdmin && hiddenIds.size > 0 && ` · ${hiddenIds.size.toLocaleString('vi-VN')} đang ẩn khỏi vòng quay`}</small></h2>
        <div className="row people-tools">
          {superAdmin && <a className="btn gold small" href="/api/export?what=people&format=xlsx" download
            title="Tải toàn bộ danh sách (.xlsx) · Ctrl + Y để ẩn">
            <DownloadIcon aria-hidden="true" /> Tải danh sách
          </a>}
          <input className="search" placeholder="Tìm tên…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {state.people.length === 0 ? (
        <p className="empty">Chưa có người tham gia. Hãy tải file XLSX/CSV ở trên.</p>
      ) : (
        <table className="grid">
          {/* the tools' column is always there, only its content shows: Ctrl+Y never resizes the table */}
          <thead><tr><th>STT</th><th>Họ và Tên</th><th>English Name</th><th>Phòng Ban</th><th className="actions people-tools-col">{superAdmin ? 'Vòng quay' : ''}</th></tr></thead>
          <tbody>
            {list.slice(0, 300).map((p, i) => {
              const hidden = hiddenIds.has(p.id);
              const label = hidden ? `${p.name} đang bị ẩn khỏi vòng quay — bấm để hiện lại` : `${p.name} đang có trong vòng quay — bấm để ẩn`;
              // someone who has won, is absent or hidden can never hold the dragon (nor show it lit)
              const dragonOff = hidden || cannotWin.has(p.id);
              const dragonOn = dragonId === p.id && !dragonOff;
              return (
                <tr key={p.id} className={superAdmin && hidden ? 'person-hidden' : undefined}>
                  <td>{i + 1}</td><td>{p.name}</td><td>{p.englishName || '—'}</td><td className="muted">{p.department}</td>
                  <td className="actions people-tools-col">{superAdmin && <div className="person-tools">
                    <button className={'icon-btn small dragon' + (dragonOn ? ' on' : '')} disabled={dragonOff || dragoning} onClick={() => setDragon(p)}
                      aria-pressed={dragonOn} aria-label={dragonOn ? `Bỏ con rồng của ${p.name}` : `Con rồng: lượt tới ${p.name} trúng trước`}
                      title={dragonOn ? 'Lượt quay tới người này trúng trước (ưu tiên hơn hoa sen). Bấm để bỏ.'
                        : dragonOff ? 'Người này không thể trúng nữa (đã trúng, vắng mặt hoặc đang ẩn)' : 'Con rồng: lượt quay tới người này trúng trước, ưu tiên hơn hoa sen'}><DragonIcon /></button>
                    <button className={'btn ghost small icon-only eye-toggle' + (hidden ? ' off' : '')} aria-label={label} title={label}
                      disabled={toggling.has(p.id)} onClick={() => toggleHidden(p.id, !hidden)}>
                      {hidden ? <EyeClosedIcon aria-hidden="true" /> : <EyeOpenIcon aria-hidden="true" />}
                    </button>
                  </div>}</td>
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
function PrizesTab({ timing, seal }: { timing?: RevealTiming; seal: boolean }) {
  return <section className="panel">
    <div className="prize-card-previews">
      {TIERS.map((tier) => <CardPreview key={tier} name="Thẻ người trúng" tier={tier} timing={timing} />)}
      <FolkPreview timing={timing} seal={seal} />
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
      for (const { format, blob } of files) downloadBlob(blob, `danh-sach-trung-giai${state.mode === 'test' ? '-thu' : ''}.${format}`);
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
        <td className="actions"><button className="btn ghost small" onClick={() => act({ type: 'absent', drawId: w.drawId, personId: w.personId }, w.name + ' vắng mặt?')}>Vắng mặt</button>
        <button className="btn danger small" onClick={() => act({ type: 'deleteWinner', drawId: w.drawId, personId: w.personId }, 'Xoá kết quả của ' + w.name + '? Người này sẽ không được quay lại.')}>Xoá</button></td>
      </tr>)}</tbody>
    </table>}
  </section>;
}

/* ---------------- Department odds ---------------- */
/** The dragon: one person wins the next draw first, ahead of the lotus. */
function DragonIcon({ size = 17 }: { size?: number }) {
  // "dragon" from Tabler Icons (tabler.io/icons, MIT licence, © Paweł Kuna)
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.706 8.849L5 5.548L3 12l3.5-1.973L7 13l3.555-1.385" />
      <path d="M15 9c0 3.5 4 3 4 7c0 3-3 5-5.5 5s-6-.5-6.5-5c2 2 6.592 3.043 7.5 1c1.094-2.461-4-3.459-4-6.5c0-2.062.5-2.5 1.8-3.2" />
      <path d="M18 6a3 3 270 1 0-3 3h5l1-3z" />
      <path d="M15 3H7l5 3" />
    </svg>
  );
}

function LotusIcon() {
  return (
    <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.5c2 2.2 3 4.7 3 7.4 0 3-1.1 5.3-3 7.1-1.9-1.8-3-4.1-3-7.1 0-2.7 1-5.2 3-7.4Z" fill="currentColor" fillOpacity={0.22} />
      <path d="M12 18c-.9-3.6-3.1-6.1-6.8-7.3-.5 3.9 1.3 6.6 6.8 7.3Z" />
      <path d="M12 18c.9-3.6 3.1-6.1 6.8-7.3.5 3.9-1.3 6.6-6.8 7.3Z" />
      <path d="M12 18c-3.6.4-6.9-.7-9.5-3.4 1.7-.8 3.4-1 5.1-.6M12 18c3.6.4 6.9-.7 9.5-3.4-1.7-.8-3.4-1-5.1-.6" />
      <path d="M7 21h10" />
    </svg>
  );
}

function OddsTab({ state, superAdmin: nudge, onChange, say }: { state: State; superAdmin: boolean; onChange: (s: State) => void; say: (m: string) => void }) {
  const [settings, setSettings] = useState(state.settings);
  // the lotus, the arrows and the edits show only with Super Admin (Ctrl+Y)
  const chances = departmentChances({ ...state, settings });
  const editable = chances.filter((x) => x.eligible > 0).length > 1;
  const [nudging, setNudging] = useState(false);
  // The lotuses in click order: number 1 is used by the next draw that has a place for it, then 2, and so on.
  const lotuses = lotusQueue(state.settings, state.mode);
  // A click puts the department at the end of the queue; a second click takes it out and the ones after move up.
  const setLotus = async (g: (typeof chances)[number]) => {
    if (nudging) return;
    setNudging(true);
    const on = !lotuses.includes(g.key);
    try {
      const next = await api<State>('/api/state', 'PUT', { settings: { lotus: g.key } });
      setSettings(next.settings);
      onChange(next);
      const turn = lotusQueue(next.settings, next.mode).indexOf(g.key) + 1;
      say(on ? `Hoa sen ${turn}: ${g.name} chắc chắn có một người trúng ở lượt có hoa sen thứ ${turn}.` : `Đã bỏ hoa sen của ${g.name}.`);
    } catch (e) { say((e as Error).message); }
    setNudging(false);
  };
  const save = async (departmentWeights: State['settings']['departmentWeights'], saved = (_next: State) => 'Đã lưu tỷ lệ.') => {
    try {
      const next = await api<State>('/api/state', 'PUT', { settings: { departmentWeights } });
      setSettings(next.settings);
      onChange(next);
      say(saved(next));
    } catch (e) { setSettings(state.settings); say((e as Error).message); }
  };
  const pct = (value: number) => value.toFixed(2).replace('.', ',') + '%';
  // An arrow moves the team by 1 percentage point (up to its reachable limit), the other teams keep their
  // proportions, and the result is saved at once. The message shows the odds the server now draws with.
  const nudgeBy = async (g: (typeof chances)[number], delta: number) => {
    if (nudging) return;
    setNudging(true);
    const departmentWeights = rebalanceDepartment(chances, g.key, g.percent + delta);
    setSettings({ ...settings, departmentWeights });
    await save(departmentWeights, (next) => {
      const after = departmentChances(next).find((x) => x.key === g.key);
      return `${g.name}: ${pct(g.percent)} → ${pct(after?.percent ?? 0)} · đã lưu`;
    });
    setNudging(false);
  };
  return (
    <section className="panel">
      <div>
        <h2>Tỷ lệ trúng theo đội/phòng ban</h2>
        <p className="muted small">Bảng hiển thị tỷ lệ cho lần chọn kế tiếp. Nếu một lượt có nhiều người trúng, hệ thống tính lại tỷ lệ sau mỗi người được chọn.</p>
        <table className="grid"><thead><tr><th>Đội/phòng ban</th><th>Đã trúng</th><th>Còn hợp lệ</th><th>Tỷ lệ trúng</th><th>Trạng thái</th><th className="odds-nudge-col" aria-label={nudge ? 'Tăng/giảm tỷ lệ' : undefined} /></tr></thead>
          <tbody>{chances.map((g) => <tr key={g.name}><td>{g.name}</td>
            <td>{g.wonCount}</td><td>{g.eligible}</td>
            <td><div className="department-percent"><input type="text" inputMode="decimal" aria-label={g.name + ' (%)'} key={`${g.key}:${g.percent}`} defaultValue={g.percent.toFixed(2).replace('.', ',')} disabled={!g.eligible || chances.filter((x) => x.eligible > 0).length === 1}
              readOnly={!nudge} tabIndex={nudge ? undefined : -1} className={nudge ? undefined : 'locked'} onBlur={(e) => {
              if (!nudge) return;
              const displayed = g.percent.toFixed(2).replace('.', ',');
              const text = e.target.value.trim().replace('.', ',');
              if (text === displayed) { e.target.value = displayed; return; }
              const value = Number(text.replace(',', '.'));
              if (/^\d{1,3}(,\d{1,2})?$/.test(text) && value >= 0 && value <= 100) {
                e.target.value = value.toFixed(2).replace('.', ',');
                setSettings({ ...settings, departmentWeights: rebalanceDepartment(chances, g.key, value) });
              } else e.target.value = displayed;
            }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><span>%</span></div></td>
            <td className={!g.eligible ? 'warn' : 'muted'}>{g.eligible ? (g.wonCount > 0 ? `Đang tham gia · đã trúng ${g.wonCount} người` : 'Đang tham gia') : 'Không còn người hợp lệ'}</td>
            {/* the arrows' column is always there, only its content shows: Ctrl+Y never resizes the table */}
            {(() => {
              if (!nudge) return <td className="odds-nudge-col" aria-hidden="true" />;
              const live = g.eligible > 0 && editable;
              const range = live ? departmentRange(chances, g.key) : { min: g.percent, max: g.percent };
              const atMax = g.percent >= range.max - 1e-9, atMin = g.percent <= range.min + 1e-9;
              const turn = lotuses.indexOf(g.key) + 1, lotusOn = turn > 0;
              return <td className="odds-nudge-col"><div className="odds-nudge">
                <button className={lotusOn ? 'icon-btn small lotus on' : 'icon-btn small lotus'} disabled={(!g.eligible && !lotusOn) || nudging} onClick={() => setLotus(g)}
                  aria-pressed={lotusOn} aria-label={lotusOn ? `Hoa sen thứ ${turn} của ${g.name}, bấm để bỏ` : `Thêm hoa sen cho ${g.name}`}
                  title={lotusOn ? `Hoa sen thứ ${turn}: lượt có hoa sen thứ ${turn} chắc chắn có người phòng này trúng. Bấm để bỏ.` : `Thêm hoa sen (thứ ${lotuses.length + 1}): một lượt sắp tới chắc chắn có người phòng này trúng`}>
                  <LotusIcon />{lotusOn && <span className="lotus-turn" aria-hidden="true">{turn}</span>}</button>
                <button className="icon-btn small" disabled={!live || atMax || nudging} onClick={() => nudgeBy(g, 1)}
                  aria-label={`Tăng tỷ lệ ${g.name}`} title={atMax ? `Tối đa ${pct(range.max)}` : 'Tăng 1% và lưu ngay'}><ArrowUpIcon aria-hidden="true" /></button>
                <button className="icon-btn small" disabled={!live || atMin || nudging} onClick={() => nudgeBy(g, -1)}
                  aria-label={`Giảm tỷ lệ ${g.name}`} title={atMin ? `Tối thiểu ${pct(range.min)}` : 'Giảm 1% và lưu ngay'}><ArrowDownIcon aria-hidden="true" /></button>
              </div></td>;
            })()}</tr>)}</tbody>
        </table>
        <div className={nudge ? 'row' : 'row odds-actions-hidden'} aria-hidden={!nudge} inert={!nudge}>
          <button className="btn gold" onClick={() => save(settings.departmentWeights || {})}>Lưu tỷ lệ</button>
          <button className="btn ghost" onClick={() => setSettings({ ...settings, departmentWeights: {} })}>Cân bằng giữa các đội</button>
        </div>
        {nudge && (() => {
          // only someone who can still win: a dragon left on a winner, absentee or hidden person does nothing
          const dragon = state.settings.dragon && state.settings.dragon.mode === state.mode ? eligiblePeople(state).find((p) => p.id === state.settings.dragon!.personId) : null;
          return dragon ? <p className="dragon-note"><DragonIcon size={16} /><span>Con rồng đang ưu tiên <b>{dragon.name}</b> ({dragon.department || 'không phòng ban'}): lượt quay tới người này trúng trước, hoa sen dùng chỗ kế tiếp (lượt một người thì hoa sen chờ lượt sau).</span></p> : null;
        })()}
      </div>
    </section>
  );
}

/* ---------------- Show control & settings ---------------- */
type DrawPlanSettings = Pick<Settings, 'effectPlan' | 'winnerCountPlan' | 'cardPlan'>;

function SaveIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M7 3v6h9V3M7 21v-8h10v8" />
    </svg>
  );
}

function ShowTab({ state, onChange, say }: { state: State; onChange: (s: State) => void; say: (m: string) => void }) {
  const [settings, setSettings] = useState(state.settings);
  const [saving, setSaving] = useState(false);

  async function saveSettings(patch: Partial<Settings>, message: string) {
    setSaving(true);
    try {
      onChange(await api<State>('/api/state', 'PUT', { settings: patch }));
      say(message);
    } catch (e) { say((e as Error).message); }
    finally { setSaving(false); }
  }

  return (
    <section className="panel">
      <div>
        <h2>Cài đặt</h2>
        <EffectPackage fallback={state.settings.videoQuality || '2k'} />
        <ScreenSetting background={state.settings.idleBackground || ''} />
        <form className="show-title-settings" aria-labelledby="show-content-title" onSubmit={(e) => {
          e.preventDefault();
          void saveSettings({ ledLeft: settings.ledLeft ?? '', ledRight: settings.ledRight ?? '' }, 'Đã lưu chữ LED hai bên.');
        }}>
          <fieldset disabled={saving}>
            <div className="show-content-header">
              <h2 id="show-content-title">Chữ LED hai bên</h2>
              <button type="submit" className="btn small" aria-label="Lưu chữ LED hai bên"><SaveIcon /> Lưu nội dung</button>
            </div>
            <div className="show-led-fields">
              {(['ledLeft', 'ledRight'] as const).map((key) => {
                const left = key === 'ledLeft';
                const value = settings[key] ?? '';
                const id = left ? 'show-led-left' : 'show-led-right';
                return <div className="show-led-editor" key={key}>
                  <label htmlFor={id}>
                    <span className={left ? 'led-position left' : 'led-position right'} aria-hidden="true"><i /><i /><i /></span>
                    Chữ LED phụ {left ? 'trái' : 'phải'}
                  </label>
                  <textarea id={id} rows={2} maxLength={300} value={value} aria-describedby="show-led-hint"
                    placeholder={left ? 'Nhập tên công ty…' : 'Nhập tên sự kiện…'}
                    onChange={(e) => setSettings({ ...settings, [key]: e.target.value })} />
                  <small aria-hidden="true">{value.length} / 300</small>
                </div>;
              })}
            </div>
            <p className="muted" id="show-led-hint">Ô nào để trống thì LED bên đó không hiện chữ.</p>
          </fieldset>
        </form>
        <BackgroundSetting settings={state.settings} onChange={onChange} say={say} />
        <DrawPlanEditor state={state} settings={settings} setSettings={setSettings} saving={saving}
          onSave={() => saveSettings({
            effectPlan: settings.effectPlan ?? [],
            winnerCountPlan: settings.winnerCountPlan ?? [],
            cardPlan: settings.cardPlan ?? [],
          }, 'Đã lưu kịch bản.')} />
        <TimingEditor timing={settings.revealTiming ?? {}} setTiming={(revealTiming) => setSettings({ ...settings, revealTiming })}
          seal={settings.groupSeal !== false} setSeal={(groupSeal) => setSettings({ ...settings, groupSeal })} saving={saving}
          onSave={() => saveSettings({
            revealTiming: settings.revealTiming ?? {},
            groupSeal: settings.groupSeal !== false,
          }, 'Đã lưu thời gian hiệu ứng.')} />
      </div>
    </section>
  );
}

/* ---------------- Effects package on this machine ---------------- */
const MB = (b: number) => `${Math.round(b / 1048576).toLocaleString('vi-VN')} MB`;

// Downloads every effect clip once into this browser, together with the winner cards' artwork and sounds and the
// folk scene's films and sounds, so the show plays them from disk instead of streaming them over the venue network
// (which stutters whenever the network dips).
// Each machine picks the clips it plays: 2K, or 1080p for a weak machine. The choice and the package
// both live in this browser, so the show page on this machine follows them.
const PACKAGE_SIZE: Record<VideoQuality, string> = { '2k': 'khoảng 330 MB', '1080p': 'khoảng 190 MB' };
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
  const partial = !ready && Boolean(status?.videos);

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
      if (latest.stored !== latest.total) throw new Error('Gói chưa đủ video, thẻ và âm thanh. Hãy tải phần còn thiếu.');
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
      <span className="pkg-option-meta">{partial ? `Đã tải ${status?.stored}/${status?.total} tệp` : `${clipFiles(quality).length} video + thẻ, âm thanh`} · {ready ? MB(status.bytes) : PACKAGE_SIZE[quality]}</span>
      {progress && <div className="pkg-progress">
        <progress aria-label={`Đang tải ${name}`} value={progress.total ? progress.done : undefined} max={progress.total || 1} />
        <small>{progress.total ? `${MB(progress.done)} / ${MB(progress.total)}` : 'Đang chuẩn bị…'}</small>
      </div>}
      {error && <span className="warn small" role="alert">{error}</span>}
      <div className="pkg-actions">
        {!active && !progress && <button type="button" className="btn gold small" disabled={busy || (!status && !error)} onClick={usePackage}>{action}</button>}
        {Boolean(status?.videos) && !progress && <button type="button" className="btn ghost small" disabled={busy} aria-label={`Xoá gói ${name}`} onClick={removePackage}>Xoá gói</button>}
      </div>
    </section>
  );
}

/* ---------------- Per-draw settings ---------------- */
function DrawPlanEditor({ state, settings, setSettings, saving, onSave }: {
  state: State; settings: Settings; setSettings: (update: (s: Settings) => Settings) => void;
  saving: boolean; onSave: () => Promise<void>;
}) {
  const done = state.drawCount;
  const plan = settings.effectPlan ?? [];
  const counts = settings.winnerCountPlan ?? [];
  const cards = settings.cardPlan ?? [];
  const [visibleThrough, setVisibleThrough] = useState(0);
  const [history, setHistory] = useState<(DrawPlanSettings & { visibleThrough: number })[]>([]);
  const lastRound = Math.max(done + 1, plan.length, counts.length, cards.length, visibleThrough);

  const editPlan = (patch: DrawPlanSettings, nextVisibleThrough = visibleThrough) => {
    setHistory((previous) => [...previous, { effectPlan: plan, winnerCountPlan: counts, cardPlan: cards, visibleThrough }]);
    setSettings((current) => ({ ...current, ...patch }));
    setVisibleThrough(nextVisibleThrough);
  };
  const undo = () => {
    const previous = history.at(-1);
    if (!previous) return;
    const { visibleThrough: previousVisibleThrough, ...patch } = previous;
    setSettings((current) => ({ ...current, ...patch }));
    setVisibleThrough(previousVisibleThrough);
    setHistory((entries) => entries.slice(0, -1));
  };

  const setEntry = (index: number, value: EffectPlanEntry) => {
    const copy: EffectPlanEntry[] = plan.slice();
    while (copy.length <= index) copy.push('');
    copy[index] = value;
    editPlan({ effectPlan: copy });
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
    // A one-person round skips it: a Pháo Hoa pick goes back to the default cycle.
    const effect = plan[index];
    const choice = effect && isSingleDrawChoice(effect) ? (toPrint ? groupDrawChoice(effect) : cardDrawChoice(effect)) : effect;
    const fitted: EffectPlanEntry = choice === 'random' ? '' : choice;
    const effectPlan = fitted !== effect
      ? (() => { const p: EffectPlanEntry[] = plan.slice(); p[index] = fitted; return p; })()
      : plan;
    editPlan({ winnerCountPlan: copy, effectPlan, ...(switched ? { cardPlan: withCard(index, '') } : {}) });
  };
  const setCard = (index: number, value: CardPlanEntry) => editPlan({ cardPlan: withCard(index, value) });
  // Remove one upcoming round: later rounds shift up one place.
  const removeRound = (index: number) => {
    const p = plan.slice(); const c = counts.slice(); const t = cards.slice();
    p.splice(index, 1); c.splice(index, 1); t.splice(index, 1);
    while (c.length && c[c.length - 1] == null) c.pop();
    while (p.length && !p[p.length - 1]) p.pop();
    while (t.length && !t[t.length - 1]) t.pop();
    editPlan({ effectPlan: p, winnerCountPlan: c, cardPlan: t }, Math.max(0, lastRound - 1));
  };

  return (
    <fieldset className="department-settings effect-plan" disabled={saving} onKeyDown={(e) => {
      if (saving || !history.length || (!e.ctrlKey && !e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      undo();
    }}>
      <legend>Nâng cấp lượt rút</legend>
      <div className="effect-plan-header">
        <p className="muted small">Chọn số người trúng và hiệu ứng cho từng lượt quay.</p>
        <div className="effect-plan-actions">
          <button type="button" className="btn gold small icon-only" onClick={onSave} aria-label="Lưu kịch bản" title="Lưu kịch bản">
            <SaveIcon />
          </button>
          <button type="button" className="btn ghost small icon-only" disabled={!history.length} onClick={undo}
            aria-label="Hoàn tác chỉnh sửa lượt rút" aria-keyshortcuts="Control+Z Meta+Z" title="Hoàn tác (Ctrl+Z)">
            <ResetIcon width={16} height={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <table className="grid">
        <thead><tr><th>Lượt</th><th>Số người</th><th>Hiệu ứng</th><th>Thẻ / Tranh</th><th aria-label="Xoá lượt"></th></tr></thead>
        <tbody>
          {Array.from({ length: lastRound - done }, (_, k) => {
            const i = done + k;
            const usesPrint = usesFolkPrint(counts[i] ?? 1);
            // No "default" or "random" entry: the row always names the effect the round will play.
            const value = scriptedEffect(settings, i);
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
                {(usesPrint ? GROUP_DRAW_EFFECTS : CARD_DRAW_EFFECTS).map((c) => <option key={c} value={c}>{EFFECT_LABEL[c]}</option>)}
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
      <div className="effect-plan-foot">
        <button type="button" className="btn ghost small icon-only" onClick={() => editPlan({}, lastRound + 1)}
          aria-label="Thêm lượt" title="Thêm lượt">
          <PlusIcon width={16} height={16} aria-hidden="true" />
        </button>
        {done > 0 && <span className="muted small">Đã quay {done} lượt.</span>}
      </div>
    </fieldset>
  );
}

/* ---------------- Hand-set reveal timing ---------------- */
type TimingTarget = Tier | 'flag';
const TIMING_TARGETS: { id: TimingTarget; label: string; art: string }[] = [
  { id: 'water', label: 'Thủy Dương', art: '/brand/tidal-goat-abstract-v2.webp' },
  { id: 'tiger', label: 'Hỏa Hổ', art: '/brand/tiger-cloisonne-head-v9.webp' },
  { id: 'rooster', label: 'Ngọc Kê', art: '/brand/rooster-pearl-sun-v1.webp' },
  { id: 'flag', label: 'Cờ Rước rồng', art: '/brand/dong-ho-ruoc-rong-v2.webp' },
];
const TIMING_ROWS: { key: TimingKey; target: TimingTarget; label: string; fixedPace?: boolean }[] = [
  { key: 'water.name', target: 'water', label: 'Chữ tên hiện dần' },
  { key: 'tiger.fire', target: 'tiger', label: 'Lửa tan, lộ tên' },
  { key: 'rooster.peek', target: 'rooster', label: 'Mặt trời hé lần đầu' },
  { key: 'rooster.sun', target: 'rooster', label: 'Mặt trời mọc, lộ tên' },
  { key: 'flag.gap', target: 'flag', label: 'Chờ người tiếp theo' },
  { key: 'flag.nameDelay', target: 'flag', label: 'Từ phòng ban đến tên', fixedPace: true },
  { key: 'flag.replacementDelay', target: 'flag', label: 'Vắng mặt · Phòng ban đến tên', fixedPace: true },
];
const seconds = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
// The designed length of a part, or null when it depends on the name's length.
function designedSeconds(key: TimingKey): number | null {
  if (key === 'flag.gap') return FLAG_GAP;
  if (key === 'flag.nameDelay') return FLAG_NAME_DELAY;
  if (key === 'flag.replacementDelay') return FLAG_REPLACEMENT_DELAY;
  const stretch = (TIMING_STRETCHES as Record<string, { from: number; to: number | null }>)[key];
  return stretch?.to == null ? null : Math.round((stretch.to - stretch.from) * 100) / 100;
}

function TimingEditor({ timing, setTiming, seal, setSeal, saving, onSave }: {
  timing: RevealTiming; setTiming: (t: RevealTiming) => void; seal: boolean; setSeal: (on: boolean) => void;
  saving: boolean; onSave: () => Promise<void>;
}) {
  const [target, setTarget] = useState<TimingTarget>('water');
  const [replay, setReplay] = useState(0);
  const editorId = useId();
  const rows = TIMING_ROWS.filter((r) => r.target === target);
  const changed = (id: TimingTarget) => TIMING_ROWS.some((r) => r.target === id && timing[r.key]) || (id === 'flag' && !seal);
  const set = (key: TimingKey, patch: Partial<{ seconds: number | null; curve: TimingCurve }>) => {
    const entry = { seconds: timing[key]?.seconds ?? null, curve: timing[key]?.curve ?? 'linear', ...patch };
    const next = { ...timing };
    if (entry.seconds === null && entry.curve === 'linear') delete next[key];
    else next[key] = entry;
    setTiming(next);
  };
  return (
    <fieldset className="department-settings timing-editor" disabled={saving}>
      <legend>Thời gian hiệu ứng</legend>
      <fieldset className="timing-targets">
        <legend>Chọn hiệu ứng</legend>
        <div className="timing-choices">
          {TIMING_TARGETS.map((choice) => {
            const id = `${editorId}-${choice.id}`;
            const isChanged = changed(choice.id);
            return <label className="timing-choice" key={choice.id}>
              <input type="radio" name={editorId} value={choice.id} checked={target === choice.id}
                aria-labelledby={`${id}-label`} aria-describedby={isChanged ? `${id}-status` : undefined}
                onChange={() => { setTarget(choice.id); setReplay(0); }} />
              <img className={`timing-art timing-art-${choice.id}`} src={brandUrl(choice.art)} alt="" />
              <span>
                <strong id={`${id}-label`}>{choice.label}</strong>
                {isChanged && <small id={`${id}-status`} className="timing-choice-status">Đã chỉnh</small>}
              </span>
            </label>;
          })}
        </div>
      </fieldset>
      <div className="timing-layout">
        <div className="timing-effects">
          {rows.map((row) => {
            const entry = timing[row.key];
            const designed = designedSeconds(row.key);
            const id = `${editorId}-${row.key}`;
            const defaultValue = designed === null ? 'Tự động' : seconds(designed);
            const defaultLabel = designed === null ? 'Mặc định theo độ dài tên' : `Mặc định ${defaultValue} giây`;
            const duration = <label className="timing-field">
              {!row.fixedPace && <span>Thời gian</span>}
              <span className="timing-seconds">
                <input type="number" min={TIMING_MIN} max={TIMING_MAX} step="0.05" aria-label={'Thời gian (giây): ' + row.label}
                  title={defaultLabel} placeholder={defaultValue} value={entry?.seconds ?? ''}
                  onChange={(e) => {
                    const { value, valueAsNumber } = e.currentTarget;
                    if (!value) set(row.key, { seconds: null });
                    else if (Number.isFinite(valueAsNumber) && valueAsNumber >= TIMING_MIN && valueAsNumber <= TIMING_MAX) set(row.key, { seconds: valueAsNumber });
                  }} />
                <span aria-hidden="true">giây</span>
              </span>
            </label>;
            return <div key={row.key} className={`timing-box timing-effect${row.fixedPace ? ' timing-inline' : ''}${entry ? ' timing-changed' : ''}`}
              role="group" aria-labelledby={`${id}-label`}>
              <strong id={`${id}-label`} className="timing-label">{row.label}</strong>
              {row.fixedPace ? duration : <div className="timing-fields">
                <label className="timing-field">
                  <span>Nhịp</span>
                  <select aria-label={'Nhịp: ' + row.label} value={entry?.curve ?? 'linear'} onChange={(e) => set(row.key, { curve: e.target.value as TimingCurve })}>
                    {TIMING_CURVES.map((c) => <option key={c} value={c}>{TIMING_CURVE_LABEL[c]}</option>)}
                  </select>
                </label>
                {duration}
              </div>}
              <button type="button" className="btn ghost icon-only timing-reset" disabled={!entry} onClick={() => set(row.key, { seconds: null, curve: 'linear' })}
                aria-label={'Đặt lại ' + row.label} title={defaultLabel}>
                <ResetIcon width={16} height={16} aria-hidden="true" />
              </button>
            </div>;
          })}
          {target === 'flag' && <div className={`timing-box timing-effect timing-inline${seal ? '' : ' timing-changed'}`}>
            <label htmlFor={`${editorId}-seal`} className="timing-label">Đóng ấn khi đủ tên</label>
            <select id={`${editorId}-seal`} value={seal ? 'on' : 'off'} onChange={(e) => setSeal(e.target.value === 'on')}>
              <option value="on">Bật</option>
              <option value="off">Tắt</option>
            </select>
            <button type="button" className="btn ghost icon-only timing-reset" disabled={seal} onClick={() => setSeal(true)}
              aria-label="Đặt lại hiệu ứng con dấu" title="Mặc định bật">
              <ResetIcon width={16} height={16} aria-hidden="true" />
            </button>
          </div>}
        </div>
        <div className={`timing-box timing-preview${target === 'flag' ? ' is-flag' : ''}`}>
          <div className="timing-preview-head">
            <strong className="timing-label">Xem trước</strong>
            <button type="button" className="btn ghost small timing-play" onClick={() => setReplay((n) => n + 1)}>
              <PlayIcon width={16} height={16} aria-hidden="true" />
              Xem thử
            </button>
          </div>
          {target === 'flag'
            ? <FolkPreview key="flag" timing={timing} replay={replay} seal={seal} />
            : <CardPreview key={target} name="Thẻ người trúng" tier={target} timing={timing} replay={replay} />}
        </div>
      </div>
      <div className="timing-actions">
        <button type="button" className="btn gold small" onClick={onSave}>Lưu thời gian</button>
      </div>
    </fieldset>
  );
}
