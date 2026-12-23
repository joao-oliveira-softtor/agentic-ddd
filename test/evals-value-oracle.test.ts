// An independent oracle of the reading rule (#385): first against the cases of
// the table, then against readValue. Checked in these cases, not proved.
import { describe, expect, test } from 'bun:test';
import table from '../docs/superpowers/validation/2026-12-22-value-measurement/rule-cases.json';
import { readValue, type ValueInput } from '../scripts/evals/value-reading';
import { campaign, ids, type Spec } from './helpers/value-campaigns';
import { confront } from './helpers/value-confront';
import { draw, seeded, shrink } from './helpers/value-draw';
import { toInput } from './helpers/value-input';
import { readOracle, type Campaign } from './helpers/value-oracle';

interface Case extends Spec {
  id: string;
  first?: string;
  quality?: string;
  money?: string;
  note?: string;
}
const cases = table.cases as unknown as Case[];
// The time limits of this file add up to less than 90 s.

/** The words as the table prints them, next to the case data. */
function wordsOf(q: 'first' | 'quality' | 'money', answer: string): string {
  const words = (a: string) =>
    table.answers[q].find((x) => x.answer === a)!.words;
  const [, joined] = answer.split('no-claim: ');
  if (!joined) return words(answer);
  return `no claim: ${joined
    .split(', ')
    .map((name) => words(`no-claim: ${name}`).replace('no claim: ', ''))
    .join('; ')}`;
}
const noteOf = (q: string, note: string) =>
  table.notes.find((n) => n.question === q && n.note === note)!.words;

describe('the oracle against the cases of the table', () => {
  test(`the ${cases.length} cases, in both readings`, () => {
    for (const c of cases) {
      const read = readOracle(campaign(c));
      for (const r of [read.official, read.withoutFindings])
        for (const q of ['first', 'quality', 'money'] as const)
          if (c[q]) {
            expect([c.id, q, r[q].answer]).toEqual([c.id, q, c[q]!]);
            expect(r[q].words).toBe(
              wordsOf(q, c[q]!) +
                (q === (c.first ? 'first' : 'quality') && c.note
                  ? noteOf(q, c.note)
                  : ''),
            );
          }
      const noted = c.first
        ? read.official.first.note
        : read.official.quality.note;
      expect([c.id, noted]).toEqual([c.id, c.note ?? null]);
    }
  }, 5_000);
});

/** The differences of a campaign, with the smallest one that repeats the first. */
function differences(c: Campaign): string[] {
  const found = confront(c);
  if (!found.length) return [];
  const what = found[0]!.split(':')[0]!;
  const least = shrink(c, (s) =>
    confront(s).some((d) => d.split(':')[0] === what),
  );
  return [...found.slice(0, 5), JSON.stringify(least)];
}

/** T13 and the example of a finding, which the table describes in words. */
function described(): Campaign[] {
  const t13 = campaign({ F: [100, 100], S: [100, 100] });
  for (const p of t13.projects) {
    p.build = ['K', 'A'];
    p.end = ['K', 'A2'];
  }
  for (const r of t13.runs)
    [r.build, r.end] = [
      ['K', 'A'],
      ['K', 'A2'],
    ];
  Object.assign(t13.runs[0]!, { end: [] });
  const found = campaign({ F: [100, 100], S: [100, 100] });
  found.runs.find((r) => r.project === 1)!.finding = true;
  return [t13, found];
}

describe('readValue against the oracle', () => {
  test(`the ${cases.length} cases, T13 and the finding, in both readings`, () => {
    for (const c of cases)
      expect([c.id, differences(campaign(c))]).toEqual([c.id, []]);
    // line 9 of the first table: F wins the duels but its average is not above
    const runs = [52, 52, 52, 52, 42];
    const level = campaign({ F: [runs, runs] });
    expect(differences(level)).toEqual([]);
    expect(readOracle(level).official.first).toMatchObject({
      answer: 'no-gain',
      numbers: { swaps: { F: 12 } },
    });
    const [t13, found] = described();
    expect(differences(t13!)).toEqual([]);
    expect(differences(found!)).toEqual([]);
    const one = readValue(toInput(t13!)).official.teams.F.eachRun[0]!;
    expect(one).toMatchObject({
      keptCouldBreak: 1,
      keptBroken: 1,
      keptRightAtEnd: 0,
      newOrAlteredWrong: 1,
    });
    const money = readValue(toInput(found!));
    expect(money.official.money.reasons).toEqual([
      'fewer-finished',
      'far-below',
    ]);
    expect(money.withoutFindings.money.outcome).toBe('cheaper');
  }, 8_000);

  /** dollars of a run of F, and of S */
  const PRICES = [
    [0.7999, 1],
    [0.8, 1],
    [0.8001, 1],
    [1, 1],
    [1.2, 1],
  ] as const;
  const COUNTS = Array.from({ length: 6 ** 4 }, (_, i) =>
    [0, 1, 2, 3].map((k) => Math.floor(i / 6 ** k) % 6),
  );
  const fewer = ([a, b, c, d]: number[]) => a! + b! < c! + d!;
  /** where the counts let F be cheaper */
  const open = (n: number[]) =>
    n[0]! >= 4 && n[1]! >= 4 && !fewer(n) && n[2]! + n[3]! > 0;

  /** Five runs of each team, with 10 rules: n of them finished. */
  function listed(i: number, price: (typeof PRICES)[number]): Campaign {
    const counts = COUNTS[i]!;
    // an unfinished system misses one rule, or in some of them every rule
    const short = i % 7 === 0 ? 0 : 90;
    const runs = (n: number) =>
      Array.from({ length: 5 }, (_, r) => (r < n ? 100 : short));
    const c = campaign({
      F: [runs(counts[0]!), runs(counts[1]!)],
      S: [runs(counts[2]!), runs(counts[3]!)],
      costUsd: { F: price[0], S: price[1] },
      cut: i % 11 === 1 ? ['F'] : i % 11 === 2 ? ['S'] : [],
    });
    const rules = ids(10);
    for (const p of c.projects) p.build = p.end = rules;
    for (const r of c.runs) {
      r.end = rules.slice(0, r.end.length / 10);
      r.build = rules;
    }
    return c;
  }

  function check(i: number, price: (typeof PRICES)[number]) {
    const c = listed(i, price);
    expect([i, price, differences(c)]).toEqual([i, price, []]);
    if (readValue(toInput(c)).official.money.outcome === 'cheaper')
      expect([price[0] > 0.8, fewer(COUNTS[i]!)]).toEqual([false, false]);
  }

  test('the 1,296 counts of finished systems, each at one price in turn', () => {
    for (const i of COUNTS.keys()) check(i, PRICES[i % PRICES.length]!);
  }, 28_000);

  const OPEN = [...COUNTS.keys()].filter((i) => open(COUNTS[i]!));
  test('the 135 counts that let F be cheaper, at every price', () => {
    expect(OPEN).toHaveLength(135);
    for (const i of OPEN) for (const price of PRICES) check(i, price);
  }, 16_000);

  const DRAWS = 1_000;
  test(`${DRAWS} campaigns drawn near the limits, seed 385`, () => {
    const random = seeded(385);
    for (let i = 0; i < DRAWS; i++)
      expect([i, differences(draw(random))]).toEqual([i, []]);
  }, 28_000);

  test('a difference is reduced to the smallest campaign that keeps it', () => {
    const random = seeded(385);
    const least = shrink(draw(random), (c) =>
      c.runs.some((r) => r.team === 'F' && r.finding !== undefined),
    );
    expect(least.lost).toEqual([]);
    expect(least.runs.filter((r) => r.finding)).toEqual([]);
    for (const r of least.runs) {
      expect(r.sessions.build).toEqual({
        usd: r.team === 'F' ? 0.5 : 1,
        inPart: false,
      });
      expect(r.sessions.change).toEqual({ usd: 0, inPart: false });
      expect(r.sonnetShare ?? 0).toBe(0);
      expect(r.build).toEqual(least.projects[r.project]!.build);
    }
  }, 1_000);

  test('what the reading refuses', () => {
    const good = () => toInput(campaign({}));
    expect(() => readValue(good())).not.toThrow();
    type Input = ReturnType<typeof edit>;
    const edit = () => structuredClone(good()) as Mutable<ValueInput>;
    const refused: [string, (v: Input) => unknown][] = [
      ['one project', (v) => delete v.rules.beta],
      ['a name of digits', (v) => (v.rules['1'] = v.rules.beta!)],
      ['an empty list', (v) => (v.rules.alpha!.final = [])],
      ['a repeated rule', (v) => v.rules.alpha!.build.push('R0')],
      ['a repeated record', (v) => v.records.push(v.records[0]!)],
      ['a repeated score', (v) => v.scores.push(v.scores[0]!)],
      ['a sixth run', (v) => sixth(v)],
      ['run 0', (v) => (v.records[0]!.run = v.scores[0]!.run = 0)],
      ['no session of the build', (v) => v.records[0]!.sessions.shift()],
      ['no session of the change', (v) => v.records[0]!.sessions.pop()],
      ['a negative cost', (v) => (v.records[0]!.sessions[0]!.costUsd = -1)],
      ['a rule left out', (v) => delete v.scores[0]!.final.R0],
      ['a rule not in force', (v) => (v.scores[0]!.build.X = true)],
      ['a record with no score', (v) => v.scores.pop()],
      ['a score with no record', (v) => v.records.pop()],
      [
        'a finding with no record',
        (v) => v.findings.push({ project: 'alpha', arm: 'F', run: 6 }),
      ],
      ['a lost run not in the plan', (v) => lose(v, 'gamma', 1, 1)],
      ['a lost run 6', (v) => lose(v, 'alpha', 6, 1)],
      ['a lost negative cost', (v) => lose(v, 'alpha', 1, -1)],
      ['a block that does not match', (v) => (v.records[0]!.block = 2)],
    ];
    for (const [what, change] of refused) {
      const input = edit();
      change(input);
      expect(() => readValue(input), what).toThrow();
    }
  }, 2_000);
});

type Mutable<T> = T extends readonly (infer E)[]
  ? Mutable<E>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;
function sixth(v: Mutable<ValueInput>) {
  v.records.push({ ...v.records[0]!, run: 6, block: 11 });
  v.scores.push({ ...v.scores[0]!, run: 6 });
}
function lose(
  v: Mutable<ValueInput>,
  project: string,
  run: number,
  costUsd: number,
) {
  v.lost.push({ project, arm: 'F', run, costUsd });
}
