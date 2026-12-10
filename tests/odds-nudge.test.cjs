// The hidden odds arrows (Ctrl+Y on the Tỷ lệ tab): each click moves one team by 1 percentage point, the other
// teams keep their proportions, and the result is saved. These tests check that what is saved draws exactly the
// odds that were asked for. Run: node --test tests/odds-nudge.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const ts = require('typescript');
const compiled = ts.transpileModule(fs.readFileSync('src/lib/eligibility.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const loaded = { exports: {} };
new Function('exports', 'require', 'module', compiled)(loaded.exports, require, loaded);
const { departmentChances, departmentRange, rebalanceDepartment, selectDepartment, selectWinner, departmentKey, DRAW_TICKETS } = loaded.exports;

// Precision bar: 10 tickets out of 10^12, i.e. 0.000000001 percentage points.
const EPS = 1e-9;

const mulberry = (seed) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** The table in the admin screenshot: 9 teams, IT and Nhân sự have one winner each. */
function screenshotState() {
  const teams = [['AI', 35, 0], ['Hành chính', 72, 0], ['IT', 34, 1], ['Kế toán', 62, 0], ['Kinh doanh', 50, 0],
    ['Kỹ thuật', 61, 0], ['Marketing', 62, 0], ['Nhân sự', 64, 1], ['Sản xuất', 60, 0]];
  const s = { people: [], winners: [], excluded: [], hidden: [], settings: { departmentWeights: {} } };
  for (const [department, size, won] of teams) {
    for (let i = 0; i < size; i++) s.people.push({ id: `${department}-${i}`, department });
    for (let i = 0; i < won; i++) s.winners.push({ personId: `${department}-${i}`, department });
  }
  return s;
}

/** What PUT /api/state does with the weights: JSON round trip, the route's checks, keys normalised. */
function serverSave(s, weights) {
  const body = JSON.parse(JSON.stringify({ settings: { departmentWeights: weights } }));
  for (const [key, value] of Object.entries(body.settings.departmentWeights)) {
    assert.ok(key.length <= 160 && typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100,
      `route would refuse ${key}=${value}`);
  }
  const departmentWeights = Object.fromEntries(Object.entries(body.settings.departmentWeights).map(([k, v]) => [departmentKey(k), v]));
  return { ...s, settings: { ...s.settings, departmentWeights } };
}

/** Every ticket range belongs to the team the table shows, so the draw uses exactly the displayed odds. */
function assertTickets(rows) {
  assert.equal(rows.reduce((sum, g) => sum + g.tickets, 0), DRAW_TICKETS);
  let start = 0;
  for (const g of rows) {
    assert.equal(g.percent, g.tickets / DRAW_TICKETS * 100);
    assert.ok(g.percent >= 0 && g.percent <= 100);
    if (!g.eligible) assert.equal(g.tickets, 0, `${g.name} has nobody left but still has tickets`);
    if (g.tickets > 0) {
      assert.equal(selectDepartment(rows, start).key, g.key);
      assert.equal(selectDepartment(rows, start + g.tickets - 1).key, g.key);
    }
    start += g.tickets;
  }
}

/** One arrow click, as the admin page does it, saved and read back as the server would compute it. */
function click(s, key, delta) {
  const before = departmentChances(s);
  const team = before.find((g) => g.key === key);
  const { min, max } = departmentRange(before, key);
  const expected = Math.max(min, Math.min(max, team.percent + delta));
  const next = serverSave(s, rebalanceDepartment(before, key, team.percent + delta));
  const after = departmentChances(next);
  assertTickets(after);
  const got = after.find((g) => g.key === key).percent;
  assert.ok(Math.abs(got - expected) < EPS, `${team.name}: asked ${expected}, draws ${got}`);
  // the other teams keep their proportions to one another
  const others = before.filter((g) => g.eligible > 0 && g.key !== key);
  const sum = others.reduce((total, g) => total + g.percent, 0);
  for (const g of others) {
    const want = (100 - expected) * (sum > 0 ? g.percent / sum : 1 / others.length);
    const have = after.find((x) => x.key === g.key).percent;
    assert.ok(Math.abs(have - want) < EPS, `${g.name}: expected ${want}, draws ${have}`);
  }
  return { next, before: team.percent, expected, got, min, max };
}

test('screenshot table: starting odds are 13,58% and 2,47% as displayed', () => {
  const rows = departmentChances(screenshotState());
  assertTickets(rows);
  for (const g of rows) {
    const want = g.wonCount ? 0.4 / 16.2 * 100 : 2.2 / 16.2 * 100;
    assert.ok(Math.abs(g.percent - want) < EPS, `${g.name} ${g.percent}`);
  }
});

test('screenshot table: one click up on AI gives exactly 14,58% and is saved', () => {
  const r = click(screenshotState(), 'ai', 1);
  assert.equal(r.got.toFixed(2), '14.58');
  assert.ok(Math.abs(r.got - (2.2 / 16.2 * 100 + 1)) < EPS);
});

test('screenshot table: 2000 random arrow clicks, every one exact', (t) => {
  let s = screenshotState();
  const rand = mulberry(20261210);
  const keys = departmentChances(s).map((g) => g.key);
  let clamped = 0, worst = 0;
  for (let i = 0; i < 2000; i++) {
    const key = keys[Math.floor(rand() * keys.length)];
    const delta = rand() < 0.5 ? 1 : -1;
    const r = click(s, key, delta);
    if (r.expected !== r.before + delta) clamped++;
    worst = Math.max(worst, Math.abs(r.got - r.expected));
    s = r.next;
  }
  t.diagnostic(`2000 clicks; ${clamped} hit a team's limit; largest error ${worst.toExponential(2)} percentage points`);
});

test('pressing down to the floor: the team stops at its limit and the table still draws what it shows', () => {
  let s = screenshotState();
  // AI has never won, so it always keeps at least the weight that IT and Nhân sự gave up.
  let last = Infinity;
  for (let i = 0; i < 40; i++) {
    const r = click(s, 'ai', -1);
    s = r.next;
    assert.ok(r.got <= last + EPS);
    last = r.got;
  }
  const rows = departmentChances(s);
  const ai = rows.find((g) => g.key === 'ai');
  const { min } = departmentRange(rows, 'ai');
  assert.ok(Math.abs(ai.percent - min) < EPS, 'AI rests on its floor');
  assert.ok(min > 0);
  // the floor equals what IT and Nhân sự give up: their odds * (1 - 0,4) / 0,4
  const given = rows.filter((g) => g.wonCount > 0).reduce((sum, g) => sum + g.percent * 0.6 / 0.4, 0);
  assert.ok(Math.abs(min - given) < 1e-7, `floor ${min} vs ${given}`);
  // one more click changes nothing
  const again = click(s, 'ai', -1);
  assert.ok(Math.abs(again.got - ai.percent) < EPS);
});

test('pushing a team that has won to its ceiling, then back down', () => {
  let s = screenshotState();
  for (let i = 0; i < 120; i++) s = click(s, 'it', 1).next;
  const rows = departmentChances(s);
  const { max } = departmentRange(rows, 'it');
  assert.ok(Math.abs(rows.find((g) => g.key === 'it').percent - max) < EPS);
  for (let i = 0; i < 120; i++) s = click(s, 'it', -1).next;
  assert.ok(departmentChances(s).find((g) => g.key === 'it').percent < EPS);
});

test('2000 random tables (sizes, wins, empty teams, hidden people, saved weights), a click on each, all exact', (t) => {
  const rand = mulberry(7);
  let checked = 0, worst = 0;
  for (let run = 0; run < 2000; run++) {
    const teams = 2 + Math.floor(rand() * 11);
    const s = { people: [], winners: [], excluded: [], hidden: [], settings: { departmentWeights: {} } };
    for (let k = 0; k < teams; k++) {
      const department = `Team ${k}`;
      const size = 1 + Math.floor(rand() * 60);
      for (let i = 0; i < size; i++) s.people.push({ id: `${k}-${i}`, department });
      const wins = rand() < 0.5 ? 0 : Math.min(size, Math.floor(rand() * 6));
      for (let i = 0; i < wins; i++) s.winners.push({ personId: `${k}-${i}`, department });
      if (rand() < 0.1) for (let i = wins; i < size; i++) s.excluded.push(`${k}-${i}`); // team used up
      if (rand() < 0.2 && size > wins + 1) s.hidden.push(`${k}-${size - 1}`);
      if (rand() < 0.6) s.settings.departmentWeights[departmentKey(department)] = rand() < 0.1 ? 0 : rand() * 50;
    }
    let state = s;
    const keys = departmentChances(state).filter((g) => g.eligible > 0).map((g) => g.key);
    if (keys.length < 2) continue;
    for (let c = 0; c < 3; c++) {
      const step = rand() < 0.5 ? 1 : -1;
      const r = click(state, keys[Math.floor(rand() * keys.length)], step * (rand() < 0.2 ? 10 : 1));
      worst = Math.max(worst, Math.abs(r.got - r.expected));
      state = r.next;
      checked++;
    }
  }
  t.diagnostic(`${checked} clicks over 2000 tables; largest error ${worst.toExponential(2)} percentage points`);
});

test('after clicks, later wins still lower the winner and raise the others (penalty not doubled)', () => {
  let s = screenshotState();
  s = click(s, 'ai', 1).next;
  s = click(s, 'marketing', -1).next;
  const before = departmentChances(s);
  s = { ...s, winners: [...s.winners, { personId: 'AI-0', department: 'AI' }] };
  const after = departmentChances(s);
  const ai0 = before.find((g) => g.key === 'ai'), ai1 = after.find((g) => g.key === 'ai');
  assert.ok(ai1.percent < ai0.percent * 0.5, 'AI drops after its win');
  for (const g of after) if (g.wonCount === 0 && g.eligible) assert.ok(g.percent > before.find((x) => x.key === g.key).percent);
  // a click right after the win is exact again
  click(s, 'ai', 1);
});

test('2000 real draws on the clicked table match its odds (chi-square, p > 0,001)', (t) => {
  let s = screenshotState();
  s = click(s, 'ai', 1).next;
  s = click(s, 'ai', 1).next;
  s = click(s, 'nhân sự', 1).next;
  const rows = departmentChances(s);
  const counts = new Map(rows.map((g) => [g.key, 0]));
  const n = 2000;
  for (let i = 0; i < n; i++) {
    const { winner } = selectWinner(s, (max) => (max <= 1 ? 0 : crypto.randomInt(max)));
    counts.set(departmentKey(winner.department), counts.get(departmentKey(winner.department)) + 1);
  }
  let chi = 0;
  const lines = [];
  for (const g of rows) {
    const expected = n * g.percent / 100;
    chi += (counts.get(g.key) - expected) ** 2 / expected;
    lines.push(`${g.name} ${g.percent.toFixed(2)}% → ${(counts.get(g.key) / n * 100).toFixed(2)}%`);
  }
  t.diagnostic(lines.join(' | '));
  t.diagnostic(`chi-square ${chi.toFixed(2)} (8 degrees of freedom, limit 26,12)`);
  assert.ok(chi < 26.12, `chi-square ${chi}`);
});

test('1 000 000 draws on the clicked table land within 0,2 points of every displayed percent', (t) => {
  let s = screenshotState();
  s = click(s, 'ai', 1).next;
  s = click(s, 'it', -1).next;
  const rows = departmentChances(s);
  const counts = new Map(rows.map((g) => [g.key, 0]));
  const n = 1_000_000;
  for (let i = 0; i < n; i++) {
    const g = selectDepartment(rows, crypto.randomInt(DRAW_TICKETS));
    counts.set(g.key, counts.get(g.key) + 1);
  }
  let worst = 0;
  for (const g of rows) {
    const p = g.percent / 100;
    const seen = counts.get(g.key) / n;
    worst = Math.max(worst, Math.abs(seen - p) * 100);
    assert.ok(Math.abs(counts.get(g.key) - n * p) < 6 * Math.sqrt(n * p * (1 - p)), `${g.name}`);
  }
  t.diagnostic(`largest gap between displayed and drawn: ${worst.toFixed(3)} percentage points`);
  assert.ok(worst < 0.2);
});

test('live session: 50 sessions x 40 rounds, a draw each round with clicks in between, every click exact', (t) => {
  const rand = mulberry(42);
  let clicks = 0, draws = 0;
  for (let session = 0; session < 50; session++) {
    let s = screenshotState();
    const seen = new Set(s.winners.map((w) => w.personId));
    for (let round = 0; round < 40; round++) {
      const keys = departmentChances(s).filter((g) => g.eligible > 0).map((g) => g.key);
      if (keys.length > 1) for (let c = Math.floor(rand() * 3); c > 0; c--, clicks++) {
        s = click(s, keys[Math.floor(rand() * keys.length)], rand() < 0.5 ? 1 : -1).next;
      }
      assertTickets(departmentChances(s));
      const selection = selectWinner(s, (max) => (max <= 1 ? 0 : crypto.randomInt(max)));
      assert.ok(selection);
      assert.ok(!seen.has(selection.winner.id), 'nobody wins twice');
      seen.add(selection.winner.id);
      s = { ...s, winners: [...s.winners, { personId: selection.winner.id, department: selection.winner.department }] };
      draws++;
    }
  }
  t.diagnostic(`${draws} draws, ${clicks} clicks between them`);
});
