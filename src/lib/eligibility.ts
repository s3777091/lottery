import type { Person, State, Winner } from './types';

type DrawPool = Pick<State, 'people' | 'winners' | 'excluded'> & { hidden?: string[]; settings: Pick<State['settings'], 'departmentWeights'> };

export const departmentKey = (value: string) => value.trim().replace(/\s+/g, ' ').normalize('NFC').toLocaleLowerCase('vi');

export function departmentWinnerCounts(s: DrawPool): Map<string, number> {
  const counts = new Map<string, number>();
  for (const w of s.winners) {
    const key = departmentKey(w.department || s.people.find((p) => p.id === w.personId)?.department || '');
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

export function eligiblePeople(s: DrawPool): Person[] {
  // Hidden people (eye icon in the admin list) never enter the draw, the reel or the odds.
  const excluded = new Set([...s.excluded, ...(s.hidden || []), ...s.winners.map((w) => w.personId)]);
  return s.people.filter((p) => !excluded.has(p.id));
}

// Integer tickets keep selection unbiased, with resolution of 0.0000000001%.
// Below the 2^48 bound supported by crypto.randomInt and exact in JavaScript.
export const DRAW_TICKETS = 1_000_000_000_000;
export const WIN_WEIGHT_FACTOR = 0.4;
// Each additional win receives a stronger penalty, with no fixed team quota.
export function departmentWeightFactor(wonCount: number): number {
  if (wonCount <= 0) return 1;
  if (wonCount === 1) return WIN_WEIGHT_FACTOR;
  if (wonCount === 2) return 0.06;
  if (wonCount === 3) return 0.0015
  // A tiny floor preserves a chance of selection at the integer ticket resolution.
  return Math.max(1e-9, 0.0001 * 0.1 ** (wonCount - 4));
}
function allocate(weights: number[], total = DRAW_TICKETS): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map((w) => w / sum * total);
  const result = raw.map(Math.floor);
  const order = raw.map((v, i) => ({ i, remainder: v - result[i] })).sort((a, b) => b.remainder - a.remainder);
  for (let n = total - result.reduce((a, b) => a + b, 0), i = 0; i < n; i++) result[order[i].i]++;
  return result;
}

type Chances = ReturnType<typeof departmentChances>;

/**
 * Current odds before rounding to tickets. Working back from the ticket-rounded percent would multiply its
 * rounding by 1/factor (x666 for a team with three wins), so the inverse below starts from the exact weights.
 */
function exactPercents(chances: Chances): Map<string, number> {
  const total = chances.reduce((sum, g) => sum + g.weight, 0);
  return new Map(chances.map((g) => [g.key, total > 0 ? g.weight / total * 100 : g.percent]));
}

/** The odds wanted after setting one team to `percent`: the other teams keep their proportions to each other. */
function targetPercents(chances: Chances, key: string, percent: number): Map<string, number> {
  const exact = exactPercents(chances);
  const others = chances.filter((g) => g.eligible > 0 && g.key !== key);
  const sum = others.reduce((total, g) => total + exact.get(g.key)!, 0);
  const out = new Map(chances.map((g) => [g.key, 0]));
  out.set(key, percent);
  for (const g of others) out.set(g.key, (100 - percent) * (sum > 0 ? exact.get(g.key)! / sum : 1 / others.length));
  return out;
}

// Float noise allowed when the wanted odds sit exactly on a limit (percent units; 10^-9 is 10 tickets).
const LIMIT_NOISE = 1e-9;

/**
 * Base weights for which departmentChances gives exactly `percents`, or null when the model cannot give them:
 * every never-winning team also receives the weight removed from teams that have won, so none of them can go
 * below that removed weight. Inverse of departmentChances, so the penalty for past wins is never applied twice.
 */
function baseWeightsFor(chances: Chances, percents: Map<string, number>, tolerance = LIMIT_NOISE): Record<string, number> | null {
  const result: Record<string, number> = Object.fromEntries(chances.map((g) => [g.key, 0]));
  const active = chances.filter((g) => g.eligible > 0);
  let removed = 0;
  for (const g of active) {
    if (g.wonCount === 0) continue;
    const factor = departmentWeightFactor(g.wonCount);
    result[g.key] = percents.get(g.key)! / factor;
    removed += result[g.key] * (1 - factor);
  }
  for (const g of active) {
    if (g.wonCount > 0) continue;
    const weight = percents.get(g.key)! - removed;
    if (weight < -tolerance) return null;
    result[g.key] = Math.max(0, weight);
  }
  const total = Object.values(result).reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return null;
  for (const k of Object.keys(result)) result[k] = result[k] / total * 100;
  return result;
}

// Strict, so a limit found by bisection needs no rounding when it is used.
const reachable = (chances: Chances, key: string, percent: number) => baseWeightsFor(chances, targetPercents(chances, key, percent), 0) !== null;

/**
 * The lowest and highest odds one team can be given while the others keep their proportions.
 * A never-winning team cannot fall below the weight teams that have won give up; a team that has won cannot rise
 * so far that a never-winning team would need less than that. Both limits move monotonically, so bisection is exact.
 */
export function departmentRange(chances: Chances, key: string): { min: number; max: number } {
  const team = chances.find((g) => g.key === key);
  const active = chances.filter((g) => g.eligible > 0);
  if (!team || !team.eligible) return { min: team?.percent ?? 0, max: team?.percent ?? 0 };
  if (active.length === 1) return { min: 100, max: 100 };
  const current = exactPercents(chances).get(key)!;
  const edge =(out: number, inside: number) => {
    // `out` cannot be reached, `inside` can: close in on the boundary to double precision.
    for (let i = 0; i < 200 && Math.abs(out - inside) > 1e-13; i++) {
      const mid = (out + inside) / 2;
      if (reachable(chances, key, mid)) inside = mid; else out = mid;
    }
    return inside;
  };
  return {
    min: reachable(chances, key, 0) ? 0 : edge(0, current),
    max: reachable(chances, key, 100) ? 100 : edge(100, current),
  };
}

export function rebalanceDepartment(chances: Chances, key: string, percent: number): Record<string, number> {
  const active = chances.filter((g) => g.eligible > 0);
  if (!active.some((g) => g.key === key)) return Object.fromEntries(chances.map((g) => [g.key, g.percent]));
  const { min, max } = departmentRange(chances, key);
  const target = Math.max(min, Math.min(max, Number.isFinite(percent) ? percent : 0));
  // At the clamped target the weights exist (a team at its limit gets base weight 0).
  // Should never be needed; if it were, keep today's odds rather than save percents as base weights.
  return baseWeightsFor(chances, targetPercents(chances, key, target))
    ?? baseWeightsFor(chances, exactPercents(chances), Infinity)
    ?? Object.fromEntries(chances.map((g) => [g.key, g.weight]));
}

export function departmentChances(s: DrawPool) {
  const pool = eligiblePeople(s);
  const counts = departmentWinnerCounts(s);
  const groups = new Map<string, { key: string; name: string; eligible: number; wonCount: number; percent: number }>();
  for (const p of s.people) {
    const key = departmentKey(p.department);
    const wonCount = counts.get(key) || 0;
    if (!groups.has(key)) groups.set(key, { key, name: p.department.trim() || 'Chưa có phòng ban', eligible: 0, wonCount, percent: 0 });
  }
  for (const p of pool) groups.get(departmentKey(p.department))!.eligible++;
  const rows = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  let weights = rows.map((g) => {
    const configured = s.settings.departmentWeights;
    // Teams start equally, regardless of headcount; manual weights remain optional.
    const base = configured && Object.hasOwn(configured, g.key) ? Math.max(0, configured[g.key]) : 1;
    return base;
  });
  // If every remaining team had 0%, resume with equal team base weights.
  if (!weights.some((w) => w > 0)) weights = rows.map((g) => g.eligible > 0 ? 1 : 0);
  // Each never-winning team receives the full removed weight before normalization.
  const removed = rows.reduce((sum, g, i) => sum + weights[i] * (1 - (g.eligible > 0 ? departmentWeightFactor(g.wonCount) : 0)), 0);
  const adjusted = rows.map((g, i) => {
    if (!g.eligible) return 0;
    return g.wonCount === 0 ? weights[i] + removed : weights[i] * departmentWeightFactor(g.wonCount);
  });
  // After the last team with positive odds is exhausted, keep the remaining teams drawable.
  const finalWeights = adjusted.some((weight) => weight > 0) ? adjusted
    : rows.map((g) => g.eligible > 0 ? departmentWeightFactor(g.wonCount) : 0);
  const shares = allocate(finalWeights);
  return rows.map((g, i) => ({ ...g, weight: finalWeights[i], tickets: shares[i], percent: shares[i] / DRAW_TICKETS * 100 }));
}

/** Select independently on every draw, with no department quota or forced balancing. */
export function selectDepartment(chances: ReturnType<typeof departmentChances>, ticket: number) {
  if (!Number.isSafeInteger(ticket) || ticket < 0 || ticket >= DRAW_TICKETS) throw new RangeError('Invalid draw ticket');
  let cumulative = 0;
  return chances.find((g) => {
    cumulative += g.tickets;
    return ticket < cumulative;
  });
}

/**
 * The complete selection used by the server, testable without writing draw results.
 * `lotusKey` (the lotus in Admin › Tỷ lệ): the pick is one of that department's people who can still win, each
 * equally likely; when nobody there can win any more, the usual odds decide.
 */
export function selectWinner(s: DrawPool, randomInt: (max: number) => number, lotusKey?: string | null) {
  const pool = eligiblePeople(s);
  if (!pool.length) return null;
  const chances = departmentChances(s);
  if (lotusKey) {
    const people = pool.filter((p) => departmentKey(p.department) === lotusKey);
    if (people.length) {
      const index = randomInt(people.length);
      if (!Number.isInteger(index) || index < 0 || index >= people.length) throw new Error('Invalid person selection');
      return { winner: people[index], pool, chances, lotus: true };
    }
  }
  if (chances.reduce((sum, g) => sum + g.tickets, 0) !== DRAW_TICKETS) throw new Error('Invalid probability total');
  const team = selectDepartment(chances, randomInt(DRAW_TICKETS));
  if (!team) throw new Error('Draw did not select a department');
  const people = pool.filter((p) => departmentKey(p.department) === team.key);
  const index = randomInt(people.length);
  if (!Number.isInteger(index) || index < 0 || index >= people.length) throw new Error('Invalid person selection');
  return { winner: people[index], pool, chances, lotus: false };
}

/**
 * The people of one round, as the server draws them: up to `count` picks, each made with the odds after the picks
 * before it (a team that just won is penalised at once). With a lotus team the first pick comes from that team; the
 * rest follow the usual odds, so the team can still win again, only less likely. The lotus person is then put at a
 * random place in the round, so the order on the flag gives nothing away.
 *
 * The dragon (`dragonId`, Admin › Danh sách with Ctrl+Y) comes before the lotus: that one person takes the round's
 * first place when they can still win. The lotus then has the next place; in a one-person round it gets no place and
 * stays armed for the following draw (`lotusTurn` false).
 * Returns null when nobody can win; `lotus` / `dragon` are the people they gave (null when not used).
 */
export function pickRound(s: DrawPool, count: number, randomInt: (max: number) => number, lotusKey?: string | null, dragonId?: string | null) {
  const pool = eligiblePeople(s);
  if (!pool.length) return null;
  const dragon = dragonId ? pool.find((p) => p.id === dragonId) ?? null : null;
  const picked: Person[] = [];
  const winners: Pick<Winner, 'personId' | 'department'>[] = [...s.winners];
  const add = (p: Person) => { picked.push(p); winners.push({ personId: p.id, department: p.department }); };
  const total = Math.min(Math.max(1, Math.floor(count) || 1), pool.length);
  if (dragon) add(dragon);
  const lotusTurn = picked.length < total;
  let lotus: Person | null = null;
  if (lotusTurn) {
    const first = selectWinner({ ...s, winners: winners as Winner[] }, randomInt, lotusKey);
    if (first) {
      add(first.winner);
      if (first.lotus) lotus = first.winner;
    }
  }
  while (picked.length < total) {
    const next = selectWinner({ ...s, winners: winners as Winner[] }, randomInt);
    if (!next) break;
    add(next.winner);
  }
  // the dragon and lotus people go to random places among the rest, so the order on the flag gives nothing away
  const special = [dragon, lotus].filter((p): p is Person => p !== null);
  if (special.length && picked.length > 1) {
    const rest = picked.filter((p) => !special.includes(p));
    for (const p of special) rest.splice(randomInt(rest.length + 1), 0, p);
    picked.splice(0, picked.length, ...rest);
  }
  return { people: picked, pool, lotus, dragon, lotusTurn };
}

/**
 * Release one prize and draw again using the remaining eligible people and current department odds.
 * `lotusKey`: the place was the lotus pick, so its replacement comes from the same department while anyone there can win.
 */
export function selectReplacement<T extends DrawPool>(s: T, previous: Winner, randomInt: (max: number) => number, lotusKey?: string | null) {
  const next = { ...s, excluded: [...s.excluded, previous.personId], winners: s.winners.filter(w => w.drawId !== previous.drawId) };
  const selection = selectWinner(next, randomInt, lotusKey);
  const names: string[] = [];
  let winner: Winner | null = null;
  if (selection) {
    const person = selection.winner;
    winner = { ...previous, personId: person.id, name: person.name, englishName: person.englishName, department: person.department };
    next.winners = s.winners.map(w => w.drawId === previous.drawId ? winner! : w);
    // The reel's names come after the pick, so they never change who wins.
    names.push(...reelNames(next, winner, randomInt));
  }
  return { next, result: { winner, names } };
}

// How many names the board's reel spins through, and the fewest it should show
export const REEL_NAMES = 24;
const REEL_MIN = 6;

/**
 * The names the group board's reel spins through before it stops on a replacement: people of the winner's department
 * who can still win (no one who has won, no one reported absent), shuffled. When that department has almost no one left
 * the reel is topped up from the other departments' eligible people. Display only: the winner is already chosen.
 * s: the state with the winner already in place (so they and every other winner are out of the pool).
 */
export function reelNames(s: DrawPool, winner: Pick<Winner, 'personId' | 'department' | 'englishName' | 'name'>, randomInt: (max: number) => number): string[] {
  const pool = eligiblePeople(s).filter(p => p.id !== winner.personId);
  const key = departmentKey(winner.department || '');
  const pick = (people: Person[], count: number) => {
    const left = people.slice(), out: Person[] = [];
    while (left.length && out.length < count) {
      const i = randomInt(left.length);
      out.push(left[i]);
      left[i] = left[left.length - 1];
      left.pop();
    }
    return out;
  };
  let people = pick(pool.filter(p => departmentKey(p.department) === key), REEL_NAMES);
  if (people.length < REEL_MIN) people = people.concat(pick(pool.filter(p => departmentKey(p.department) !== key), REEL_MIN - people.length));
  const label = (p: Pick<Person, 'englishName' | 'name'>) => p.englishName?.trim() || p.name;
  const own = label(winner);
  return people.map(label).filter(name => name && name !== own);
}
