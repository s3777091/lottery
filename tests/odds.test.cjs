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
const { departmentChances, selectDepartment, rebalanceDepartment, eligiblePeople, DRAW_TICKETS } = loaded.exports;
const { selectWinner, selectReplacement } = loaded.exports;
const state = () => ({
  people: Array.from({ length: 60 }, (_, i) => ({ id: String(i), department: ['A', 'B', 'C'][Math.floor(i / 20)] })),
  winners: [], excluded: [], settings: { departmentWeights: { a: 10, b: 40, c: 50 } },
});

test('flag replacement uses the post-absence ticket boundaries and keeps the prize in the same slot', () => {
  const s = state();
  s.people = s.people.map(p => ({ ...p, name: 'Name ' + p.id, englishName: 'Alias ' + p.id }));
  const occupant = { ...s.people[0], personId: '0', drawId: 'slot-1', time: 123, prizeDescription: 'Prize' };
  const other = { ...s.people[20], personId: '20', drawId: 'slot-2', time: 123 };
  Object.assign(s, { winners: [occupant, other], excluded: ['2'], drawCount: 7 });
  const released = { ...s, winners: [other], excluded: ['2', '0'] };
  const chances = departmentChances(released);
  let boundary = 0;
  for (const team of chances) {
    for (const ticket of [boundary, boundary + team.tickets - 1]) {
      const { next, result } = selectReplacement(s, occupant, max => max === DRAW_TICKETS ? ticket : 0);
      assert.equal(result.winner.department.toLowerCase(), team.key);
      assert.ok(eligiblePeople(released).some(p => p.id === result.winner.personId));
      assert.equal(result.winner.drawId, occupant.drawId);
      assert.equal(result.winner.prizeDescription, 'Prize');
      assert.deepEqual(next.winners, [result.winner, other]);
      assert.deepEqual(next.excluded, released.excluded);
      assert.equal(next.drawCount, 7);
    }
    boundary += team.tickets;
  }
  assert.deepEqual(s.winners, [occupant, other]);
});

test('flag slot stays empty when everyone else has already won or is absent', () => {
  const s = state();
  const person = s.people[0];
  const occupant = { ...person, personId: person.id, drawId: 'last' };
  Object.assign(s, { people: [person], winners: [occupant] });
  const { next, result } = selectReplacement(s, occupant, () => assert.fail('empty pool must not draw'));
  assert.deepEqual(result, { winner: null, names: [] });
  assert.deepEqual(next.winners, []);
  assert.deepEqual(next.excluded, [person.id]);
});

test('five never-winning teams each receive the entire five removed weight units', () => {
  const s = {people: [], winners: [], excluded: [], settings: {departmentWeights: {}}};
  for (let i = 0; i < 6; i++) {
    s.settings.departmentWeights[`t${i}`] = 25 / 3;
    for (let j = 0; j < 3; j++) s.people.push({id: `${i}-${j}`, department: `T${i}`});
  }
  s.winners.push({personId: '0-0', department: 'T0'});
  const rows = departmentChances(s);
  assert.ok(Math.abs(rows[0].weight - 10 / 3) < 1e-12);
  for (const row of rows.slice(1)) assert.ok(Math.abs(row.weight - (25 / 3 + 5)) < 1e-12);
  assert.equal(rows.reduce((sum, row) => sum + row.tickets, 0), DRAW_TICKETS);
});

test('penalty redistributes probability to all other teams without coarse rounding', () => {
  const s = state();
  s.winners.push({ personId: '0', department: 'A' });
  const rows = departmentChances(s);
  assert.equal(rows.reduce((sum, g) => sum + g.tickets, 0), DRAW_TICKETS);
  const expected = [4 / 106, 46 / 106, 56 / 106];
  rows.forEach((g, i) => assert.ok(Math.abs(g.tickets / DRAW_TICKETS - expected[i]) < 1 / DRAW_TICKETS));
  assert.ok(rows[1].percent > 40 && rows[2].percent > 50);
  let start = 0;
  for (const row of rows) {
    assert.equal(selectDepartment(rows, start).key, row.key);
    assert.equal(selectDepartment(rows, start + row.tickets - 1).key, row.key);
    start += row.tickets;
  }
});

test('tiny positive odds survive; zero odds have no tickets', () => {
  const s = state();
  s.settings.departmentWeights = { a: 0.000001, b: 0, c: 99.999999 };
  const rows = departmentChances(s);
  assert.equal(rows[0].tickets, 10000);
  assert.equal(rows[1].tickets, 0);
  assert.equal(selectDepartment(rows, 10000).key, 'c');
});

test('editing actual odds after a win does not apply penalty twice', () => {
  const s = state();
  s.winners.push({ personId: '0', department: 'A' });
  s.settings.departmentWeights = rebalanceDepartment(departmentChances(s), 'a', 12.345678);
  assert.ok(Math.abs(departmentChances(s)[0].percent - 12.345678) < 1e-9);
});

test('no total or department cap, no duplicate winners, exhausted teams stop', () => {
  const s = state();
  for (let i = 0; i < 20; i++) {
    const rows = departmentChances(s);
    assert.ok(rows[0].tickets > 0);
    assert.equal(selectDepartment(rows, 0).key, 'a');
    const person = eligiblePeople(s).find(p => p.department === 'A');
    s.winners.push({ personId: person.id, department: 'A' });
  }
  assert.equal(new Set(s.winners.map(w => w.personId)).size, 20);
  assert.equal(departmentChances(s)[0].tickets, 0);
  s.winners = [];
  assert.equal(departmentChances(s)[0].percent, 10);
  s.people = s.people.filter(p => p.department === 'A');
  assert.equal(departmentChances(s)[0].percent, 100);
});

test('secure random sampling follows the configured distribution', () => {
  const rows = departmentChances(state());
  const counts = { a: 0, b: 0, c: 0 };
  const n = 200000;
  for (let i = 0; i < n; i++) counts[selectDepartment(rows, crypto.randomInt(DRAW_TICKETS)).key]++;
  for (const row of rows) {
    const p = row.percent / 100;
    assert.ok(Math.abs(counts[row.key] - n * p) < 7 * Math.sqrt(n * p * (1 - p)));
  }
});

test('every additional win lowers odds further and redistributes to other teams', () => {
  const s = state();
  let previous = departmentChances(s);
  for (let n = 1; n <= 4; n++) {
    s.winners.push({ personId: String(n - 1), department: 'A' });
    const rows = departmentChances(s);
    const weight = 10 * [1, 0.4, 0.06, 0.0015, 0.0001][n];
    assert.ok(Math.abs(rows[0].percent - weight / (110 - weight) * 100) < 1e-9);
    assert.ok(rows[0].percent < previous[0].percent);
    assert.ok(rows[1].percent > previous[1].percent);
    assert.ok(rows[2].percent > previous[2].percent);
    assert.equal(rows.reduce((sum, g) => sum + g.tickets, 0), DRAW_TICKETS);
    previous = rows;
  }
  s.settings.departmentWeights = rebalanceDepartment(previous, 'a', 0.0005);
  assert.ok(Math.abs(departmentChances(s)[0].percent - 0.0005) < 1e-9);
});

test('default odds are equal for small and large teams and gains are equal', () => {
  const s = state();
  s.settings.departmentWeights = {};
  s.people = s.people.filter(p => p.department !== 'A' || p.id === '0');
  let rows = departmentChances(s);
  assert.ok(Math.abs(rows[0].percent - rows[1].percent) < 1e-9);
  s.winners.push({personId: '40', department: 'C'});
  rows = departmentChances(s);
  assert.ok(Math.abs(rows[0].percent - 400 / 9) < 1e-9);
  assert.ok(Math.abs(rows[0].percent - rows[1].percent) < 1e-9);
  assert.ok(rows[2].percent < rows[0].percent);
});

test('an already-winning team gets no redistribution when another team wins', () => {
  const s = state();
  s.settings.departmentWeights = {};
  s.winners.push({ personId: '0', department: 'A' });
  const before = departmentChances(s);
  s.winners.push({ personId: '20', department: 'B' });
  const after = departmentChances(s);
  assert.equal(after[0].weight, before[0].weight);
  assert.ok(after[2].percent > before[2].percent);
  assert.ok(Math.abs(after[2].percent - 2200 / 30) < 1e-9);
});

test('screenshot case: AI probability increases after another team wins', () => {
  const s = { people: [], winners: [], excluded: [], settings: { departmentWeights: {} } };
  for (let team = 0; team < 9; team++) {
    const department = team === 0 ? 'AI' : `Team ${team}`;
    for (let person = 0; person < 10; person++) s.people.push({ id: `${team}-${person}`, department });
    const wins = team === 0 ? 0 : team >= 7 ? 2 : 1;
    for (let person = 0; person < wins; person++) s.winners.push({ personId: `${team}-${person}`, department });
  }
  const rows = departmentChances(s);
  const ai = rows.find(g => g.key === 'ai');
  assert.ok(Math.abs(ai.percent - 72) < 1e-9);
  const n = 200000;
  let hits = 0;
  for (let i = 0; i < n; i++) if (selectDepartment(rows, crypto.randomInt(DRAW_TICKETS)).key === 'ai') hits++;
  const p = ai.percent / 100;
  assert.ok(Math.abs(hits - n * p) < 7 * Math.sqrt(n * p * (1 - p)));
  s.winners.push({ personId: '1-1', department: 'Team 1' });
  const after = departmentChances(s);
  assert.ok(Math.abs(after.find(g => g.key === 'ai').percent - 75.7777777777778) < 1e-9);
  assert.equal(after.find(g => g.key === 'team 2').weight, rows.find(g => g.key === 'team 2').weight);
  // Same state stays stable; merely loading or waiting must never change draw odds.
  assert.deepEqual(departmentChances(s), after);
});

test('exhausting a team never adds weight to another already-winning team', () => {
  const s = state();
  s.settings.departmentWeights = {};
  s.people = s.people.filter(p => p.department !== 'B' || p.id === '20');
  s.winners.push({personId: '0', department: 'A'});
  const before = departmentChances(s);
  s.winners.push({personId: '20', department: 'B'});
  const after = departmentChances(s);
  assert.equal(after[0].weight, before[0].weight);
  assert.ok(after[2].tickets > before[2].tickets);
  assert.equal(after[1].tickets, 0);
});

test('selection continues when only already-winning teams with zero configured odds remain', () => {
  const s = state();
  s.people = s.people.filter((p) => ['0', '20', '21'].includes(p.id));
  s.settings.departmentWeights = { a: 100, b: 0 };
  s.winners.push({ personId: '20', department: 'B' });
  assert.equal(selectWinner(s, () => 0).winner.id, '0');
  s.winners.push({ personId: '0', department: 'A' });
  assert.equal(selectWinner(s, () => 0).winner.id, '21');
});

test('full server selection: 100 complete sessions, 6000 draws, no duplicates or lost tickets', () => {
  for (let session = 0; session < 100; session++) {
    const s = state();
    s.settings.departmentWeights = {};
    const seen = new Set();
    for (let turn = 0; turn < 60; turn++) {
      const before = departmentChances(s);
      const selection = selectWinner(s, max => crypto.randomInt(max));
      assert.ok(selection);
      assert.ok(!seen.has(selection.winner.id));
      seen.add(selection.winner.id);
      s.winners.push({personId: selection.winner.id, department: selection.winner.department});
      const after = departmentChances(s);
      if (after.some(g => g.eligible && g.wonCount === 0)) {
        for (let i = 0; i < after.length; i++) {
          if (before[i].wonCount > 0 && after[i].wonCount === before[i].wonCount) assert.equal(after[i].weight, before[i].weight);
          if (after[i].wonCount === 0 && after[i].eligible) assert.ok(after[i].tickets >= before[i].tickets);
        }
      }
    }
    assert.equal(selectWinner(s, max => crypto.randomInt(max)), null);
    assert.equal(seen.size, 60);
  }
});

// A seeded generator, so two runs can be given the same random numbers.
const seeded = (seed) => (max) => {
  seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
  return Number((BigInt(seed) * 4294967296n + BigInt(Math.imul(seed, 3266489917) >>> 0)) % BigInt(max));
};
const named = () => {
  const s = state();
  s.people = s.people.map(p => ({ ...p, name: 'Name ' + p.id, englishName: 'Alias ' + p.id }));
  return s;
};

test('the reel spins only through people of the winner\'s department who can still win', () => {
  for (let run = 0; run < 200; run++) {
    const s = named();
    const winners = [0, 21, 22, 40].map(i => ({ ...s.people[i], personId: String(i), drawId: 'slot-' + i, time: 1 }));
    Object.assign(s, { winners, excluded: ['1', '23', '41'] });
    const { next, result } = selectReplacement(s, winners[0], seeded(run + 1));
    const byLabel = new Map(s.people.map(p => [p.englishName, p]));
    const out = new Set([...next.excluded, ...next.winners.map(w => w.personId)]);
    assert.ok(result.names.length >= 6 && result.names.length <= 24);
    assert.equal(new Set(result.names).size, result.names.length);
    assert.ok(!result.names.includes(result.winner.englishName));
    for (const name of result.names) {
      const person = byLabel.get(name);
      assert.ok(person, name);
      assert.ok(!out.has(person.id), `${name} has already won or is absent`);
      assert.equal(person.department, result.winner.department);
    }
  }
});

test('the reel is topped up from other departments when the winner\'s has almost no one left', () => {
  const s = named();
  // department A keeps only two people who can still win
  const gone = s.people.filter(p => p.department === 'A').slice(2).map(p => p.id);
  const occupant = { ...s.people[0], personId: '0', drawId: 'slot', time: 1 };
  Object.assign(s, { winners: [occupant], excluded: gone.filter(id => id !== '0'), settings: { departmentWeights: { a: 100, b: 0, c: 0 } } });
  const { next, result } = selectReplacement(s, occupant, seeded(7));
  assert.equal(result.winner.department, 'A');
  const out = new Set([...next.excluded, ...next.winners.map(w => w.personId)]);
  const byLabel = new Map(s.people.map(p => [p.englishName, p]));
  assert.equal(result.names.length, 6);
  for (const name of result.names) assert.ok(!out.has(byLabel.get(name).id));
});

test('the reel names never change who replaces the absent winner', () => {
  for (let run = 0; run < 300; run++) {
    const s = named();
    const occupant = { ...s.people[5], personId: '5', drawId: 'slot', time: 1 };
    const other = { ...s.people[30], personId: '30', drawId: 'other', time: 1 };
    Object.assign(s, { winners: [occupant, other], excluded: ['12'] });
    const released = { ...s, winners: [other], excluded: ['12', '5'] };
    const plain = selectWinner(released, seeded(run + 11)).winner;
    const { result } = selectReplacement(s, occupant, seeded(run + 11));
    assert.equal(result.winner.personId, plain.id);
  }
});

test('someone reported absent, or who has already won, is never drawn again', () => {
  let s = named();
  s.winners = [0, 20, 40].map(i => ({ ...s.people[i], personId: String(i), drawId: 'slot-' + i, time: 1 }));
  const absent = new Set();
  for (let round = 0; round < 40; round++) {
    const slot = s.winners[round % s.winners.length];
    absent.add(slot.personId);
    const { next, result } = selectReplacement(s, slot, max => crypto.randomInt(max));
    if (!result.winner) break;
    assert.ok(!absent.has(result.winner.personId));
    assert.ok(!s.winners.some(w => w.personId === result.winner.personId));
    s = next;
  }
});
