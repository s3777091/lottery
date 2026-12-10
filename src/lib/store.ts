import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Command, Dataset, DrawPlan, EffectId, ListMode, Person, Replacement, Settings, ShowState, State, Winner } from './types';
import { CARD_DRAW_EFFECTS, GROUP_DRAW_EFFECTS, LIST_MODES, TIERS, isVideoQuality, lotusEntries, lotusShift, plannedCard, plannedEffect, plannedWinnerCount, usesFolkPrint } from './types';
import { departmentKey, eligiblePeople, pickRound, reelNames, selectReplacement } from './eligibility';
import { query, transaction, dbEnabled } from './db';
import { localMode } from './auth';

// Where the show lives:
// - DATABASE_URL set (the VM): tables app_state + datasets in the separate `lottery` database (db/schema.sql).
// - otherwise (local dev): data/state.json.
// Either way the whole show is one document: shared settings + projector command + one Dataset per list.
// Local mode (LOTTERY_LOCAL=1) has the test list only: the real list belongs to the organiser's own (cloud) show.
// Whatever real list a data file may hold is never read out, never drawn from and never changed (readDoc/writeDoc).

type Doc = {
  version: number;
  mode: ListMode;
  settings: Settings;
  command: Command | null;
  lists: Record<ListMode, Dataset>;
};

const DIR = path.join(process.cwd(), 'data');
const FILE = path.join(DIR, 'state.json');

const defaultSettings = (): Settings => ({
  effect: 'alternate',
  videoQuality: '2k',
});
const emptyDataset = (): Dataset => ({ people: [], sourceFile: '', winners: [], excluded: [], hidden: [], drawCount: 0 });
const defaultDoc = (): Doc => ({
  version: 1, mode: 'test', settings: defaultSettings(), command: null,
  lists: { test: emptyDataset(), real: emptyDataset() },
});

/* ---------------- normalisation (older files) ---------------- */

function legacyDepartment(record: { id?: string; personId?: string }): string {
  const info = (record as { info?: string }).info || '';
  const prefix = (record.id || record.personId || '') + ' · ';
  return info.startsWith(prefix) ? info.slice(prefix.length) : info;
}
const LEGACY_SETTINGS_KEYS = ['removeWinners', 'departmentLimits', 'winningDepartments', 'winnersPerDraw', 'hideWinnerName', 'title', 'subtitle'];
const LEGACY_WINNER_KEYS = ['prizeId', 'prizeName'];
const omit = <T extends object>(o: T, keys: string[]): T => {
  const copy = { ...o } as Record<string, unknown>;
  for (const k of keys) delete copy[k];
  return copy as T;
};

function normalizeDataset(raw: Partial<Dataset> | undefined): Dataset {
  const d = { ...emptyDataset(), ...(raw || {}) };
  const out: Dataset = {
    people: (d.people || []).map((p) => ({ ...p, englishName: p.englishName || '', department: p.department ?? legacyDepartment(p) })),
    sourceFile: d.sourceFile || '',
    winners: (d.winners || []).map((w) => omit({ ...w, englishName: w.englishName || '', department: w.department ?? legacyDepartment(w) }, LEGACY_WINNER_KEYS)),
    excluded: d.excluded || [],
    hidden: d.hidden || [],
    drawCount: d.drawCount || 0,
  };
  // Older sessions could retain the round counter after their last result was deleted.
  if (!out.winners.length && !out.excluded.length) out.drawCount = 0;
  return out;
}

function normalizeDoc(raw: Record<string, unknown> | null): Doc {
  if (!raw) return defaultDoc();
  // Files written before the test/real split hold a single flat list: it becomes the test list.
  const lists = (raw.lists as Doc['lists'] | undefined) || { test: raw as Partial<Dataset> as Dataset, real: emptyDataset() };
  const settings = omit({ ...defaultSettings(), ...((raw.settings as Settings) || {}) }, LEGACY_SETTINGS_KEYS);
  if (!isVideoQuality(settings.videoQuality)) settings.videoQuality = '2k';
  if (settings.revealTiming && Object.hasOwn(settings.revealTiming, 'flag.hold')) {
    settings.revealTiming = omit(settings.revealTiming, ['flag.hold']);
  }
  return {
    version: Number(raw.version) || 1,
    mode: raw.mode === 'real' ? 'real' : 'test',
    settings,
    command: (raw.command as Command | null) ?? null,
    lists: { test: normalizeDataset(lists.test), real: normalizeDataset(lists.real) },
  };
}

function readFileDoc(): Record<string, unknown> | null {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return null;
  }
}

/* ---------------- backends ---------------- */

let cache: Doc | null = null;
let cacheKey = '';

// Local mode: the test list only (see the top of this file).
async function readDoc(): Promise<Doc> {
  const doc = await readStored();
  return localMode() ? { ...doc, mode: 'test', lists: { test: doc.lists.test, real: emptyDataset() } } : doc;
}

async function writeDoc(doc: Doc, changed: ListMode[]) {
  if (localMode()) {
    // the stored real list and choice of list stay exactly as they were
    const stored = await readStored();
    return writeStored({ ...doc, mode: stored.mode, lists: { test: doc.lists.test, real: stored.lists.real } }, changed.filter((m) => m === 'test'));
  }
  return writeStored(doc, changed);
}

async function readStored(): Promise<Doc> {
  if (!dbEnabled()) {
    const key = String(fs.statSync(FILE, { throwIfNoEntry: false })?.mtimeMs ?? 0);
    if (cache && cacheKey === key) return cache;
    cacheKey = key;
    return (cache = normalizeDoc(readFileDoc()));
  }
  const head = await query<{ version: string }>('select version from app_state');
  if (!head.rows.length) return seedDatabase();
  const key = head.rows[0].version;
  if (cache && cacheKey === key) return cache;
  const [app, sets, people, winners, absent, hidden] = await Promise.all([
    query<{ version: string; mode: ListMode; settings: Settings; command: Command | null }>('select version, mode, settings, command from app_state'),
    query<{ mode: ListMode; source_file: string; draw_count: number }>('select mode, source_file, draw_count from datasets'),
    query<{ mode: ListMode; id: string; name: string; english_name: string; department: string }>(
      'select mode, id, name, english_name, department from people order by mode, ord'),
    query<{ mode: ListMode; draw_id: string; person_id: string; name: string; english_name: string; department: string; prize: string | null; effect: EffectId; time_ms: string }>(
      'select mode, draw_id, person_id, name, english_name, department, prize, effect, time_ms from winners order by mode, seq'),
    query<{ mode: ListMode; person_id: string }>('select mode, person_id from absentees'),
    query<{ mode: ListMode; person_id: string }>('select mode, person_id from hidden_people order by mode, person_id'),
  ]);
  const lists: Record<string, Dataset> = {};
  for (const r of sets.rows) lists[r.mode] = { people: [], sourceFile: r.source_file, winners: [], excluded: [], hidden: [], drawCount: r.draw_count };
  for (const r of people.rows) lists[r.mode]?.people.push({ id: r.id, name: r.name, englishName: r.english_name, department: r.department });
  for (const r of winners.rows) {
    const w: Winner = { drawId: r.draw_id, personId: r.person_id, name: r.name, englishName: r.english_name, department: r.department, effect: r.effect, time: Number(r.time_ms) };
    if (r.prize) w.prizeDescription = r.prize;
    lists[r.mode]?.winners.push(w);
  }
  for (const r of absent.rows) lists[r.mode]?.excluded.push(r.person_id);
  for (const r of hidden.rows) lists[r.mode]?.hidden.push(r.person_id);
  const a = app.rows[0];
  cacheKey = a.version;
  return (cache = normalizeDoc({ version: Number(a.version), mode: a.mode, settings: a.settings, command: a.command, lists }));
}

/** First start against an empty database: import data/state.json if there is one (it becomes the test list). */
async function seedDatabase(): Promise<Doc> {
  const doc = normalizeDoc(readFileDoc());
  cache = null;
  await writeDoc(doc, LIST_MODES);
  return doc;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

type Q = (sql: string, params?: unknown[]) => Promise<unknown>;

/** Writes one list as rows, touching only what changed since the cached copy (a draw adds a few winners). */
async function writeDataset(q: Q, mode: ListMode, d: Dataset, prev: Dataset | undefined) {
  await q(
    `insert into datasets (mode, source_file, draw_count, updated_at) values ($1, $2, $3, now())
     on conflict (mode) do update set source_file = excluded.source_file, draw_count = excluded.draw_count, updated_at = now()`,
    [mode, d.sourceFile, d.drawCount],
  );
  if (!prev || !same(prev.people, d.people)) {
    await q('delete from people where mode = $1', [mode]);
    await q(
      `insert into people (mode, ord, id, name, english_name, department)
       select $1, (t.ord - 1)::int, x.id, x.name, coalesce(x."englishName", ''), coalesce(x.department, '')
       from jsonb_array_elements($2::jsonb) with ordinality as t(elem, ord),
            jsonb_to_record(t.elem) as x(id text, name text, "englishName" text, department text)`,
      [mode, JSON.stringify(d.people)],
    );
  }
  if (!prev || !same(prev.winners, d.winners)) {
    const keep = new Set(d.winners.map((w) => w.drawId));
    const had = new Map((prev?.winners || []).map((w) => [w.drawId, w]));
    const removed = prev ? prev.winners.filter((w) => !keep.has(w.drawId)).map((w) => w.drawId) : null;
    if (removed === null) await q('delete from winners where mode = $1', [mode]);
    else if (removed.length) await q('delete from winners where mode = $1 and draw_id = any($2)', [mode, removed]);
    const added = d.winners.filter((w) => !had.has(w.drawId));
    if (added.length) {
      await q(
        `insert into winners (draw_id, mode, person_id, name, english_name, department, prize, effect, time_ms)
         select x."drawId", $1, x."personId", x.name, coalesce(x."englishName", ''), coalesce(x.department, ''),
                nullif(x."prizeDescription", ''), x.effect, x.time
         from jsonb_array_elements($2::jsonb) with ordinality as t(elem, ord),
              jsonb_to_record(t.elem) as x("drawId" text, "personId" text, name text, "englishName" text, department text,
                                           "prizeDescription" text, effect text, time bigint)
         order by t.ord`,
        [mode, JSON.stringify(added)],
      );
    }
    for (const w of d.winners) {
      const old = had.get(w.drawId);
      if (old && old.personId !== w.personId) {
        await q('update winners set person_id=$1, name=$2, english_name=$3, department=$4 where mode=$5 and draw_id=$6',
          [w.personId, w.name, w.englishName, w.department, mode, w.drawId]);
      }
    }
  }
  if (!prev || !same(prev.excluded, d.excluded)) {
    await q('delete from absentees where mode = $1', [mode]);
    if (d.excluded.length) {
      await q('insert into absentees (mode, person_id) select $1, unnest($2::text[]) on conflict do nothing', [mode, d.excluded]);
    }
  }
  if (!prev || !same(prev.hidden, d.hidden)) {
    await q('delete from hidden_people where mode = $1', [mode]);
    if (d.hidden.length) {
      await q('insert into hidden_people (mode, person_id) select $1, unnest($2::text[]) on conflict do nothing', [mode, d.hidden]);
    }
  }
}

async function writeStored(doc: Doc, changed: ListMode[]) {
  if (!dbEnabled()) {
    fs.mkdirSync(DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(doc, null, 1));
    fs.renameSync(tmp, FILE);
    cacheKey = String(fs.statSync(FILE).mtimeMs);
    cache = doc;
    return;
  }
  const prev = cache;
  await transaction(async (q) => {
    await q(
      `insert into app_state (id, version, mode, settings, command, updated_at) values (true, $1, $2, $3, $4, now())
       on conflict (id) do update set version = excluded.version, mode = excluded.mode, settings = excluded.settings,
         command = excluded.command, updated_at = now()`,
      [doc.version, doc.mode, JSON.stringify(doc.settings), doc.command ? JSON.stringify(doc.command) : null],
    );
    for (const mode of changed) await writeDataset(q, mode, doc.lists[mode], prev?.lists[mode]);
  });
  cacheKey = String(doc.version);
  cache = doc;
}

/* ---------------- public API ---------------- */

// One Node process serves the show, so a promise chain is enough to keep read-modify-write steps
// (draws, uploads, resets) from interleaving now that storage is asynchronous.
let queue: Promise<unknown> = Promise.resolve();
export function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

const summary = (d: Dataset) => ({ people: d.people.length, winners: d.winners.length, sourceFile: d.sourceFile });

function toState(doc: Doc): State {
  return {
    version: doc.version, mode: doc.mode, settings: doc.settings, command: doc.command,
    ...doc.lists[doc.mode],
    lists: { test: summary(doc.lists.test), real: summary(doc.lists.real) },
    ...(localMode() ? { localOnly: true } : {}),
  };
}

export async function load(): Promise<State> {
  return toState(await readDoc());
}

/** Saves the active list (state.mode) together with the shared settings and command. */
export async function save(next: State): Promise<State> {
  const doc = await readDoc();
  const dataset: Dataset = {
    people: next.people, sourceFile: next.sourceFile, winners: next.winners, excluded: next.excluded, hidden: next.hidden,
    drawCount: !next.winners.length && !next.excluded.length ? 0 : next.drawCount,
  };
  const updated: Doc = {
    version: doc.version + 1, mode: doc.mode, settings: omit(next.settings, LEGACY_SETTINGS_KEYS), command: next.command,
    lists: { ...doc.lists, [doc.mode]: dataset },
  };
  await writeDoc(updated, [doc.mode]);
  return toState(updated);
}

export async function setMode(mode: ListMode): Promise<State> {
  const doc = await readDoc();
  if (doc.mode === mode) return toState(doc);
  // A pending projector command belongs to the list it was issued for.
  const updated: Doc = { ...doc, version: doc.version + 1, mode, command: null };
  await writeDoc(updated, []);
  return toState(updated);
}

/** Restores the default settings only; both lists keep their players, results and absentees. */
export async function resetSettings(): Promise<State> {
  const doc = await readDoc();
  const updated: Doc = { ...doc, version: doc.version + 1, settings: defaultSettings(), command: null };
  await writeDoc(updated, []);
  return toState(updated);
}

/** Include the effective draw count because loading an older session can correct it in memory. */
export async function stateTag(view: string): Promise<string> {
  const s = await load();
  return `W/"${view}-${s.mode}-${s.version}-${s.drawCount}"`;
}

// Only the transient animation needs these names. The occupant of every slot is persisted.
let flagSamples: { mode: ListMode; time: number; names: Record<string, string[]> } | null = null;

export function showState(s: State, flagTime?: number): ShowState {
  return {
    ...(flagTime === undefined ? {} : { flag: { time: flagTime, winners: s.winners.filter(w => w.time === flagTime), excluded: s.excluded,
      passingNames: flagSamples?.mode === s.mode && flagSamples.time === flagTime ? flagSamples.names : {} } }),
    version: s.version,
    mode: s.mode,
    // the projector never learns about the lotus or the dragon
    settings: omit(s.settings, ['lotus', 'lotusDraw', 'dragon']),
    eligible: eligiblePeople(s).length,
    command: s.command,
    drawCount: s.drawCount,
  };
}

function secureInt(n: number) {
  return n <= 1 ? 0 : crypto.randomInt(n);
}

/** Called under the action lock. Keep the slot, prize and round number when replacing its occupant. */
export async function replaceAbsent(s: State, drawId: string, personId: string): Promise<Replacement | null> {
  const previous = s.winners.find(w => w.drawId === drawId);
  if (!previous || previous.personId !== personId) {
    // A retry after a lost response returns the occupant already selected for this slot (with names for its reel).
    if (!s.excluded.includes(personId)) return null;
    return { winner: previous || null, names: previous ? reelNames(s, previous, secureInt) : [] };
  }
  // the lotus place keeps its department
  const lotusDraw = s.settings.lotusDraw;
  const lotusKey = lotusDraw && lotusDraw.mode === s.mode && lotusDraw.drawId === drawId ? lotusDraw.key : null;
  const { next, result } = selectReplacement(s, previous, secureInt, lotusKey);
  // the dragon's person has now won (as the replacement): the dragon has nothing left to do
  if (result.winner && s.settings.dragon?.mode === s.mode && s.settings.dragon.personId === result.winner.personId) {
    next.settings = { ...next.settings, dragon: null };
  }
  await save(next);
  if (!flagSamples || flagSamples.mode !== s.mode || flagSamples.time !== previous.time) {
    flagSamples = { mode: s.mode, time: previous.time, names: {} };
  }
  flagSamples.names[drawId] = result.names;
  return result;
}
function shuffle<T>(a: T[]): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = secureInt(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Reapply the current department odds after each pick and save the whole round together. */
export function draw(): Promise<DrawPlan | { error: string }> {
  return withLock(async () => {
    const s = await load();
    // The first lotus queued for this list (click order) gives one prize to its department. Lotuses ahead of it
    // whose department has nobody left who can win are dropped, so the next one in line is used.
    const canWin = new Set(eligiblePeople(s).map((p) => departmentKey(p.department)));
    let queue = lotusEntries(s.settings);
    while (queue.some((e) => e.mode === s.mode) && !canWin.has(queue.find((e) => e.mode === s.mode)!.key)) queue = lotusShift({ lotus: queue }, s.mode);
    const lotusKey = queue.find((e) => e.mode === s.mode)?.key ?? null;
    // the dragon goes first: its person takes the round's first place, the lotus the next one
    const dragonId = s.settings.dragon && s.settings.dragon.mode === s.mode ? s.settings.dragon.personId : null;
    const round = pickRound(s, plannedWinnerCount(s.settings, s.drawCount), secureInt, lotusKey, dragonId);
    if (!round) return { error: 'Không còn người nào đủ điều kiện để quay.' };
    // Priority: one-off pick for this draw > per-draw script > default mode.
    const planned = plannedEffect(s.settings, s.drawCount).effect;
    // A group round rolls only between the Pháo Hoa Đêm Xuân clips, the ones that lead into the print;
    // a one-person round rolls between the others.
    const rollFrom = usesFolkPrint(plannedWinnerCount(s.settings, s.drawCount)) ? GROUP_DRAW_EFFECTS : CARD_DRAW_EFFECTS;
    const effect: EffectId = planned === 'random' ? rollFrom[secureInt(rollFrom.length)] : planned;
    // A one-person reveal uses the card selected for the round.
    const cardColor = plannedCard(s.settings, s.drawCount) ?? TIERS[secureInt(TIERS.length)];
    const { pool } = round;
    const time = Date.now();
    const winners: Winner[] = [];
    const next: State = { ...s, winners: [...s.winners], drawCount: s.drawCount + 1 };
    const recordWinner = (person: Person) => {
      const record: Winner = {
        drawId: crypto.randomUUID(), personId: person.id, name: person.name, englishName: person.englishName,
        department: person.department, effect, time,
      };
      winners.push(record);
      next.winners.push(record);
    };
    for (const person of round.people) recordWinner(person);
    const winner = round.people[0];
    const winningIds = new Set(winners.map((w) => w.personId));
    const remaining = pool.filter((p) => !winningIds.has(p.id));
    const candidates = shuffle(remaining.length || winners.length === 1 ? remaining : pool).slice(0, 80);
    if (s.settings.nextEffect) next.settings = { ...next.settings, nextEffect: null };
    // the dragon is used once, even when its person could no longer win
    if (dragonId) next.settings = { ...next.settings, dragon: null };
    if (queue.length !== lotusEntries(s.settings).length) next.settings = { ...next.settings, lotus: queue };
    if (lotusKey && round.lotusTurn) {
      // used once and leaves the queue (the next one moves up); a one-person round the dragon took leaves it
      // first in line for the next draw
      const lotusWinner = round.lotus && winners.find((w) => w.personId === round.lotus!.id);
      next.settings = { ...next.settings, lotus: lotusShift({ lotus: queue }, s.mode), lotusDraw: lotusWinner ? { drawId: lotusWinner.drawId, key: lotusKey, mode: s.mode } : null };
    }
    await save(next);
    const folkPrint = usesFolkPrint(winners.length) ? 'ruoc-rong' : undefined;
    return { drawId: winners[0].drawId, cardColor, folkPrint, winner, winners, candidates, effect, poolSize: pool.length };
  });
}
