// The lotus (Admin › Tỷ lệ, Ctrl+Y): the next round's first prize goes to one department, the rest of the round
// follows the usual odds. Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const mod = await import(pathToFileURL(path.resolve('src/lib/eligibility.ts')).href);
const { pickRound, selectWinner, selectReplacement, departmentChances, departmentKey, eligiblePeople, DRAW_TICKETS } = mod;

/* ---------- helpers ---------- */

// Seeded randomness, so a failure can be replayed. randomInt(max) is uniform on [0, max) for max up to 2^53.
function rng(seed) {
  let a = seed >>> 0;
  const u32 = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) >>> 0; };
  const randomInt = (max) => max <= 1 ? 0 : Math.floor(((u32() * 2 ** 21) + (u32() >>> 11)) / 2 ** 53 * max);
  return { randomInt, u32 };
}

// The table in the screenshot: 9 departments with these headcounts.
const TEAMS = [['AI', 35], ['Hành chính', 72], ['IT', 34], ['Kế toán', 62], ['Kinh doanh', 50], ['Kỹ thuật', 61], ['Marketing', 62], ['Nhân sự', 64], ['Sản xuất', 60]];
function people(teams = TEAMS) {
  const out = [];
  for (const [dep, n] of teams) for (let i = 0; i < n; i++) out.push({ id: `${dep}-${i}`, name: `${dep} ${i}`, englishName: `P ${i}`, department: dep });
  return out;
}
const win = (p, i = 0) => ({ drawId: `d${i}-${p.id}`, personId: p.id, name: p.name, englishName: p.englishName, department: p.department, effect: 'x', time: 0 });

/** A random show in progress: some winners, absentees, hidden people and hand-set odds. */
function randomState(r, teams = TEAMS) {
  const all = people(teams);
  const shuffled = all.slice().sort(() => r.u32() - 2 ** 31);
  const nWin = r.randomInt(Math.min(40, all.length));
  const nEx = r.randomInt(8), nHid = r.randomInt(8);
  const weights = {};
  if (r.randomInt(2)) for (const [dep] of teams) if (r.randomInt(3)) weights[departmentKey(dep)] = r.randomInt(100) / 10;
  return {
    people: all,
    winners: shuffled.slice(0, nWin).map(win),
    excluded: shuffled.slice(nWin, nWin + nEx).map((p) => p.id),
    hidden: shuffled.slice(nWin + nEx, nWin + nEx + nHid).map((p) => p.id),
    settings: { departmentWeights: weights },
  };
}

/** The round exactly as the server drew it before the lotus existed (first pick, then pick after pick). */
function oldRound(s, count, randomInt) {
  const first = selectWinner(s, randomInt);
  if (!first) return null;
  const picked = [first.winner];
  const next = { ...s, winners: [...s.winners, win(first.winner, 9)] };
  const total = Math.min(count, first.pool.length);
  while (picked.length < total) {
    const sel = selectWinner(next, randomInt);
    if (!sel) break;
    picked.push(sel.winner);
    next.winners.push(win(sel.winner, 9));
  }
  return picked;
}

const keyOf = (p) => departmentKey(p.department);
const ids = (list) => list.map((p) => p.id);

/* ---------- without the lotus nothing changes ---------- */

test('no lotus: every round is exactly the old draw (1 000 random shows, 1 to 12 winners)', () => {
  for (let seed = 1; seed <= 1000; seed++) {
    const s = randomState(rng(seed));
    const count = 1 + (seed % 12);
    const a = rng(seed * 7919), b = rng(seed * 7919);
    const old = oldRound(s, count, a.randomInt);
    const now = pickRound(s, count, b.randomInt, null);
    assert.deepEqual(now && ids(now.people), old && ids(old), `seed ${seed}`);
    assert.equal(now?.lotus ?? null, null);
  }
});

/* ---------- one winner ---------- */

test('one winner: the lotus department always wins (5 000 rounds, every department, random shows)', () => {
  let rounds = 0;
  for (let seed = 1; seed <= 5000; seed++) {
    const r = rng(seed);
    const s = randomState(r);
    const [dep] = TEAMS[seed % TEAMS.length];
    const key = departmentKey(dep);
    const canWin = eligiblePeople(s).filter((p) => keyOf(p) === key);
    const round = pickRound(s, 1, r.randomInt, key);
    assert.equal(round.people.length, 1);
    if (!canWin.length) continue;
    rounds++;
    assert.equal(keyOf(round.people[0]), key, `seed ${seed}`);
    assert.equal(round.lotus.id, round.people[0].id);
    assert.ok(canWin.some((p) => p.id === round.people[0].id), 'only someone who can still win');
  }
  assert.ok(rounds > 4700);
});

test('one winner: everyone in the lotus department is equally likely', () => {
  const s = { people: people([['A', 5], ['B', 50]]), winners: [], excluded: [], hidden: [], settings: {} };
  const r = rng(42), seen = new Map();
  const N = 50000;
  for (let i = 0; i < N; i++) {
    const p = pickRound(s, 1, r.randomInt, 'a').people[0];
    seen.set(p.id, (seen.get(p.id) || 0) + 1);
  }
  assert.equal(seen.size, 5);
  for (const n of seen.values()) assert.ok(Math.abs(n / N - 0.2) < 0.01, `share ${n / N}`);
});

test('a lotus team with a 0% weight or many past wins still wins its round', () => {
  const all = people();
  const s = {
    people: all, excluded: [], hidden: [],
    winners: all.filter((p) => p.department === 'IT').slice(0, 5).map(win), // IT has won five times
    settings: { departmentWeights: { it: 0, ai: 50 } },
  };
  assert.ok(departmentChances(s).find((g) => g.key === 'it').percent < 0.001);
  const r = rng(7);
  for (let i = 0; i < 2000; i++) assert.equal(pickRound(s, 1, r.randomInt, 'it').people[0].department, 'IT');
});

/* ---------- many winners ---------- */

test('many winners: at least one from the lotus department, no repeats, only people who can win (4 000 rounds)', () => {
  for (let seed = 1; seed <= 4000; seed++) {
    const r = rng(seed);
    const s = randomState(r);
    const count = 2 + (seed % 15);
    const [dep] = TEAMS[(seed * 5) % TEAMS.length];
    const key = departmentKey(dep);
    const pool = eligiblePeople(s);
    const round = pickRound(s, count, r.randomInt, key);
    assert.equal(round.people.length, Math.min(count, pool.length), `seed ${seed}`);
    assert.equal(new Set(ids(round.people)).size, round.people.length, 'no one twice');
    const poolIds = new Set(ids(pool));
    assert.ok(round.people.every((p) => poolIds.has(p.id)), 'no winner, absentee or hidden person');
    if (pool.some((p) => keyOf(p) === key)) {
      assert.ok(round.lotus && keyOf(round.lotus) === key);
      assert.ok(round.people.some((p) => p.id === round.lotus.id));
    } else assert.equal(round.lotus, null);
  }
});

test('many winners: after the lotus pick the others follow the usual odds (the team is penalised as having won)', () => {
  const s = { people: people(), winners: [], excluded: [], hidden: [], settings: {} };
  const key = departmentKey('Marketing');
  // Second pick in a 2-person round: the odds of a show where Marketing has just won once.
  const after = { ...s, winners: [win(s.people.find((p) => p.department === 'Marketing'))] };
  const expected = new Map(departmentChances(after).map((g) => [g.key, g.percent / 100]));
  const r = rng(2024), N = 20000, seen = new Map();
  for (let i = 0; i < N; i++) {
    const round = pickRound(s, 2, r.randomInt, key);
    const other = round.people.find((p) => p.id !== round.lotus.id);
    seen.set(keyOf(other), (seen.get(keyOf(other)) || 0) + 1);
  }
  for (const [k, p] of expected) {
    const got = (seen.get(k) || 0) / N;
    const sigma = Math.sqrt(p * (1 - p) / N);
    assert.ok(Math.abs(got - p) < 5 * sigma + 1e-9, `${k}: ${got.toFixed(4)} vs ${p.toFixed(4)}`);
  }
  // Marketing can win the second place too, only less likely than a team that has not won
  assert.ok((seen.get(key) || 0) > 0);
  assert.ok(expected.get(key) < expected.get(departmentKey('AI')));
});

test('many winners: the lotus person lands on any place of the round equally often', () => {
  const s = { people: people(), winners: [], excluded: [], hidden: [], settings: {} };
  const r = rng(99), N = 10000, count = 5, at = new Array(count).fill(0);
  for (let i = 0; i < N; i++) {
    const round = pickRound(s, count, r.randomInt, 'ai');
    at[round.people.findIndex((p) => p.id === round.lotus.id)]++;
  }
  for (const n of at) assert.ok(Math.abs(n / N - 1 / count) < 0.02, `place share ${n / N}`);
});

test('a round larger than the people left takes everyone left, lotus included', () => {
  const all = people([['A', 2], ['B', 3]]);
  const s = { people: all, winners: [win(all[0])], excluded: [], hidden: [], settings: {} };
  const r = rng(5);
  for (let i = 0; i < 200; i++) {
    const round = pickRound(s, 10, r.randomInt, 'a');
    assert.equal(round.people.length, 4);
    assert.equal(round.lotus.id, 'A-1');
  }
});

/* ---------- when the lotus cannot be used ---------- */

test('lotus department with nobody left (all won, absent or hidden): the usual draw, unchanged', () => {
  const all = people();
  const it = all.filter((p) => p.department === 'IT');
  const s = {
    people: all, settings: {},
    winners: it.slice(0, 20).map(win), excluded: ids(it.slice(20, 30)), hidden: ids(it.slice(30)),
  };
  for (let seed = 1; seed <= 2000; seed++) {
    const a = rng(seed), b = rng(seed);
    const count = 1 + (seed % 6);
    assert.deepEqual(ids(pickRound(s, count, a.randomInt, 'it').people), ids(oldRound(s, count, b.randomInt)));
    assert.equal(pickRound(s, count, rng(seed).randomInt, 'it').lotus, null);
  }
});

test('unknown department key or an empty show', () => {
  const s = { people: people(), winners: [], excluded: [], hidden: [], settings: {} };
  const a = rng(1), b = rng(1);
  assert.deepEqual(ids(pickRound(s, 3, a.randomInt, 'không có').people), ids(oldRound(s, 3, b.randomInt)));
  assert.equal(pickRound({ ...s, people: [] }, 3, rng(1).randomInt, 'ai'), null);
});

test('department names are matched the way the odds table writes them (spaces, case, accents)', () => {
  const s = { people: [...people([['AI', 3]]), { id: 'x', name: 'X', englishName: 'X', department: '  Kế   Toán ' }], winners: [], excluded: [], hidden: [], settings: {} };
  const key = departmentChances(s).find((g) => g.name.includes('Toán')).key;
  assert.equal(key, departmentKey('kế toán'));
  for (let i = 0; i < 100; i++) assert.equal(pickRound(s, 1, rng(i).randomInt, key).people[0].id, 'x');
});

/* ---------- absent lotus winner ---------- */

test('replacing an absent lotus winner keeps the department while someone there can win', () => {
  const all = people([['A', 3], ['B', 40]]);
  const s = { people: all, winners: [win(all[0], 1)], excluded: [], hidden: [], settings: {} };
  const r = rng(11);
  for (let i = 0; i < 500; i++) {
    const { result } = selectReplacement(s, s.winners[0], r.randomInt, 'a');
    assert.equal(result.winner.department, 'A');
    assert.notEqual(result.winner.personId, all[0].id);
    assert.equal(result.winner.drawId, s.winners[0].drawId);
  }
  // nobody else in A: the usual odds
  const lone = { ...s, excluded: ['A-1', 'A-2'] };
  const { result } = selectReplacement(lone, lone.winners[0], rng(3).randomInt, 'a');
  assert.equal(result.winner.department, 'B');
});

/* ---------- a whole show ---------- */

test('a whole show: 9 departments, mixed round sizes, lotus on some rounds, until nobody is left (40 shows)', () => {
  for (let show = 1; show <= 40; show++) {
    const r = rng(show * 31);
    const s = { people: people(), winners: [], excluded: [], hidden: [], settings: {} };
    let rounds = 0;
    while (eligiblePeople(s).length) {
      const count = [1, 1, 1, 3, 5, 10][r.randomInt(6)];
      const lotus = r.randomInt(3) === 0 ? departmentKey(TEAMS[r.randomInt(TEAMS.length)][0]) : null;
      const before = eligiblePeople(s);
      const round = pickRound(s, count, r.randomInt, lotus);
      assert.equal(round.people.length, Math.min(count, before.length));
      if (lotus && before.some((p) => keyOf(p) === lotus)) assert.ok(round.people.some((p) => keyOf(p) === lotus), `show ${show} round ${rounds}`);
      for (const p of round.people) s.winners.push(win(p, rounds));
      rounds++;
      // tickets always add up to the whole while anyone is left
      if (eligiblePeople(s).length) assert.equal(departmentChances(s).reduce((a, g) => a + g.tickets, 0), DRAW_TICKETS);
    }
    assert.equal(new Set(s.winners.map((w) => w.personId)).size, people().length, 'everyone won exactly once');
  }
});

/* ---------- the queue (click order) ---------- */

const types = await import(pathToFileURL(path.resolve('src/lib/types.ts')).href);

test('lotus queue: click order, per list, the first one is used and the others move up', () => {
  const settings = { lotus: [{ key: 'it', mode: 'test' }, { key: 'ai', mode: 'real' }, { key: 'hr', mode: 'test' }, { key: 'kt', mode: 'test' }] };
  assert.deepEqual(types.lotusQueue(settings, 'test'), ['it', 'hr', 'kt']);
  assert.deepEqual(types.lotusQueue(settings, 'real'), ['ai']);
  const after = types.lotusShift(settings, 'test');
  assert.deepEqual(types.lotusQueue({ lotus: after }, 'test'), ['hr', 'kt']);
  assert.deepEqual(types.lotusQueue({ lotus: after }, 'real'), ['ai'], 'the other list keeps its lotus');
  assert.deepEqual(types.lotusShift({ lotus: [] }, 'test'), []);
});

test('lotus queue: an older single lotus and junk are read safely', () => {
  assert.deepEqual(types.lotusQueue({ lotus: { key: 'it', mode: 'test' } }, 'test'), ['it']);
  assert.deepEqual(types.lotusQueue({ lotus: null }, 'test'), []);
  assert.deepEqual(types.lotusQueue({}, 'test'), []);
  assert.deepEqual(types.lotusQueue({ lotus: [null, { key: 1 }, { key: 'x', mode: 'other' }, { key: 'ok', mode: 'test' }] }, 'test'), ['ok']);
});

test('dragon before lotus: one-person round goes to the dragon and the lotus waits; a bigger round has both', () => {
  const all = people();
  const s = { people: all, winners: [], excluded: [], hidden: [], settings: {} };
  const dragon = all.find((p) => p.department === 'AI').id;
  for (let i = 0; i < 300; i++) {
    const one = pickRound(s, 1, rng(i).randomInt, 'it', dragon);
    assert.deepEqual(ids(one.people), [dragon]);
    assert.equal(one.lotusTurn, false);
    assert.equal(one.lotus, null);
    const three = pickRound(s, 3, rng(i).randomInt, 'it', dragon);
    assert.ok(ids(three.people).includes(dragon));
    assert.equal(three.lotusTurn, true);
    assert.equal(keyOf(three.lotus), 'it');
    assert.equal(new Set(ids(three.people)).size, 3);
  }
});
