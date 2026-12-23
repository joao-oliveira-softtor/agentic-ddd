import { expect, test } from 'bun:test';
import { sha256 } from '../scripts/evals/isolation';
import {
  checkFingerprints,
  duelHalves,
  readValue,
  VALUE_READING,
  type ValueInput,
} from '../scripts/evals/value-reading';
import type { RunRecord, Score } from '../scripts/evals/value-record';
import { inputOf, RULE } from './helpers/value-rule';

type Arm = RunRecord['arm'];
/** Rules obeyed by each of the five runs, one list per project. */
type Obeyed = [number[], number[]];
interface Shape {
  F?: Obeyed;
  P?: Obeyed;
  S?: Obeyed;
  H?: Obeyed;
  /** Rules in force per project; 100 makes a count a percentage. */
  rules?: [number, number];
  /** Cost of each of the two sessions of a run. */
  cost?: Partial<Record<Arm, number>>;
  cut?: Arm[];
  share?: Partial<Record<Arm, number>>;
}
const five = (n: number) => [n, n, n, n, n];
const both = (n: number): Obeyed => [five(n), five(n)];
const PROJECTS = ['alpha', 'beta'] as const;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `R${i}`);
const scoreOf = (total: number, obeyed: number): Score =>
  Object.fromEntries(ids(total).map((id, i) => [id, i < obeyed]));

function input(shape: Shape = {}): ValueInput {
  const sizes = shape.rules ?? [100, 100];
  const records: RunRecord[] = [];
  const scores: ValueInput['scores'][number][] = [];
  for (const arm of ['F', 'P', 'S', 'H'] as const)
    PROJECTS.forEach((project, p) =>
      (shape[arm] ?? both(50))[p]!.forEach((obeyed, i) => {
        const run = i + 1;
        const session = {
          stage: 'build' as const,
          step: 'work' as const,
          model: 'haiku' as const,
          costUsd: shape.cost?.[arm] ?? 0.1,
          durationMs: 1000,
          cutByTime: false,
        };
        const sessions = [
          session,
          {
            ...session,
            stage: 'change' as const,
            step: 'prepare' as const,
            model: 'sonnet' as const,
            cutByTime: shape.cut?.includes(arm) ?? false,
          },
        ];
        const base = { project, run, sessions };
        const sonnetShare = shape.share?.[arm] ?? 0.5;
        records.push(
          arm === 'F'
            ? { ...base, arm, sonnetShare, verifyDone: true, missingUses: 1 }
            : arm === 'P'
              ? { ...base, arm, sonnetShare }
              : { ...base, arm },
        );
        const score = scoreOf(sizes[p]!, obeyed);
        scores.push({ project, arm, run, build: score, final: score });
      }),
    );
  return {
    records,
    scores,
    rules: Object.fromEntries(
      PROJECTS.map((project, p) => [
        project,
        { build: ids(sizes[p]!), final: ids(sizes[p]!) },
      ]),
    ),
    findings: [],
    lost: [],
  };
}
const without = (value: ValueInput, arm: Arm): ValueInput => {
  const gone = <T extends { arm: Arm; run: number; project: string }>(r: T) =>
    !(r.arm === arm && r.run === 5 && r.project === 'beta');
  return {
    ...value,
    records: value.records.filter(gone),
    scores: value.scores.filter(gone),
  };
};
const read = (shape: Shape) => readValue(input(shape)).official;
const answer = (sentence: 'first' | 'second') => (shape: Shape) => {
  const { outcome, detail } = read(shape)[sentence];
  return `${outcome}${detail ? `/${detail}` : ''}`;
};
const first = answer('first');
const second = answer('second');

/** Every way to give F five of the ten places of a project, as F's and the other's scores. */
function orders() {
  const all: [number[], number[]][] = [];
  for (let mask = 0; mask < 1 << 10; mask++) {
    const places = Array.from({ length: 10 }, (_, i) => i);
    const f = places.filter((i) => mask & (1 << i));
    if (f.length === 5) all.push([f, places.filter((i) => !(mask & (1 << i)))]);
  }
  return all;
}

test('37 is the fewest duels of 50 that chance gives at most 1 time in 20', () => {
  const halves = orders().map(([f, other]) => duelHalves(f, other));
  expect(halves.length).toBe(252);
  const share = (needed: number) => {
    let hits = 0;
    for (const a of halves)
      for (const b of halves) if (a + b >= 2 * needed) hits++;
    return ((100 * hits) / halves.length ** 2).toFixed(2);
  };
  expect(share(37)).toBe('4.47');
  expect(share(36)).toBe('6.12');
  expect(VALUE_READING.duelsNeeded).toBe(37);
  expect(VALUE_READING.signed).toBe(false);
});

test('a duel won counts two halves, a tie one', () => {
  expect(duelHalves([2], [1])).toBe(2);
  expect(duelHalves([1], [1])).toBe(1);
  expect(duelHalves([1], [2])).toBe(0);
});

test('helps: exactly 10 points, where floating point says less', () => {
  // 35/50 - 30/50 is 0.09999999999999998 in floating point.
  const rules: [number, number] = [50, 50];
  expect(first({ rules, F: both(35), P: both(30) })).toBe('helps');
  expect(first({ F: both(59), P: both(50) })).toBe(
    'does-not-help/helps-by-less',
  );
});

test('helps: exactly 10 points over projects of different sizes', () => {
  const rules: [number, number] = [50, 30];
  const P: Obeyed = [five(20), five(15)];
  expect(first({ rules, P, F: [five(25), five(18)] })).toBe('helps');
  expect(first({ rules, P, F: [five(25), [18, 18, 18, 18, 17]] })).not.toBe(
    'helps',
  );
});

test('helps: 37 duels are enough, 36 and a half are not', () => {
  const shape = (last: number): Shape => ({
    P: [five(50), [50, 52, 54, 56, 58]],
    F: [five(80), [100, 100, 51, last, 0]],
  });
  expect(read(shape(51)).first).toMatchObject({ outcome: 'helps', wins: 37 });
  expect(read(shape(50)).first).toMatchObject({
    outcome: 'inconclusive',
    detail: 'no-rule-applies',
    wins: 36.5,
  });
});

test('helps: F may tie P in a project but not fall below it', () => {
  const F = (last: number): Obeyed => [five(90), [60, 60, 60, 60, last]];
  expect(first({ F: F(10) })).toBe('helps');
  expect(first({ F: F(9) })).toBe('inconclusive/no-rule-applies');
});

test('inconclusive: the two counts disagree', () => {
  const F: Obeyed = [
    [58, 58, 58, 58, 100],
    [58, 58, 58, 58, 100],
  ];
  expect(first({ F })).toBe('inconclusive/counts-disagree');
});

test('it harms only when P also averages more', () => {
  const F = (last: number): Obeyed => [
    [49, 49, 49, 49, last],
    [49, 49, 49, 49, last],
  ];
  expect(first({ F: F(53) })).toBe('does-not-help/harms');
  expect(first({ F: F(54) })).toBe('does-not-help/no-gain');
});

test('no gain of 10 points: equal teams', () => {
  expect(first({})).toBe('does-not-help/no-gain');
});

test('P above 85% in one project leaves no room, except for harm', () => {
  expect(first({ F: both(85), P: both(85) })).toBe('does-not-help/no-gain');
  const P: Obeyed = [five(85), [85, 85, 85, 85, 86]];
  expect(first({ F: both(85), P })).toBe('inconclusive/no-room');
  expect(first({ F: both(95), P: both(90) })).toBe('inconclusive/no-room');
  expect(first({ F: both(80), P: both(90) })).toBe('does-not-help/harms');
});

test('a missing run of either side gives no answer', () => {
  const shape = input({ F: both(90), S: both(50), H: both(50) });
  const missing = (arm: Arm) => readValue(without(shape, arm)).official;
  expect(missing('P').first).toMatchObject({
    outcome: 'inconclusive',
    detail: 'missing-run',
    wins: null,
  });
  expect(missing('P').second.outcome).toBe('better');
  expect(missing('S').second).toMatchObject({
    outcome: 'not-shown',
    detail: 'missing-run',
  });
  expect(missing('S').first.outcome).toBe('helps');
  expect(missing('F').first.detail).toBe('missing-run');
  expect(missing('F').second.detail).toBe('missing-run');
  expect(missing('H').againstHaiku).toBeNull();
});

test('the Sonnet share sentence starts above 15 points, not at them', () => {
  const note = (F: number, P: number) =>
    read({ share: { F, P } }).first.moreSonnet;
  expect(note(0.5, 0.35)).toBeNull();
  expect(note(0.501, 0.35)).toBe('F');
  expect(note(0.35, 0.501)).toBe('P');
  expect(read({ share: { F: 0.9, P: 0.1 } }).first.text).toContain(
    'Part of the difference may come from Sonnet writing more of the code in F',
  );
});

test('the printed sentences', () => {
  const reading = read({
    F: both(60),
    P: both(50),
    S: both(50),
    cost: { F: 0.1, S: 0.2 },
  });
  expect(reading.first.text).toBe(
    "Does the framework help? (F against P, in this repository's layout, not the npm install): helps. F averages 60.00% and P 50.00%; F won 50 of 50 duels.",
  );
  expect(reading.second.text).toBe(
    'Is it worth it? (F against S, with scripted coordination): better than Sonnet alone, at 50% of its cost. F averages 60.00% and S 50.00%; F won 50 of 50 duels.',
  );
});

test('better than Sonnet says what is known of the cost', () => {
  const text = (cut: Arm[]) =>
    read({ F: both(60), cost: { F: 0.2, S: 0.3 }, cut }).second.text;
  expect(text([])).toContain('at 67% of its cost');
  expect(text(['F'])).toContain('at at least 66% of its cost');
  expect(text(['S'])).toContain('at at most 67% of its cost');
  expect(text(['F', 'S'])).toContain('at a cost not fully measured');
  expect(read({ F: both(60), cost: { S: 0 } }).second.text).toContain(
    'at a cost not fully measured',
  );
});

test('Sonnet wins: cheaper and less than 10 points worse is added at 80%', () => {
  const cost = (F: number) => ({ F, S: 0.1 });
  const F = both(55);
  const S = both(60);
  expect(second({ F, S, cost: cost(0.08) })).toBe('not-worth-it/but-cheaper');
  expect(second({ F, S, cost: cost(0.081) })).toBe('not-worth-it');
  // Exactly 10 points worse ties every duel with the head start.
  expect(second({ F: both(50), S, cost: cost(0.08) })).toBe('not-worth-it');
  expect(second({ F: both(51), S, cost: cost(0.08) })).toBe(
    'not-worth-it/but-cheaper',
  );
});

test('worth it, not worth it and not shown by cost', () => {
  const at = (F: number) => second({ cost: { F, S: 0.1 } });
  expect(at(0.08)).toBe('worth-it');
  expect(at(0.081)).toBe('not-shown/no-rule-applies');
  expect(at(0.099)).toBe('not-shown/no-rule-applies');
  expect(at(0.1)).toBe('not-worth-it');
  // As dear as Sonnet, but winning 37 by less than 10 points.
  expect(second({ F: both(55), cost: { F: 0.2, S: 0.1 } })).toBe(
    'not-shown/no-rule-applies',
  );
});

test('worth it needs 37 duels with the head start, not 36 and a half', () => {
  const at = (last: number) =>
    second({
      S: [five(50), [50, 52, 54, 56, 58]],
      F: [five(50), [100, 100, 41, last, 0]],
      cost: { F: 0.08, S: 0.1 },
    });
  expect(at(41)).toBe('worth-it');
  expect(at(40)).not.toBe('worth-it');
});

test('a team that wins no duel has 0, not no count', () => {
  const reading = read({ F: both(20) });
  expect(reading.first.wins).toBe(0);
  expect(reading.second.wins).toBe(0);
});

test('a cost measured in part is used only if it cannot change the answer', () => {
  const at = (cut: Arm, F: number) =>
    second({ cost: { F, S: 0.1 }, cut: [cut] });
  // F's real cost can only be higher.
  expect(at('F', 0.05)).toBe('not-shown/cost-measured-in-part');
  expect(at('F', 0.1)).toBe('not-worth-it');
  // S's real cost can only be higher, which makes F relatively cheaper.
  expect(at('S', 0.08)).toBe('worth-it');
  expect(at('S', 0.081)).toBe('not-shown/cost-measured-in-part');
  expect(at('S', 0.1)).toBe('not-shown/cost-measured-in-part');
  expect(second({ cut: ['F', 'S'] })).toBe('not-shown/cost-measured-in-part');
  // The verdict stands; only the unproven addition is left out.
  const lost: Shape = { F: both(55), S: both(60), cost: { F: 0.05, S: 0.1 } };
  expect(second({ ...lost, cut: ['F'] })).toBe('not-worth-it');
  expect(second({ ...lost, cut: ['S'] })).toBe('not-worth-it/but-cheaper');
});

/** The conditions of section 4, written again from the text, to be checked one against another. */
function conditions(shape: Required<Pick<Shape, 'F' | 'P'>>) {
  const wins = (a: Obeyed, b: Obeyed, bonus = 0) =>
    a.reduce(
      (n, runs, p) =>
        n +
        runs.reduce(
          (m, x) =>
            m +
            b[p]!.reduce(
              (k, y) => k + (x + bonus > y ? 1 : x + bonus === y ? 0.5 : 0),
              0,
            ),
          0,
        ),
      0,
    );
  const sum = (runs: number[]) => runs.reduce((a, b) => a + b, 0);
  const total = (o: Obeyed) => sum(o[0]) + sum(o[1]);
  const { F, P } = shape;
  const fWins = wins(F, P) >= 37;
  const pAhead = wins(P, F, 10) >= 37;
  const helpsButForHead =
    fWins &&
    total(F) - total(P) >= 100 &&
    sum(F[0]) >= sum(P[0]) &&
    sum(F[1]) >= sum(P[1]);
  const harms = !helpsButForHead && wins(P, F) >= 37 && total(P) > total(F);
  const less = !helpsButForHead && fWins && pAhead;
  const none = !helpsButForHead && !harms && !less && pAhead;
  const room = sum(P[0]) <= 425 && sum(P[1]) <= 425;
  return {
    helps: helpsButForHead && !pAhead,
    'inconclusive/counts-disagree': helpsButForHead && pAhead,
    'does-not-help/harms': harms,
    'does-not-help/helps-by-less': less && room,
    'does-not-help/no-gain': none && room,
    'inconclusive/no-room': (less || none) && !room,
    'inconclusive/no-rule-applies':
      !helpsButForHead && !harms && !less && !none,
  };
}

const input0 = { F: both(50), P: both(50) };

test('every input falls in exactly one outcome', () => {
  let seed = 359;
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const seen = new Set<string>();
  for (let i = 0; i < 1500; i++) {
    const team = (): Obeyed => {
      const base = 30 + random(61);
      const swing = 1 + random(25);
      const runs = () =>
        Array.from({ length: 5 }, () =>
          Math.min(100, Math.max(0, base + random(swing) - (swing >> 1))),
        );
      return [runs(), runs()];
    };
    // The other team: any, F's less a little, or F's less a little with one run far behind F.
    const kind = random(3);
    let F = team();
    const near = (runs: number[]) =>
      runs.map((n) => Math.max(0, n - random(kind === 1 ? 14 : 10)));
    const P: Obeyed = kind === 0 ? team() : [near(F[0]), near(F[1])];
    if (kind === 2)
      F = [
        [...F[0].slice(1), Math.min(100, F[0][0]! + 30 + random(30))],
        [...F[1].slice(1), Math.min(100, F[1][0]! + 30 + random(30))],
      ];
    const holding = Object.entries(conditions({ F, P }))
      .filter(([, holds]) => holds)
      .map(([name]) => name);
    expect(holding).toEqual([first({ F, P })]);
    seen.add(holding[0]!);
  }
  expect([...seen].sort()).toEqual(Object.keys(conditions(input0)).sort());
}, 30_000);

test('a confirmed finding counts the run as 0%, next to the count without it', () => {
  const value = input({ F: both(60) });
  const findings = [1, 2, 3].map((run) => ({
    project: 'alpha',
    arm: 'F' as const,
    run,
  }));
  const { official, withoutFindings } = readValue({ ...value, findings });
  expect(withoutFindings.first.outcome).toBe('helps');
  expect(official.first.outcome).not.toBe('helps');
  expect(official.teams.F.projects.alpha!.final).toBe(24);
  expect(withoutFindings.teams.F.projects.alpha!.final).toBe(60);
  expect(() =>
    readValue({
      ...value,
      findings: [{ project: 'alpha', arm: 'F', run: 6 }],
    }),
  ).toThrow('finding about a run with no record: alpha F 6');
});

test('the secondary numbers', () => {
  const value = input({ F: both(90), H: both(40), rules: [100, 100] });
  const scores = value.scores.map((s) =>
    s.arm === 'F' && s.run === 1 && s.project === 'alpha'
      ? { ...s, build: scoreOf(100, 100), final: scoreOf(100, 100) }
      : s.arm === 'F' && s.run === 2 && s.project === 'alpha'
        ? { ...s, build: scoreOf(100, 95) }
        : s,
  );
  // Each kind of session costs its own, and one run of F was not `done`.
  const records = value.records.map((r) => {
    const sessions = r.sessions.map((s) =>
      s.step === 'prepare' ? { ...s, costUsd: 0.3, durationMs: 3000 } : s,
    );
    return r.arm === 'F'
      ? {
          ...r,
          sessions,
          verifyDone: !(r.run === 5 && r.project === 'beta'),
        }
      : { ...r, sessions };
  });
  const reading = readValue({ ...value, records, scores }).official;
  expect(reading.teams.F).toMatchObject({
    runs: 10,
    completeAfterBuild: 1,
    completeAtEnd: 1,
    finished: 1,
    keptRules: 1000,
    keptCouldBreak: 915,
    keptBroken: 5,
    keptRightAtEnd: 910,
    costPerRunUsd: 0.4,
    msPerRun: 4000,
    cutByTime: false,
    sessions: {
      'work:haiku': { costUsd: 0.1, ms: 1000 },
      'prepare:sonnet': { costUsd: 0.3, ms: 3000 },
    },
  });
  expect(reading.teams.F.projects.alpha).toMatchObject({
    runs: 5,
    finished: 1,
    keptBroken: 5,
    build: 93,
    final: 92,
  });
  expect(reading.againstHaiku).toEqual({ wins: 50, of: 50 });
  expect(reading.verifyDone).toEqual({ runs: 9, wrongRules: 80 });
  expect(reading.missingUses).toBe(10);
});

/** The first run of F with these two scores. */
const firstRun = (
  rules: ValueInput['rules'][string],
  build: Score,
  final: Score,
) => {
  const value = input();
  const scores = value.scores.map((s) =>
    s.project === 'alpha' ? { ...s, build, final } : s,
  );
  const { official } = readValue({
    ...value,
    rules: { ...value.rules, alpha: rules },
    scores,
  });
  // All five runs of the project have these scores, and the sum has them all.
  const [one] = official.teams.F.eachRun;
  expect(official.teams.F.projects.alpha!.newOrAlteredWrong).toBe(
    5 * one!.newOrAlteredWrong,
  );
  return one!;
};

test('T13: a kept rule that breaks is one break, and an altered one is not', () => {
  const rules = { build: ['K', 'A'], final: ['K', 'A2'] };
  const built = { K: true, A: true };
  expect(firstRun(rules, built, { K: false, A2: false })).toEqual({
    project: 'alpha',
    run: 1,
    completeAfterBuild: true,
    completeAtEnd: false,
    finished: false,
    finding: false,
    dead: true,
    keptRules: 1,
    keptCouldBreak: 1,
    keptBroken: 1,
    keptRightAtEnd: 0,
    newOrAlteredWrong: 1,
  });
  expect(firstRun(rules, built, { K: true, A2: false })).toMatchObject({
    dead: false,
    keptBroken: 0,
    keptRightAtEnd: 1,
    newOrAlteredWrong: 1,
  });
  // Wrong from the start: nothing broke, and it is not right at the end either.
  expect(
    firstRun(rules, { K: false, A: true }, { K: false, A2: true }),
  ).toMatchObject({
    keptCouldBreak: 0,
    keptBroken: 0,
    keptRightAtEnd: 0,
    newOrAlteredWrong: 0,
  });
});

test('T12: a system is finished when both stages are complete', () => {
  const { F } = readValue(inputOf(RULE.cases.find((c) => c.id === 'T12')!))
    .official.teams;
  const counts = { completeAfterBuild: 8, completeAtEnd: 10, finished: 8 };
  expect(F).toMatchObject(counts);
  expect(F.projects.alpha).toMatchObject({ runs: 5, finished: 4 });
  // Complete after the build only.
  const last = readValue(input({ F: [[100, 100, 99, 100, 100], five(100)] }));
  expect(last.official.teams.F.finished).toBe(9);
  const half = input({ F: both(100) });
  const scores = half.scores.map((s) =>
    s.arm === 'F' && s.run === 1 ? { ...s, final: scoreOf(100, 99) } : s,
  );
  expect(readValue({ ...half, scores }).official.teams.F).toMatchObject({
    completeAfterBuild: 10,
    completeAtEnd: 8,
    finished: 8,
  });
});

test('a finding, a dead run, a missing run and a lost attempt are told apart', () => {
  const value = without(
    input({ F: [[10, 11, 100, 100, 100], five(100)] }),
    'F',
  );
  const lost = (run: number, arm: Arm) => ({
    project: 'beta',
    arm,
    run,
    costUsd: 1,
  });
  const { official, withoutFindings } = readValue({
    ...value,
    findings: [{ project: 'alpha', arm: 'F', run: 3 }],
    lost: [lost(5, 'F'), lost(5, 'F'), lost(1, 'P')],
  });
  const same = { runs: 9, missing: 1, lostAttempts: 2, finding: 1, dead: 1 };
  expect(official.teams.F).toMatchObject({ ...same, finished: 6 });
  expect(withoutFindings.teams.F).toMatchObject({ ...same, finished: 7 });
  expect(official.teams.F.projects.alpha).toMatchObject({
    runs: 5,
    missing: 0,
    lostAttempts: 0,
    finding: 1,
    dead: 1,
  });
  expect(official.teams.F.projects.beta).toMatchObject({
    runs: 4,
    missing: 1,
    lostAttempts: 2,
  });
  // Each team has its own runs in the list.
  expect(
    [official.teams.F, official.teams.P].map((t) => t.eachRun.length),
  ).toEqual([9, 10]);
  expect(official.teams.P).toMatchObject({ missing: 0, lostAttempts: 1 });
  // The run with the finding counts as nothing right, so it could not break a rule.
  expect(official.teams.F.keptCouldBreak).toBe(621);
  expect(withoutFindings.teams.F.keptCouldBreak).toBe(721);
});

test('with a run missing there is no average', () => {
  const { F, P } = readValue(without(input(), 'F')).official.teams;
  expect(F.projects.beta).toMatchObject({ runs: 4, build: null, final: null });
  expect(F.projects.alpha).toMatchObject({ runs: 5, build: null, final: null });
  expect([F.sonnetShare, F.costPerRunUsd, F.msPerRun]).toEqual([
    null,
    null,
    null,
  ]);
  expect(P).toMatchObject({ sonnetShare: 0.5, msPerRun: 2000 });
  expect(P.projects.alpha.final).toBe(50);
});

test('the words about the kept rules', () => {
  const text = (F: Obeyed) => read({ F }).teams.F.preservation;
  expect(text([five(90), five(90)])).toBe(
    'Over 10 runs, 900 kept rules counted as right after the build, and 0 of them broke; this is a floor, because the break of an unchanged part of an altered rule does not show if nobody wrote that part as a rule. Of all 1000 kept rules, 900 counted as right at the end.',
  );
  // A finding hides breaks, and only the official reading does that.
  const value = input({ F: both(90) });
  const found = readValue({
    ...value,
    findings: [{ project: 'alpha', arm: 'F', run: 3 }],
  });
  const penalty =
    'Runs with a confirmed finding, where every rule counts as wrong at both stages and no break shows: 1.';
  expect(found.official.teams.F.preservation).toContain(
    `810 counted as right at the end. ${penalty}`,
  );
  // Not even when the judge had the run all wrong.
  const wrong = readValue({
    ...input({ F: [[90, 90, 0, 90, 90], five(90)] }),
    findings: [{ project: 'alpha', arm: 'F', run: 3 }],
  });
  for (const { withoutFindings } of [found, wrong])
    expect(withoutFindings.teams.F.preservation).not.toContain('finding');
  expect(wrong.official.teams.F.preservation).toContain(penalty);
  const all = readValue({
    ...input({ F: both(0) }),
    findings: [{ project: 'alpha', arm: 'F', run: 3 }],
  });
  expect(all.official.teams.F.preservation).toBe(
    `Preservation was not tested: no kept rule counted as right after the build. ${penalty}`,
  );
  const only = without(input({ F: both(90) }), 'F');
  expect(readValue(only).official.teams.F.preservation).toStartWith(
    'Over 9 runs, 810 kept rules',
  );
  const one = (x: { arm: Arm; project: string; run: number }) =>
    x.arm !== 'F' || (x.project === 'alpha' && x.run === 1);
  expect(
    readValue({
      ...only,
      records: only.records.filter(one),
      scores: only.scores.filter(one),
    }).official.teams.F.preservation,
  ).toStartWith('Over 1 run, 90 kept rules');
  expect(text(both(0))).toBe(
    'Preservation was not tested: no kept rule counted as right after the build.',
  );
});

test('nothing is counted in silence', () => {
  const value = input();
  const [record] = value.records;
  const [one, ...others] = value.scores;
  const refuse = (broken: Partial<ValueInput>, message: string) =>
    expect(() => readValue({ ...value, ...broken })).toThrow(message);
  const { R0: _, ...short } = one!.final;
  refuse(
    { scores: [{ ...one!, final: short }, ...others] },
    'final score of alpha F 1: missing R0',
  );
  refuse(
    { scores: [{ ...one!, build: { ...one!.build, X: true } }, ...others] },
    'build score of alpha F 1: not in force X',
  );
  refuse({ scores: others }, 'no score for alpha F 1');
  refuse({ records: value.records.slice(1) }, 'score with no record');
  refuse({ scores: [...value.scores, one!] }, 'two scores for alpha F 1');
  refuse({ records: [...value.records, record!] }, 'two records for alpha F 1');
  refuse(
    { records: [{ ...record!, run: 6 }, ...value.records.slice(1)] },
    'run 6 of alpha F is beyond the 5 planned',
  );
  refuse(
    { records: [{ ...record!, sessions: [] }, ...value.records.slice(1)] },
    'alpha F 1 has no build session',
  );
  refuse(
    { records: [{ ...record!, project: 'gamma' }, ...value.records.slice(1)] },
    'unknown project: gamma',
  );
  const lost = { project: 'alpha', arm: 'F', run: 1, costUsd: 1 } as const;
  refuse({ lost: [{ ...lost, run: 6 }] }, 'a run not planned: alpha F 6');
  refuse({ lost: [{ ...lost, project: 'gamma' }] }, 'not planned: gamma F 1');
  refuse({ lost: [{ ...lost, costUsd: -1 }] }, 'costUsd');
  refuse({ rules: { alpha: value.rules.alpha! } }, '2 projects');
  refuse(
    { rules: { ...value.rules, beta: { build: ['a'], final: [] } } },
    'beta has no rule in force',
  );
  refuse(
    { rules: { ...value.rules, beta: { build: ['a', 'a'], final: ['a'] } } },
    'beta lists a rule twice',
  );
});

test('a record the runner could not have written is refused', () => {
  const value = input();
  const [record, ...others] = value.records;
  const refuse = (broken: object, message: string) =>
    expect(() =>
      readValue({
        ...value,
        records: [{ ...record!, ...broken } as RunRecord, ...others],
      }),
    ).toThrow(message);
  for (const stage of ['build', 'change'] as const)
    refuse(
      { sessions: record!.sessions.filter((s) => s.stage !== stage) },
      `alpha F 1 has no ${stage} session`,
    );
  refuse({ run: 0 }, 'run');
  refuse(
    { sessions: record!.sessions.map((s) => ({ ...s, costUsd: -1 })) },
    'costUsd',
  );
  const [one, ...rest] = value.scores;
  const final = { ...one!.final, R0: 'false' } as unknown as Score;
  expect(() =>
    readValue({ ...value, scores: [{ ...one!, final }, ...rest] }),
  ).toThrow('R0');
});

test('exactly 15 points of Sonnet share, in shares that do not end', () => {
  const value = input();
  let p = 0;
  const records = value.records.map((r) =>
    r.arm === 'F'
      ? { ...r, sonnetShare: 2 / 3 }
      : r.arm === 'P'
        ? { ...r, sonnetShare: p++ === 0 ? 2 / 3 : 1 / 2 }
        : r,
  );
  const reading = readValue({ ...value, records }).official;
  expect(reading.first.moreSonnet).toBeNull();
  expect(reading.teams.F.sonnetShare).toBeCloseTo(2 / 3, 12);
  expect(reading.teams.S.sonnetShare).toBeNull();
});

test('an average is rounded half up from the whole count', () => {
  // Exactly 56.625 in 100.
  const rules: [number, number] = [50, 80];
  const F: Obeyed = [
    [28, 28, 28, 28, 28],
    [46, 46, 46, 46, 45],
  ];
  expect(read({ rules, F }).first.text).toContain('F averages 56.63%');
});

test('sealed files match the fingerprints of the pre-registration', () => {
  const signed = { 'a/judge.json': sha256('judge'), 'a/ref.ts': sha256('ref') };
  expect(
    checkFingerprints(signed, { 'a/judge.json': 'judge', 'a/ref.ts': 'ref' }),
  ).toEqual({ ok: true, missing: [], changed: [], unsigned: [] });
  expect(
    checkFingerprints(signed, { 'a/judge.json': 'judge ', 'b.md': 'x' }),
  ).toEqual({
    ok: false,
    missing: ['a/ref.ts'],
    changed: ['a/judge.json'],
    unsigned: ['b.md'],
  });
  expect(checkFingerprints({ a: sha256('x') }, { a: 'x' }).ok).toBe(true);
  expect(checkFingerprints({}, {}).ok).toBe(false);
});
