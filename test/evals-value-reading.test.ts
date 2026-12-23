import { expect, test } from 'bun:test';
import { sha256 } from '../scripts/evals/isolation';
import {
  checkFingerprints,
  readValue,
  type ValueInput,
} from '../scripts/evals/value-reading';
import { decimal } from '../scripts/evals/value-words';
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
  const records: ValueInput['records'][number][] = [];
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
        const base = { project, run, block: 2 * run - 1 + p, sessions };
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
const first = (shape: Shape) => {
  const { outcome, detail } = read(shape).first;
  return `${outcome}${detail ? `/${detail}` : ''}`;
};

test('helps: exactly 10 points, where floating point says less', () => {
  // 35/50 - 30/50 is 0.09999999999999998 in floating point.
  const rules: [number, number] = [50, 50];
  expect(first({ rules, F: both(35), P: both(30) })).toBe('helps');
  expect(first({ F: both(59), P: both(50) })).toBe('small-gain');
});

test('helps: exactly 10 points over projects of different sizes', () => {
  const rules: [number, number] = [50, 30];
  const P: Obeyed = [five(20), five(15)];
  expect(first({ rules, P, F: [five(25), five(18)] })).toBe('helps');
  expect(first({ rules, P, F: [five(25), [18, 18, 18, 18, 17]] })).not.toBe(
    'helps',
  );
});

test('helps: F may tie P in a project but not fall below it', () => {
  const F = (last: number): Obeyed => [five(90), [60, 60, 60, 60, last]];
  expect(first({ F: F(10) })).toBe('helps');
  expect(first({ F: F(9) })).toBe('inconclusive/projects-disagree');
});

test('inconclusive: a few runs carry the gain', () => {
  const F: Obeyed = [
    [58, 58, 58, 58, 100],
    [58, 58, 58, 58, 100],
  ];
  expect(first({ F })).toBe('inconclusive/few-runs');
});

test('it harms only when P also averages more', () => {
  const F = (last: number): Obeyed => [
    [49, 49, 49, 49, last],
    [49, 49, 49, 49, last],
  ];
  expect(first({ F: F(53) })).toBe('harms');
  expect(first({ F: F(54) })).toBe('no-gain');
});

test('no gain of 10 points: equal teams', () => {
  expect(first({})).toBe('no-gain');
  // F wins the duels, and one bad run takes back all of its gain.
  const level = {
    F: [
      [18, 57, 50, 54, 54],
      [51, 53, 54, 53, 55],
    ],
    P: [
      [49, 51, 49, 52, 49],
      [48, 52, 49, 51, 49],
    ],
  } satisfies Shape;
  expect(read(level).first.numbers).toMatchObject({ gain: 0, swaps: { F: 5 } });
  expect(first(level)).toBe('no-gain');
});

test('P above 85% in one project leaves no room, except for harm', () => {
  expect(first({ F: both(85), P: both(85) })).toBe('no-gain');
  const P: Obeyed = [five(85), [85, 85, 85, 85, 86]];
  expect(first({ F: both(85), P })).toBe('inconclusive/no-room');
  expect(first({ F: both(95), P: both(90) })).toBe('inconclusive/no-room');
  expect(first({ F: both(80), P: both(90) })).toBe('harms');
});

test('a missing run of either side gives no answer', () => {
  const shape = input({ F: both(90), S: both(50), H: both(50) });
  const missing = (arm: Arm) => readValue(without(shape, arm)).official;
  expect(missing('P').first).toMatchObject({
    outcome: 'inconclusive',
    detail: 'missing-run',
    numbers: null,
  });
  expect(missing('P').quality.outcome).toBe('better');
  const { quality, money } = missing('S');
  expect(quality).toMatchObject({
    outcome: 'inconclusive',
    detail: 'missing-run',
    numbers: null,
  });
  expect(money).toMatchObject({
    outcome: 'no-claim',
    detail: 'missing-run',
    costs: null,
  });
  const present = 'some runs are missing. F has 10 of 10 runs and S 9 of 10.';
  expect(quality.text).toBe(
    `Is F better than Sonnet alone? (F against S, with scripted coordination): inconclusive: ${present}`,
  );
  expect(money.text).toBe(
    `Is F cheaper than Sonnet alone? (F against S, with scripted coordination): no claim: ${present}`,
  );
  expect(missing('S').first.outcome).toBe('helps');
  expect(missing('F').first.detail).toBe('missing-run');
  expect(missing('F').money.detail).toBe('missing-run');
  expect(missing('H').againstHaiku).toBeNull();
});

test('the Sonnet share sentence starts above 15 points, not at them', () => {
  const note = (F: number, P: number) =>
    read({ share: { F, P } }).first.moreSonnet;
  expect(note(0.5, 0.35)).toBeNull();
  expect(note(0.501, 0.35)).toBe('F');
  expect(note(0.35, 0.501)).toBe('P');
  expect(read({ share: { F: 0.9, P: 0.1 } }).first.text).toContain(
    'More of the code came from Sonnet in F, by more than 15 points, and part of any difference may come from that.',
  );
  // With a run missing the shares are not compared.
  const { first: none } = readValue(
    without(input({ share: { F: 0.9, P: 0.1 } }), 'P'),
  ).official;
  expect(none.moreSonnet).toBeNull();
});

test('the printed sentences', () => {
  const reading = read({
    F: both(60),
    P: both(50),
    S: both(50),
    cost: { F: 0.1, S: 0.2 },
  });
  expect(reading.first.text).toBe(
    "Does the framework help? (F against P, in this repository's layout, not the npm install): helps. In these two projects together, F averages 60.00% and P 50.00%, +10.00 points (alpha: F averages 60.00% and P 50.00%, +10.00 points; beta: F averages 60.00% and P 50.00%, +10.00 points). F won 50, tied 0 and lost 0 of 50 duels. Ways to swap the two teams inside the blocks that give F as many duels or more, with a tie as half a duel: 1 of 1,024; for P, 1,024; for P with 10 points added to each of its real runs before the swaps, 1,024. If the order of the runs was drawn, and the framework never made a run better, a result this good for F would come up with a chance of at most 1 in 1,024. Dead runs, with 10% of the rules or less at the end: F 0, P 0.",
  );
  expect(reading.quality.text).toBe(
    'Is F better than Sonnet alone? (F against S, with scripted coordination): better, by 10 points or more on average. F cost 50.00% of S. In these two projects together, F averages 60.00% and S 50.00%, +10.00 points (alpha: F averages 60.00% and S 50.00%, +10.00 points; beta: F averages 60.00% and S 50.00%, +10.00 points). F won 50, tied 0 and lost 0 of 50 duels. Ways to swap the two teams inside the blocks that give F as many duels or more, with a tie as half a duel: 1 of 1,024; for S, 1,024; for S with 10 points added to each of its real runs before the swaps, 1,024. Dead runs, with 10% of the rules or less at the end: F 0, S 0.',
  );
  expect(reading.money.text).toBe(
    'Is F cheaper than Sonnet alone? (F against S, with scripted coordination): nothing finished to compare. Finished systems: 0 of 10 with F and 0 of 10 with S (alpha: 0 of 5 and 0 of 5; beta: 0 of 5 and 0 of 5). Cost of a run: US$ 0.20 with F and US$ 0.40 with S (alpha: US$ 0.20 and US$ 0.40; beta: US$ 0.20 and US$ 0.40). Cost of a finished system: none with F and none with S (alpha: none and none; beta: none and none). F cost 50.00% of S. Lost attempts, not in these costs: none with F and none with S. This is the equivalent API price, not what a subscription charges, and arithmetic about these runs: no error rate is promised. F averages 60.00% of the rules and S 50.00%. Dead runs, with 10% of the rules or less at the end: F 0, S 0.',
  );
});

/** Two teams that finish everything, unless something else is said. */
const perfect = (shape: Shape) =>
  read({ F: both(100), S: both(100), ...shape });
const money = (F: number, S: number, cut: Arm[] = []) =>
  perfect({ cost: { F, S }, cut }).money;

test('the text about money says only what is known of the cost', () => {
  expect(money(0.2, 0.3).text).toContain('F cost 66.67% of S.');
  expect(money(0.2, 0.3, ['F']).text).toContain('F cost at least 66.66% of S.');
  expect(money(0.2, 0.3, ['F']).text).toContain(
    'Cost of a run: at least US$ 0.40 with F and US$ 0.60 with S',
  );
  expect(money(0.2, 0.3, ['S']).text).toContain('F cost at most 66.67% of S.');
  expect(money(0.1, 0.3, ['S']).text).toContain('F cost at most 33.34% of S.');
  expect(money(0.2, 0.3, ['F', 'S']).text).toContain(
    'Both costs were measured only in part, so they cannot be compared.',
  );
  const free = money(0.35, 0).text;
  expect(free).toContain('The costs cannot be compared.');
  expect(free).toContain(
    'Cost of a run: US$ 0.70 with F and not measured with S',
  );
  // 80.004% is more than 80%, and it shows.
  const over = money(0.80004, 1);
  expect(over).toMatchObject({ outcome: 'no-claim', reasons: ['cost-above'] });
  expect(over.text).toContain('F cost 80.004% of S.');
  // A run that costs almost nothing does not look free.
  expect(money(0.00001, 1).text).toContain('Cost of a run: US$ 0.00002 with F');
});

test('the costs as data, by project, with the lost attempts apart', () => {
  const value = input({
    F: [[100, 100, 90, 90, 90], five(90)],
    S: both(100),
    cost: { F: 0.25, S: 0.5 },
  });
  const lost = [1, 2].map((run) => ({
    project: 'beta',
    arm: 'F' as const,
    run,
    costUsd: 1.5,
  }));
  const { costs, text } = readValue({ ...value, lost }).official.money;
  expect(costs!.F).toEqual({
    finished: 2,
    inPart: false,
    perRunUsd: 0.5,
    perFinishedUsd: 2.5,
    projects: {
      alpha: {
        finished: 2,
        inPart: false,
        perRunUsd: 0.5,
        perFinishedUsd: 1.25,
      },
      beta: {
        finished: 0,
        inPart: false,
        perRunUsd: 0.5,
        perFinishedUsd: null,
      },
    },
    lostAttempts: 2,
    lostUsd: 3,
  });
  expect(costs!.S).toMatchObject({ finished: 10, perFinishedUsd: 1 });
  expect(text).toContain(
    'Lost attempts, not in these costs: 2 (measured cost: US$ 3.00) with F and none with S.',
  );
  expect(text).toContain(
    'Cost of a finished system: US$ 2.50 with F and US$ 1.00 with S (alpha: US$ 1.25 and US$ 1.00; beta: none and US$ 1.00).',
  );
});

/** The cost of one session of each run, by team and project. */
const priced = (
  usd: Partial<Record<Arm, [number, number]>>,
  shape: Shape = {},
) => {
  const value = input({ F: both(100), S: both(100), ...shape });
  return {
    ...value,
    records: value.records.map((r) => ({
      ...r,
      sessions: r.sessions.map((s) => ({
        ...s,
        costUsd: usd[r.arm]?.[r.project === 'alpha' ? 0 : 1] ?? s.costUsd,
        cutByTime: s.cutByTime && r.project === 'beta',
      })),
    })),
  };
};

test('the costs of two projects that are not alike', () => {
  const value = priced(
    { F: [0.3333, 0.3333], S: [0.5, 0.8] },
    { cut: ['F'], S: [five(100), five(50)] },
  );
  const { text } = readValue(value).official.money;
  expect(text).toContain(
    'Finished systems: 10 of 10 with F and 5 of 10 with S (alpha: 5 of 5 and 5 of 5; beta: 5 of 5 and 0 of 5). Cost of a run: at least US$ 0.66 with F and US$ 1.30 with S (alpha: US$ 0.67 and US$ 1.00; beta: at least US$ 0.66 and US$ 1.60). Cost of a finished system: at least US$ 0.66 with F and US$ 2.60 with S (alpha: US$ 0.67 and US$ 1.00; beta: at least US$ 0.66 and none). F cost at least 51.27% of S.',
  );
});

test('a project that cost nothing was not measured', () => {
  const ofF = readValue(priced({ F: [0.35, 0], S: [0.5, 0.5] })).official.money;
  expect(ofF).toMatchObject({
    outcome: 'no-claim',
    detail: 'cost-in-part',
    costs: {
      F: {
        inPart: true,
        projects: {
          alpha: { inPart: false, perRunUsd: 0.7 },
          beta: { perRunUsd: null, perFinishedUsd: null },
        },
      },
    },
  });
  expect(ofF.text).toContain(
    'Cost of a run: at least US$ 0.35 with F and US$ 1.00 with S (alpha: US$ 0.70 and US$ 1.00; beta: not measured and US$ 1.00).',
  );
  expect(ofF.text).toContain('F cost at least 35.00% of S.');
  // The first project counts as much as the second.
  const inAlpha = readValue(priced({ F: [0, 0.35], S: [0.5, 0.5] })).official;
  expect(inAlpha.money.detail).toBe('cost-in-part');
  expect(inAlpha.teams.F.costPerRunUsd).toBeNull();
  const byStep = Object.values(inAlpha.teams.F.sessions!);
  expect(byStep.map((s) => s.costUsd)).toEqual(byStep.map(() => null));
  expect(byStep.length).toBeGreaterThan(0);
  expect(inAlpha.teams.S.costPerRunUsd).toBe(1);
  // The smallest cost that a record can say is a cost.
  const cents = priced({ F: [0.35, 0] });
  const least = cents.records.map((r) => ({
    ...r,
    sessions: r.sessions.map((s, i) =>
      r.arm === 'F' && r.project === 'beta' && r.run === 1 && i === 0
        ? { ...s, costUsd: 1e-9 }
        : s,
    ),
  }));
  expect(
    readValue({ ...cents, records: least }).official.teams.F.costPerRunUsd,
  ).toBeCloseTo(0.35, 6);
  // S may have cost more than what was seen: no saving is not shown.
  const ofS = readValue(priced({ F: [0.35, 0.35], S: [0.5, 0] })).official
    .money;
  expect(ofS).toMatchObject({ outcome: 'no-claim', reasons: ['cost-above'] });
  expect(ofS.text).toContain('F cost at most 140.00% of S.');
});

test('a share is not rounded to a limit, and nothing is not a cost', () => {
  expect(money(1.00001, 1).text).toContain('F cost 100.001% of S.');
  expect(money(0.00001, 5).text).toContain('F cost 0.0002% of S.');
  expect(money(0, 1).text).toContain('The costs cannot be compared.');
  const value = input();
  const lost = [0, 1.5].map((costUsd) => ({
    project: 'beta',
    arm: 'S' as const,
    run: 2,
    costUsd,
  }));
  const text = (some: typeof lost) =>
    readValue({ ...value, lost: some }).official.money.text;
  expect(text(lost)).toContain('2 (measured cost: US$ 1.50) with S.');
  expect(text(lost.slice(0, 1))).toContain('1 (measured cost: none) with S.');
  const tiny = [{ ...lost[0]!, costUsd: 0.001 }];
  expect(text(tiny)).toContain('1 (measured cost: US$ 0.001) with S.');
});

test('better comes with its cost, and does not make F cheaper', () => {
  const { quality, money } = read({
    F: both(80),
    S: both(70),
    cost: { F: 9, S: 1 },
  });
  expect(quality.outcome).toBe('better');
  expect(quality.text).toContain('on average. F cost 900.00% of S.');
  expect(money.outcome).toBe('no-saving');
});

test('the unit of the cost and the way it is split do not change the answer', () => {
  const shapes: Shape[] = [0.4, 0.4001, 0.5, 0.6].map((F) => ({
    F: both(100),
    S: both(100),
    cost: { F, S: 0.5 },
  }));
  const seen = shapes.map((shape) => {
    const value = input(shape);
    const costs = (change: (usd: number, i: number) => number) =>
      readValue({
        ...value,
        records: value.records.map((r) => ({
          ...r,
          sessions: r.sessions.map((s, i) => ({
            ...s,
            costUsd: change(s.costUsd, i),
          })),
        })),
      }).official.money;
    const answer = ({ outcome, reasons }: ReturnType<typeof costs>) =>
      [outcome, ...reasons].join(' ');
    const real = answer(costs((usd) => usd));
    expect(answer(costs((usd) => usd * 100))).toBe(real);
    expect(answer(costs((usd) => usd / 1000))).toBe(real);
    expect(answer(costs((usd, i) => (i ? 0 : 2 * usd)))).toBe(real);
    return real;
  });
  // And a dearer F never becomes cheaper.
  expect(seen).toEqual([
    'cheaper',
    'no-claim cost-above',
    'no-saving',
    'no-saving',
  ]);
});

test('a finding takes a finished system away from the official answer only', () => {
  const value = input({
    F: both(100),
    S: both(100),
    cost: { F: 0.35, S: 0.5 },
  });
  const { official, withoutFindings } = readValue({
    ...value,
    findings: [{ project: 'beta', arm: 'F', run: 2 }],
  });
  expect(official.quality.numbers!.averages.F).toBe(90);
  expect(official.money).toMatchObject({
    outcome: 'no-claim',
    reasons: ['fewer-finished', 'far-below'],
    costs: { F: { finished: 9 }, S: { finished: 10 } },
  });
  expect(official.money.text).toContain('every rule wrong: F 1, S 0.');
  expect(withoutFindings.money.outcome).toBe('cheaper');
});

test('the text of the first answer says what is behind it', () => {
  const text = (shape: Shape, more: Partial<ValueInput> = {}) =>
    readValue({ ...input(shape), ...more }).official.first.text;
  const harms = text({ F: both(40) });
  expect(harms).toContain(': harms. In these');
  expect(harms).toContain('-10.00 points (alpha');
  expect(harms).toContain(
    'the framework never made a run worse, a result this good for P would come up with a chance of at most 1 in 1,024.',
  );
  // The chance is the one of the winner, and not of one of the other counts.
  const F: Obeyed = [
    [58, 58, 58, 62, 62],
    [60, 72, 50, 54, 56],
  ];
  const P: Obeyed = [
    [76, 76, 66, 56, 66],
    [66, 58, 58, 70, 64],
  ];
  expect(text({ F, P })).toContain(
    'for P would come up with a chance of at most 51 in 1,024.',
  );
  const helps = text({
    F: [
      [60, 74, 60, 68, 60],
      [80, 78, 76, 62, 82],
    ],
    P: [
      [64, 60, 48, 64, 62],
      [68, 60, 52, 68, 52],
    ],
  });
  expect(helps).toContain(
    'for F would come up with a chance of at most 51 in 1,024.',
  );
  expect(text({ F: both(59) })).toContain('chance of at most 1 in 1,024.');
  // No winner, no chance.
  expect(text({})).not.toContain('chance');
  expect(text({})).toContain(', 0.00 points (alpha');
  expect(text({ F: [five(100), [10, 11, 60, 60, 60]] })).toContain(
    'at the end: F 1, P 0.',
  );
  expect(text({ P: both(10) })).toContain('at the end: F 0, P 10.');
  expect(readValue(without(input(), 'P')).official.first.text).toBe(
    "Does the framework help? (F against P, in this repository's layout, not the npm install): inconclusive: some runs are missing. F has 10 of 10 runs and P 9 of 10.",
  );
  const attempts = (f: number, p: number) => ({
    lost: [
      ...Array.from({ length: f }, () => 'F' as const),
      ...Array.from({ length: p }, () => 'P' as const),
      'S' as const,
      'S' as const,
      'S' as const,
    ].map((arm) => ({ project: 'beta', arm, run: 2, costUsd: 1 })),
  });
  expect(text({}, attempts(1, 0))).not.toContain('lost 1 attempts');
  expect(text({}, attempts(0, 2))).toContain(
    'F lost 0 attempts and P 2, so the chance of a wrong answer may be more than 5%.',
  );
  expect(text({}, attempts(2, 0))).toContain('F lost 2 attempts and P 0');
  expect(text({}, attempts(2, 2))).not.toContain('lost 2 attempts');
  const found = readValue({
    ...input(),
    findings: [{ project: 'alpha', arm: 'P', run: 1 }],
  });
  expect(found.official.first.text).toContain(
    'Runs with a confirmed finding, counted here with every rule wrong: F 0, P 1.',
  );
  expect(found.withoutFindings.first.text).toContain(
    'Runs with a confirmed finding, counted here as if there were none: F 0, P 1.',
  );
});

test('a number is not rounded to the other side of a limit', () => {
  expect(decimal(1, 3)).toBe('0.33');
  // 9.996 is less than 10, and 85.004 is more than 85.
  expect(decimal(9996, 1000, [10])).toBe('9.996');
  expect(decimal(9996, 1000)).toBe('10.00');
  expect(decimal(85004, 1000, [0, 85, 100])).toBe('85.004');
  expect(decimal(-9996, 1000, [0, 10, -10])).toBe('-9.996');
  expect(decimal(10, 1, [10])).toBe('10.00');
  expect(decimal(-1, 8)).toBe('-0.13');
  expect(decimal(1, 1e15, [0])).toBe('0.000000000000');
  // Projects of 50 and 47 rules, where F gains 9.9957 points.
  const { first: near } = read({
    rules: [50, 47],
    F: [
      [23, 23, 23, 24, 24],
      [21, 21, 21, 21, 22],
    ],
    P: [five(20), five(15)],
  });
  expect(near.outcome).toBe('inconclusive');
  expect(near.text).toContain('+9.996 points (alpha');
  const far = read({
    rules: [50, 47],
    F: [five(20), five(15)],
    P: [
      [23, 23, 23, 24, 24],
      [21, 21, 21, 21, 22],
    ],
  }).first;
  expect(far.text).toContain('-9.996 points (alpha');
  // 17 of 250 rules more in one project, and 16 of 235 less in the other.
  const level = read({
    rules: [50, 47],
    F: [[24, 24, 23, 23, 23], five(20)],
    P: [five(20), [24, 23, 23, 23, 23]],
  }).first;
  expect(level.text).toContain('-0.004 points (alpha');
  // 4,263 of 5,015 rules is 85.005%.
  const above = read({
    rules: [1003, 100],
    F: [five(852), five(50)],
    P: [[853, 853, 853, 852, 852], five(50)],
  }).first;
  expect(above.detail).toBe('no-room');
  expect(above.text).toContain('P 85.005%');
  // One rule of 25,000 is not 0%, and one less than all is not 100%.
  const ends = read({
    rules: [2500, 2500],
    F: [[1, 0, 0, 0, 0], five(0)],
    P: [[2499, 2500, 2500, 2500, 2500], five(2500)],
  }).first;
  expect(ends.text).toContain('F averages 0.004% and P 99.996%');
  const turned = read({
    rules: [2500, 2500],
    F: [[2499, 2500, 2500, 2500, 2500], five(2500)],
    P: [[1, 0, 0, 0, 0], five(0)],
  }).first;
  expect(turned.text).toContain('F averages 99.996% and P 0.004%');
});

test('the numbers of an uneven comparison, with ties', () => {
  // The counts were worked out by another program.
  const { outcome, numbers, text } = read({
    rules: [11, 9],
    F: [
      [2, 7, 10, 0, 0],
      [8, 3, 1, 5, 2],
    ],
    P: [
      [1, 4, 7, 0, 0],
      [5, 0, 1, 2, 3],
    ],
  }).first;
  expect(outcome).toBe('helps');
  expect(numbers!.projects.map((p) => p.duels)).toEqual([
    { won: 12, tied: 5, lost: 8 },
    { won: 15, tied: 4, lost: 6 },
  ]);
  expect(numbers!.averages.F).toBeCloseTo(38.384, 3);
  expect(numbers!.averages.other).toBeCloseTo(23.131, 3);
  expect(numbers!.gain).toBeCloseTo(15.253, 3);
  expect(numbers!.projects[0]!.gain).toBeCloseTo(12.727, 3);
  expect(numbers!.projects[1]!.gain).toBeCloseTo(17.778, 3);
  expect(text).toContain(
    'F won 27, tied 9 and lost 14 of 50 duels. Ways to swap the two teams inside the blocks that give F as many duels or more, with a tie as half a duel: 48 of 1,024; for P, 984; for P with 10 points added to each of its real runs before the swaps, 659.',
  );
});

test('a gain of exactly 10 points is 10 in the data', () => {
  const { outcome, numbers } = read({
    rules: [30, 10],
    F: [
      [11, 12, 11, 11, 11],
      [5, 3, 4, 6, 5],
    ],
    P: [
      [8, 8, 8, 9, 8],
      [4, 3, 3, 4, 4],
    ],
  }).first;
  expect(outcome).toBe('helps');
  expect(numbers!.gain).toBe(10);
});

test('the first answer does not depend on the names or the order of the records', () => {
  const F: Obeyed = [
    [60, 74, 60, 68, 60],
    [80, 78, 76, 62, 82],
  ];
  const P: Obeyed = [
    [64, 60, 48, 64, 62],
    [68, 60, 52, 68, 52],
  ];
  const value = input({ F, P });
  const swaps = { F: 51, other: 983, otherWithHeadStart: 595 };
  const { numbers, outcome } = readValue(value).official.first;
  expect(outcome).toBe('helps');
  expect(numbers!.swaps).toMatchObject(swaps);
  // Only the records of F, so that its runs do not turn together with the ones of P.
  const ofF = value.records.filter((r) => r.arm === 'F');
  const turnedF = readValue({
    ...value,
    records: [
      ...value.records.filter((r) => r.arm !== 'F'),
      ...[...ofF].reverse(),
    ],
  });
  expect(turnedF.official.first).toEqual(readValue(value).official.first);
  const reversed = readValue({
    ...value,
    records: [...value.records].reverse(),
    scores: [...value.scores].reverse(),
  });
  expect(reversed.official.first).toEqual(readValue(value).official.first);
  const turned = read({ F: [F[1], F[0]], P: [P[1], P[0]] }).first;
  expect(turned.numbers!.swaps).toMatchObject(swaps);
  // The runs of a block go together: in another order of the blocks for one team, it is another count.
  const moved = read({ F: [[...F[0]].reverse(), F[1]], P }).first;
  expect(moved.numbers!.swaps.F).not.toBe(51);
  expect(numbers!.projects[0]).toMatchObject({
    project: 'alpha',
    F: { average: 64.4, worst: 60 },
    other: { average: 59.6, worst: 48 },
  });
  expect(numbers!.projects[0]!.F.spread).toBeCloseTo(6.387, 3);
});

test('a team that wins no duel has 0, not no count', () => {
  const reading = read({ F: both(20) });
  expect(reading.first.numbers!.duels.won).toBe(0);
  expect(reading.quality.numbers!.duels.won).toBe(0);
});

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
  expect(reading.againstHaiku).toMatchObject({
    averages: { F: 91, other: 40 },
    duels: { won: 50, tied: 0, lost: 0 },
    swaps: { F: 1 },
  });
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
    { records: [{ ...record!, block: 3 }, ...value.records.slice(1)] },
    'alpha F 1 says block 3, and its place is block 1',
  );
  refuse(
    { records: [{ ...record!, block: 2 }, ...value.records.slice(1)] },
    'alpha F 1 says block 2, and its place is block 1',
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
    { rules: { alpha: value.rules.alpha!, 10: value.rules.beta! } },
    'a project cannot be called 10',
  );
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
        records: [{ ...record!, ...broken } as typeof record & {}, ...others],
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
