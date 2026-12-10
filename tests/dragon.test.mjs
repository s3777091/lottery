// The dragon (Admin › Danh sách người chơi, Ctrl+Y): one person takes the next round's first place, ahead of the
// lotus. Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const mod = await import(pathToFileURL(path.resolve('src/lib/eligibility.ts')).href);
const { pickRound, departmentKey, eligiblePeople } = mod;

function rng(seed) {
  let a = seed >>> 0;
  const u32 = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) >>> 0; };
  return { randomInt: (max) => max <= 1 ? 0 : Math.floor(((u32() * 2 ** 21) + (u32() >>> 11)) / 2 ** 53 * max), u32 };
}
const TEAMS = [['AI', 35], ['Hành chính', 72], ['IT', 34], ['Kế toán', 62], ['Kinh doanh', 50], ['Marketing', 62]];
function people(teams = TEAMS) {
  const out = [];
  for (const [dep, n] of teams) for (let i = 0; i < n; i++) out.push({ id: `${dep}-${i}`, name: `${dep} ${i}`, englishName: `P ${i}`, department: dep });
  return out;
}
const win = (p, i = 0) => ({ drawId: `d${i}-${p.id}`, personId: p.id, name: p.name, englishName: p.englishName, department: p.department, effect: 'x', time: 0 });
const show = () => ({ people: people(), winners: [], excluded: [], hidden: [], settings: {} });
const ids = (list) => list.map((p) => p.id);

test('no dragon: rounds are exactly what they were (with and without a lotus)', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const s = show();
    const count = 1 + (seed % 8);
    const lotus = seed % 2 ? departmentKey('IT') : null;
    const a = pickRound(s, count, rng(seed).randomInt, lotus);
    const b = pickRound(s, count, rng(seed).randomInt, lotus, null);
    assert.deepEqual(ids(b.people), ids(a.people));
    assert.equal(b.dragon, null);
    assert.equal(b.lotusTurn, true);
  }
});

test('one winner: the dragon person always wins, and the lotus waits for the next draw', () => {
  const s = show();
  const r = rng(3);
  for (let i = 0; i < 2000; i++) {
    const round = pickRound(s, 1, r.randomInt, departmentKey('AI'), 'Marketing-7');
    assert.deepEqual(ids(round.people), ['Marketing-7']);
    assert.equal(round.dragon.id, 'Marketing-7');
    assert.equal(round.lotus, null);
    assert.equal(round.lotusTurn, false, 'the lotus had no place');
  }
});

test('many winners: dragon person in the round, lotus fills another place, no repeats', () => {
  const r = rng(17);
  for (let i = 0; i < 2000; i++) {
    const count = 2 + (i % 10);
    const round = pickRound(show(), count, r.randomInt, departmentKey('IT'), 'Kế toán-3');
    assert.equal(round.people.length, count);
    assert.equal(new Set(ids(round.people)).size, count);
    assert.ok(round.people.some((p) => p.id === 'Kế toán-3'));
    assert.equal(round.lotusTurn, true);
    assert.equal(round.lotus.department, 'IT');
    assert.notEqual(round.lotus.id, 'Kế toán-3');
  }
});

test('dragon in the lotus department: dragon first, lotus picks another person there', () => {
  const r = rng(8);
  for (let i = 0; i < 500; i++) {
    const round = pickRound(show(), 2, r.randomInt, departmentKey('AI'), 'AI-0');
    assert.ok(round.people.every((p) => p.department === 'AI'));
    assert.notEqual(round.lotus.id, 'AI-0');
  }
});

test('the dragon person lands on any place of the round equally often', () => {
  const r = rng(99), N = 10000, count = 4, at = new Array(count).fill(0);
  for (let i = 0; i < N; i++) {
    const round = pickRound(show(), count, r.randomInt, null, 'IT-5');
    at[round.people.findIndex((p) => p.id === 'IT-5')]++;
  }
  for (const n of at) assert.ok(Math.abs(n / N - 1 / count) < 0.02, `place share ${n / N}`);
});

test('a dragon person who cannot win (won, absent, hidden, unknown) is ignored: the usual draw', () => {
  const s = show();
  const all = s.people;
  const cases = [
    { ...s, winners: [win(all[0])] },
    { ...s, excluded: [all[0].id] },
    { ...s, hidden: [all[0].id] },
  ];
  for (const c of cases) {
    for (let seed = 1; seed <= 200; seed++) {
      const a = pickRound(c, 3, rng(seed).randomInt, null);
      const b = pickRound(c, 3, rng(seed).randomInt, null, all[0].id);
      assert.deepEqual(ids(b.people), ids(a.people));
      assert.equal(b.dragon, null);
      assert.ok(!ids(b.people).includes(all[0].id));
    }
  }
  const a = pickRound(s, 2, rng(1).randomInt, null);
  assert.deepEqual(ids(pickRound(s, 2, rng(1).randomInt, null, 'không có').people), ids(a.people));
});

test('the dragon as the only person left', () => {
  const all = people([['A', 2]]);
  const s = { people: all, winners: [win(all[0])], excluded: [], hidden: [], settings: {} };
  const round = pickRound(s, 5, rng(1).randomInt, 'a', 'A-1');
  assert.deepEqual(ids(round.people), ['A-1']);
  assert.equal(round.lotusTurn, false);
  assert.equal(pickRound({ ...s, winners: all.map(win) }, 1, rng(1).randomInt, null, 'A-1'), null);
  assert.equal(eligiblePeople(s).length, 1);
});

/* ---------- the odds table stays true with the dragon ---------- */

const { departmentChances, DRAW_TICKETS } = mod;
const keyOf = (p) => departmentKey(p.department);
/** Observed department shares vs the expected percents (0..1): every gap within 5 standard errors. */
function assertShares(seen, expected, N, label) {
  for (const [k, p] of expected) {
    const got = (seen.get(k) || 0) / N;
    const sigma = Math.sqrt(p * (1 - p) / N);
    assert.ok(Math.abs(got - p) < 5 * sigma + 1e-9, `${label} ${k}: ${(got * 100).toFixed(2)}% vs ${(p * 100).toFixed(2)}%`);
  }
}

test('after the dragon wins, its department is penalised like any winner and the next draw follows the table', () => {
  const s = show();
  const before = departmentChances(s).find((g) => g.key === departmentKey('IT')).percent;
  const round = pickRound(s, 1, rng(1).randomInt, null, 'IT-5');
  const after = { ...s, winners: [win(round.people[0])] };
  const table = departmentChances(after);
  assert.ok(table.find((g) => g.key === departmentKey('IT')).percent < before, 'IT has won once: lower odds');
  assert.equal(table.reduce((a, g) => a + g.tickets, 0), DRAW_TICKETS);
  const expected = new Map(table.map((g) => [g.key, g.percent / 100]));
  const r = rng(77), N = 30000, seen = new Map();
  for (let i = 0; i < N; i++) {
    const p = pickRound(after, 1, r.randomInt, null, null).people[0];
    seen.set(keyOf(p), (seen.get(keyOf(p)) || 0) + 1);
  }
  assertShares(seen, expected, N, 'next draw');
});

test('many winners: the places after the dragon follow the odds of a show where the dragon has just won', () => {
  const s = { ...show(), settings: { departmentWeights: { ai: 30, it: 5 } } }; // hand-set odds too
  const dragon = s.people.find((p) => p.id === 'Marketing-2');
  const expected = new Map(departmentChances({ ...s, winners: [win(dragon)] }).map((g) => [g.key, g.percent / 100]));
  const r = rng(2025), N = 30000, seen = new Map();
  for (let i = 0; i < N; i++) {
    const other = pickRound(s, 2, r.randomInt, null, dragon.id).people.find((p) => p.id !== dragon.id);
    seen.set(keyOf(other), (seen.get(keyOf(other)) || 0) + 1);
  }
  assertShares(seen, expected, N, 'second place');
});

test('dragon + lotus + more places: the free place follows the odds after both of them won', () => {
  const s = show();
  const dragon = s.people.find((p) => p.id === 'Kinh doanh-0');
  const lotusPerson = s.people.find((p) => p.department === 'AI'); // any AI person: only the department counts
  const expected = new Map(departmentChances({ ...s, winners: [win(dragon), win(lotusPerson, 1)] }).map((g) => [g.key, g.percent / 100]));
  const r = rng(9), N = 30000, seen = new Map();
  for (let i = 0; i < N; i++) {
    const round = pickRound(s, 3, r.randomInt, departmentKey('AI'), dragon.id);
    const free = round.people.find((p) => p !== round.dragon && p !== round.lotus);
    seen.set(keyOf(free), (seen.get(keyOf(free)) || 0) + 1);
  }
  assertShares(seen, expected, N, 'third place');
});

test('a whole show with a dragon on some rounds: tickets always add up, percents to 100%, nobody twice', () => {
  for (let n = 1; n <= 30; n++) {
    const r = rng(n * 131);
    const s = show();
    let round = 0;
    while (eligiblePeople(s).length) {
      const pool = eligiblePeople(s);
      const dragonId = r.randomInt(3) === 0 ? pool[r.randomInt(pool.length)].id : null;
      const lotus = r.randomInt(4) === 0 ? departmentKey(TEAMS[r.randomInt(TEAMS.length)][0]) : null;
      const picked = pickRound(s, [1, 1, 3, 5][r.randomInt(4)], r.randomInt, lotus, dragonId);
      if (dragonId) assert.ok(picked.people.some((p) => p.id === dragonId));
      for (const p of picked.people) s.winners.push(win(p, round));
      round++;
      if (eligiblePeople(s).length) {
        const table = departmentChances(s);
        assert.equal(table.reduce((a, g) => a + g.tickets, 0), DRAW_TICKETS);
        assert.ok(Math.abs(table.reduce((a, g) => a + g.percent, 0) - 100) < 1e-6);
      }
    }
    assert.equal(new Set(s.winners.map((w) => w.personId)).size, s.people.length);
  }
});
