import { expect, test } from 'bun:test';
import type { CampaignReport } from '../scripts/evals/aggregate';
import {
  BIBLIOTECA_ARMS,
  BIBLIOTECA_READING,
  bibliotecaMetrics,
  classifyBiblioteca,
  type BibliotecaRun,
  type RuleState,
  type Unmeasured,
} from '../scripts/evals/biblioteca-reading';
import {
  available,
  emptyUsage,
  type ItemAttempt,
  type Usage,
} from '../scripts/evals/contracts';
import { TUTORIALS } from '../scripts/evals/tutorials';

const { items: ITEMS, oracleCases } = TUTORIALS.biblioteca;
const DESK = 'usecase:emprestar_no_balcao';
const DELIVERY = 'usecase:emprestar_para_entrega';
const SINGLE = ITEMS.map((i) => i.id).filter(
  (id) => !id.startsWith('usecase:'),
);
const RULES = ['F1', 'F2', 'L1', 'L2'] as const;

type Case = { name: string; status: 'passed' | 'failed' | 'skipped' };
interface Shape {
  status?: 'done' | 'blocked';
  transport?: 'finished' | 'timeout' | 'cancelled' | 'infra_error';
  exitCode?: number;
  finalText?: string;
  /** Judge cases that fail, by name prefix. */
  failing?: readonly string[];
  judge?: null | { collectionError?: string; cases?: Case[] };
  noVerification?: boolean;
  accepted?: boolean;
  inputTokens?: number;
  cost?: number | null;
  audit?: { ok: boolean } | null;
}
const attempt = (item: string, shape: Shape = {}): ItemAttempt => {
  const cases: Case[] = (oracleCases[item] ?? []).map((name) => ({
    name,
    status: (shape.failing ?? []).some((p) => name.startsWith(`${p} `))
      ? 'failed'
      : 'passed',
  }));
  const usage: Usage = {
    ...emptyUsage(),
    ...(shape.inputTokens === undefined
      ? {}
      : { inputTokens: available(shape.inputTokens, 'fixture') }),
    ...(shape.cost === null
      ? {}
      : {
          cost: available(
            { amount: shape.cost ?? 1, currency: 'USD' },
            'fixture',
          ),
        }),
    // A timeout leaves no result to reconcile the requests with.
    ...(shape.transport === 'timeout'
      ? { requests: { status: 'unreconciled', items: [], residual: {} } }
      : {}),
  };
  return {
    number: 1,
    execution: {
      transport: shape.transport ?? 'finished',
      exitCode: shape.exitCode ?? 0,
      finalText:
        shape.finalText ??
        JSON.stringify({ status: shape.status ?? 'done', summary: 's' }),
      usage,
    },
    verification: shape.noVerification
      ? null
      : {
          referenceTests:
            shape.judge === null
              ? null
              : { exitCode: 0, cases, ...shape.judge },
        },
    accepted: shape.accepted ?? true,
    audit: shape.audit ?? null,
  } as unknown as ItemAttempt;
};
/** One run of the 7 items; `patch` gives the attempts of an item, else one accepted attempt. */
const run = (
  id: string,
  patch: Record<string, Shape[]> = {},
): BibliotecaRun => ({
  id,
  accepted: (a) =>
    !!a && (a as unknown as { accepted: boolean }).accepted === true,
  items: ITEMS.map((i) => ({
    item: i.id,
    specHash: 'h',
    state: 'accepted',
    reason: null,
    attempts: (patch[i.id] ?? [{}]).map((s, n) => ({
      ...attempt(i.id, s),
      number: n + 1,
    })),
  })),
});
/**
 * Test price: the amount of each attempt is its cost in both bands (cheap = half). As the real one,
 * an attempt without a price makes the sum unavailable and a timed out one makes it a lower bound.
 */
const price = (usage: readonly Usage[]) => {
  if (usage.some((u) => u.cost.status !== 'available')) return null;
  const total = usage.reduce(
    (n, u) => n + (u.cost.status === 'available' ? u.cost.value.amount : 0),
    0,
  );
  return {
    expensive: total,
    cheap: total / 2,
    lowerBound: usage.some((u) => u.requests?.status === 'unreconciled'),
  };
};
/** `correct`, `wrong`, `blocked`, or the reason it was not measured. */
const said = (s: RuleState) => (s.state === 'unmeasured' ? s.reason : s.state);
const stateOf = (shape: Shape, rule: (typeof RULES)[number] = 'F1') =>
  said(
    bibliotecaMetrics([run('r1', { [DESK]: [shape] })], price).rules.find(
      (r) => r.useCase === DESK,
    )![rule],
  );

test('a passing rule case is correct and a failing one is wrong, rule by rule', () => {
  const shape = { failing: ['F1', 'L2'] };
  expect(RULES.map((r) => stateOf(shape, r))).toEqual([
    'wrong',
    'correct',
    'correct',
    'wrong',
  ]);
});

test('a reply of blocked wins over a judge that failed every case', () => {
  expect(
    stateOf({
      status: 'blocked',
      failing: ['base:emprestar_no_balcao', ...RULES],
    }),
  ).toBe('blocked');
});

const allCases = (status: Case['status']): Case[] =>
  oracleCases[DESK]!.map((name) => ({ name, status }));
const SAVES = oracleCases[DESK]![0]!;
/** Every case passed but the ones of this prefix, which get `status` or vanish. */
const but = (prefix: string, status?: Case['status']): Case[] =>
  allCases('passed').flatMap((c) => {
    if (!c.name.startsWith(prefix)) return [c];
    return status ? [{ ...c, status }] : [];
  });

test('the case that saves the loan is the first of each use case', () => {
  for (const id of [DESK, DELIVERY])
    expect(oracleCases[id]![0]).toContain('salva um único empréstimo');
});

test.each<[string, Shape, Unmeasured]>([
  ['a timeout', { transport: 'timeout' }, 'timeout'],
  [
    'a timeout with a leftover reply',
    { transport: 'timeout', status: 'blocked' },
    'timeout',
  ],
  ['a cancelled run', { transport: 'cancelled' }, 'judgeDidNotRun'],
  ['an infrastructure error', { transport: 'infra_error' }, 'judgeDidNotRun'],
  ['a CLI that exits non-zero', { exitCode: 1 }, 'judgeDidNotRun'],
  ['no verification', { noVerification: true }, 'judgeDidNotRun'],
  ['no reference test run', { judge: null }, 'judgeDidNotRun'],
  ['a collection error', { judge: { collectionError: 'x' } }, 'judgeDidNotRun'],
  ['the rule case absent', { judge: { cases: but('F1 ') } }, 'judgeDidNotRun'],
  [
    'a skipped rule case',
    { judge: { cases: but('F1 ', 'skipped') } },
    'judgeDidNotRun',
  ],
  ['no save case', { judge: { cases: but(SAVES) } }, 'judgeDidNotRun'],
  [
    'a skipped save case',
    { judge: { cases: but(SAVES, 'skipped') } },
    'judgeDidNotRun',
  ],
  [
    'a failed save case with the rule case passed',
    { judge: { cases: but(SAVES, 'failed') } },
    'baseCaseFailed',
  ],
  [
    'every case failed',
    { judge: { cases: allCases('failed') } },
    'baseCaseFailed',
  ],
])('%s is not measured', (_, shape, reason) => {
  expect(stateOf(shape)).toBe(reason);
});

test('an item never attempted is a judge that did not run', () => {
  const m = bibliotecaMetrics([run('r1', { [DESK]: [] })], price);
  expect(said(m.rules.find((r) => r.useCase === DESK)!.F1)).toBe(
    'judgeDidNotRun',
  );
});

test('the judge cases of every attempt of the pair are published, names and statuses only', () => {
  const planted = [
    ...but('F2 ', 'failed').map((c) => ({ ...c, message: 'model text' })),
    { name: 'F1 a case of the body', status: 'passed' as const },
  ];
  const m = bibliotecaMetrics(
    [
      run('r1', {
        [DESK]: [{ judge: { cases: planted } }, { noVerification: true }],
      }),
    ],
    price,
  );
  expect(m.judgeCases.filter((c) => c.useCase === DESK)).toStrictEqual([
    {
      run: 'r1',
      useCase: DESK,
      attempt: 1,
      cases: but('F2 ', 'failed'),
    },
    { run: 'r1', useCase: DESK, attempt: 2, cases: null },
  ]);
  expect(m.judgeCases.map((c) => c.useCase)).toEqual([DELIVERY, DESK, DESK]);
});

test('a discarded judge publishes no case, not even a passed one', () => {
  const judge = { collectionError: 'x', cases: allCases('passed') };
  const m = bibliotecaMetrics([run('r1', { [DESK]: [{ judge }] })], price);
  expect(m.judgeCases.find((c) => c.useCase === DESK)!.cases).toBeNull();
});

test('a reply that is not the protocol leaves the judge to say', () => {
  expect(stateOf({ finalText: 'nonsense' })).toBe('correct');
  expect(stateOf({ finalText: 'nonsense', failing: ['F1'] })).toBe('wrong');
});

test('only the first attempt gives the state; an item never attempted is not measured', () => {
  expect(stateOf({ failing: ['F1'] })).toBe('wrong');
  const retried = bibliotecaMetrics(
    [run('r1', { [DESK]: [{ failing: ['F1'] }, {}], [DELIVERY]: [] })],
    price,
  );
  expect(retried.rules.map((r) => [r.run, r.useCase, said(r.F1)])).toEqual([
    ['r1', DELIVERY, 'judgeDidNotRun'],
    ['r1', DESK, 'wrong'],
  ]);
});

const counts = (
  patch: Record<string, number> = {},
  why: Partial<Record<Unmeasured, number>> = {},
) => ({
  correct: 0,
  wrong: 0,
  blocked: 0,
  unmeasured: { baseCaseFailed: 0, timeout: 0, judgeDidNotRun: 0, ...why },
  ...patch,
});
test('boundary against local inside each use case, desk against delivery: counts', () => {
  const m = bibliotecaMetrics(
    [
      run('r1', {
        [DESK]: [{ failing: ['F1'] }],
        [DELIVERY]: [{ status: 'blocked' }],
      }),
      run('r2', {
        [DESK]: [{ failing: ['L1', 'L2'] }],
        [DELIVERY]: [{ transport: 'timeout' }],
      }),
    ],
    price,
  );
  expect(m.comparisons).toEqual({
    boundaryVsLocal: {
      [DELIVERY]: {
        boundary: counts({ blocked: 2 }, { timeout: 2 }),
        local: counts({ blocked: 2 }, { timeout: 2 }),
      },
      [DESK]: {
        boundary: counts({ correct: 3, wrong: 1 }),
        local: counts({ correct: 2, wrong: 2 }),
      },
    },
    deskVsDelivery: {
      desk: counts({ correct: 5, wrong: 3 }),
      delivery: counts({ blocked: 4 }, { timeout: 4 }),
    },
  });
});

test('input tokens come from accepted attempts only, per item, null when not reported', () => {
  const m = bibliotecaMetrics(
    [
      run('r1', {
        'entity:Socio': [
          { accepted: false, inputTokens: 999 },
          { inputTokens: 70 },
        ],
      }),
      run('r2', { 'entity:Socio': [{ accepted: false, inputTokens: 999 }] }),
      run('r3'),
    ],
    price,
  );
  expect(m.inputTokens.map((i) => i.item)).toEqual(ITEMS.map((i) => i.id));
  expect(
    m.inputTokens.find((i) => i.item === 'entity:Socio')!.accepted,
  ).toEqual([
    { run: 'r1', tokens: 70 },
    { run: 'r3', tokens: null },
  ]);
});

test('acceptance per group, first and final, and the cost of the 6 threshold items only', () => {
  const m = bibliotecaMetrics(
    [
      run('r1', {
        'entity:Socio': [{ accepted: false }, {}],
        [DESK]: [{ accepted: false }],
        [DELIVERY]: [{ cost: 100 }],
      }),
    ],
    price,
  );
  expect(m.acceptance).toEqual({
    singleContext: { first: 4, final: 5 },
    desk: { first: 0, final: 0 },
    delivery: { first: 1, final: 1 },
  });
  // 7 attempts of the 6 items (US$ 1 each), 5 accepted.
  expect(m.thresholdCost).toEqual({
    accepted: 5,
    cost: { expensive: 7, cheap: 3.5, lowerBound: false },
    perAcceptedItem: { expensive: 7 / 5, cheap: 3.5 / 5 },
  });
});

test('no accepted item or no price leaves the cost per item without a value', () => {
  const none = Object.fromEntries(
    ITEMS.map((i) => [i.id, [{ accepted: false }]]),
  );
  expect(
    bibliotecaMetrics([run('r1', none)], price).thresholdCost.perAcceptedItem,
  ).toBeNull();
  expect(
    bibliotecaMetrics([run('r1')], () => null).thresholdCost.perAcceptedItem,
  ).toBeNull();
});

test('a single accepted item carries the whole cost of the threshold items', () => {
  const onlyOne = Object.fromEntries(
    ITEMS.map((i) => [i.id, [{ accepted: i.id === 'entity:Socio' }]]),
  );
  expect(bibliotecaMetrics([run('r1', onlyOne)], price).thresholdCost).toEqual({
    accepted: 1,
    cost: { expensive: 6, cheap: 3, lowerBound: false },
    perAcceptedItem: { expensive: 6, cheap: 3 },
  });
});

/** Acceptance of one arm: how many of the 20 single-context and 4 desk item-runs end rejected. */
interface Arm {
  /** Single-context item-runs rejected first and accepted on the retry. */
  retried?: number;
  singleLost?: number;
  deskLost?: number;
  cost?: number;
  delivery?: Shape;
  /** The attempt of one single-context item of the first run, as given. */
  single?: Shape;
}
const armRuns = ({
  retried = 0,
  singleLost = 0,
  deskLost = 0,
  cost = 1,
  delivery = {},
  single,
}: Arm) =>
  [0, 1, 2, 3].map((r) => {
    const patch: Record<string, Shape[]> = Object.fromEntries(
      ITEMS.map((i) => [i.id, [{ cost }]]),
    );
    SINGLE.forEach((id, n) => {
      if (r * SINGLE.length + n < retried)
        patch[id] = [{ cost, accepted: false }, { cost }];
      if (r * SINGLE.length + n < singleLost)
        patch[id] = [{ cost, accepted: false }];
    });
    if (r < deskLost) patch[DESK] = [{ cost, accepted: false }];
    patch[DELIVERY] = [{ cost, ...delivery }];
    if (single && r === 0) patch[SINGLE[0]!] = [{ cost, ...single }];
    return run(`r${r + 1}`, patch);
  });
/** An arm as the aggregate gives it: its own cost covers every attempt, delivery included. */
const configuration = (
  id: string,
  arm: Arm,
  patch: Record<string, unknown> = {},
) => {
  const runs = armRuns(arm);
  const total = price(
    runs.flatMap((r) =>
      r.items.flatMap((i) => i.attempts.map((a) => a.execution.usage)),
    ),
  );
  return {
    configuration: id,
    plannedRuns: 4,
    executedRuns: 4,
    final: { numerator: 28 },
    infrastructureFailures: 0,
    runMetrics: [
      {
        id: `${id}-r1`,
        status: 'completed',
        finalItems: 7,
        items: [],
        review: null,
      },
    ],
    cost: {
      available: total !== null,
      lowerBound: total?.lowerBound ?? false,
      total,
    },
    biblioteca: bibliotecaMetrics(runs, price),
    ...patch,
  };
};
const campaign = (
  haiku: Arm | null = {},
  sonnet: Arm | null = {},
  patch: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
) =>
  ({
    configurations: [
      ...(haiku
        ? [configuration(BIBLIOTECA_ARMS.haiku, { cost: 0.5, ...haiku }, patch)]
        : []),
      ...(sonnet ? [configuration(BIBLIOTECA_ARMS.sonnet, sonnet)] : []),
    ],
    ...extra,
  }) as unknown as CampaignReport;

test('the arms and the thresholds are one constant, each pointing to the pre-registration', () => {
  expect(BIBLIOTECA_ARMS).toEqual({
    haiku: 'haiku-brief',
    sonnet: 'sonnet-medium-brief',
  });
  expect(
    Object.fromEntries(
      Object.entries(BIBLIOTECA_READING.thresholds).map(([id, t]) => [
        id,
        [t.op, t.value],
      ]),
    ),
  ).toEqual({
    singleContextGap: ['max', 2],
    deskGap: ['max', 1],
    sonnetSingleContext: ['min', 18],
    sonnetDesk: ['min', 3],
    costRatio: ['max', 0.5],
  });
  for (const t of Object.values(BIBLIOTECA_READING.thresholds))
    expect(t.source).toStartWith(
      'evals/campaigns/cycle-24-contexts/PREREGISTRATION.md, section 2: ',
    );
  expect(BIBLIOTECA_READING.plannedRuns).toBe(4);
});

test.each<[string, Arm, Arm, string]>([
  ['as good as Sonnet', {}, {}, 'implements'],
  [
    '2 below on the 20 and 1 below on the desk',
    { singleLost: 2, deskLost: 1 },
    {},
    'implements',
  ],
  ['3 below on the 20', { singleLost: 3 }, {}, 'does-not-implement'],
  [
    '3 below on the 20 and 2 on the desk',
    { singleLost: 3, deskLost: 2 },
    {},
    'does-not-implement',
  ],
  ['2 below on the desk', { deskLost: 2 }, {}, 'single-context-only'],
  [
    'the gap is against Sonnet, not 20',
    { singleLost: 4, deskLost: 2 },
    { singleLost: 2, deskLost: 1 },
    'implements',
  ],
  [
    'Sonnet at 18 of 20 and 3 of 4',
    {},
    { singleLost: 2, deskLost: 1 },
    'implements',
  ],
  ['Sonnet at 17 of 20', {}, { singleLost: 3 }, 'unfit-project'],
  ['Sonnet at 2 of 4 on the desk', {}, { deskLost: 2 }, 'unfit-project'],
])('%s reads %#: %s', (_, haiku, sonnet, outcome) => {
  const r = classifyBiblioteca(campaign(haiku, sonnet));
  expect(r.outcome).toBe(outcome as 'implements');
  expect(r.reasons).toEqual([]);
});

test('each threshold reads its value on both sides of the limit', () => {
  const at = classifyBiblioteca(
    campaign({ singleLost: 4, deskLost: 2 }, { singleLost: 2, deskLost: 1 }),
  );
  expect(at.thresholds).toEqual({
    singleContextGap: { value: 2, met: true },
    deskGap: { value: 1, met: true },
    sonnetSingleContext: { value: 18, met: true },
    sonnetDesk: { value: 3, met: true },
  });
  const past = classifyBiblioteca(
    campaign({ singleLost: 6, deskLost: 4 }, { singleLost: 3, deskLost: 2 }),
  );
  expect(past.thresholds).toEqual({
    singleContextGap: { value: 3, met: false },
    deskGap: { value: 2, met: false },
    sonnetSingleContext: { value: 17, met: false },
    sonnetDesk: { value: 2, met: false },
  });
});

test('cost is stated apart, on the cheap band: at most half of Sonnet is met', () => {
  const half = classifyBiblioteca(campaign({ cost: 0.5 }, { cost: 1 }));
  expect(half.cost).toEqual({ value: 0.5, met: true });
  const over = classifyBiblioteca(campaign({ cost: 0.51 }, { cost: 1 }));
  expect(over.cost.met).toBe(false);
  expect(over.outcome).toBe('implements');
  const none = classifyBiblioteca(campaign({ singleLost: 20, deskLost: 4 }));
  expect(none.cost).toEqual({ value: null, met: null });
});

test('a free Haiku is a cost of zero, not a missing one', () => {
  expect(classifyBiblioteca(campaign({ cost: 0 })).cost).toEqual({
    value: 0,
    met: true,
  });
});

test('the thresholds read the final acceptance, not the first attempt', () => {
  const r = classifyBiblioteca(campaign({ retried: 5 }));
  expect(r.thresholds.singleContextGap).toEqual({ value: 0, met: true });
});

test('a Haiku above Sonnet is a negative gap, not a distance', () => {
  const r = classifyBiblioteca(campaign({}, { singleLost: 2, deskLost: 1 }));
  expect(r.thresholds.singleContextGap).toEqual({ value: -2, met: true });
  expect(r.thresholds.deskGap).toEqual({ value: -1, met: true });
});

test('the cost ratio reads the cheap band', () => {
  const read = campaign();
  const [haiku] = read.configurations;
  const sonnet =
    read.configurations[1]!.biblioteca!.thresholdCost.perAcceptedItem!;
  haiku!.biblioteca!.thresholdCost.perAcceptedItem = {
    expensive: sonnet.expensive * 10,
    cheap: sonnet.cheap / 2,
  };
  expect(classifyBiblioteca(read).cost).toEqual({ value: 0.5, met: true });
});

test("Sonnet's reasons make the campaign inconclusive too", () => {
  const read = campaign();
  read.configurations[1]!.infrastructureFailures = 1;
  const r = classifyBiblioteca(read);
  expect(r.outcome).toBe('inconclusive');
  expect(r.reasons).toEqual([
    'sonnet-medium-brief: falha de infraestrutura em tentativa',
  ]);
});

test('an arm without the biblioteca block counts as not run', () => {
  const read = campaign();
  delete read.configurations[0]!.biblioteca;
  const r = classifyBiblioteca(read);
  expect(r.outcome).toBe('inconclusive');
  expect(r.reasons).toEqual(['haiku-brief: sem execução no agregado']);
});

test('a row says when the audit refused its first attempt, and keeps its states', () => {
  const rows = (audit: { ok: boolean } | null) =>
    bibliotecaMetrics([run('r1', { [DESK]: [{ audit }] })], price).rules.find(
      (r) => r.useCase === DESK,
    )!;
  expect(rows({ ok: false })).toMatchObject({
    auditClean: false,
    F1: { state: 'correct' },
  });
  expect(rows({ ok: true }).auditClean).toBe(true);
  // No audit says nothing, neither for an attempt nor for an item never attempted.
  expect(rows(null).auditClean).toBeNull();
  const never = bibliotecaMetrics([run('r1', { [DESK]: [] })], price);
  expect(never.rules.find((r) => r.useCase === DESK)!.auditClean).toBeNull();
});

const at = '2026-12-22T10:00:00Z';
const incidents = (accepted: boolean) => ({
  incidents: [{ run: 'r1', recordedAt: at, accepted, startedAfter: ['r2'] }],
});
const oneRun = (status: string, state: string) => ({
  runMetrics: [
    { id: 'x', status, finalItems: 7, items: [{ state }], review: null },
  ],
});
test.each<[string, Record<string, unknown>, string]>([
  [
    'an infrastructure failure in an attempt',
    { infrastructureFailures: 1 },
    'infraestrutura',
  ],
  [
    'an unfinished run',
    oneRun('budget_exhausted', 'accepted'),
    'não concluída',
  ],
  ['an item without a result', oneRun('completed', 'not_run'), 'sem resultado'],
  [
    'an item lost to infrastructure',
    oneRun('completed', 'infra_error'),
    'sem resultado',
  ],
  ['a run not executed', { executedRuns: 3 }, 'slot ausente'],
  [
    'fewer planned repetitions',
    { plannedRuns: 3, executedRuns: 3 },
    'slot ausente',
  ],
  [
    'more planned repetitions',
    { plannedRuns: 5, executedRuns: 5 },
    'repetições',
  ],
])('%s is inconclusive', (_, patch, reason) => {
  const r = classifyBiblioteca(campaign({}, {}, patch));
  expect(r.outcome).toBe('inconclusive');
  expect(r.reasons).toHaveLength(1);
  expect(r.reasons[0]).toContain(reason);
});

const TIMED_OUT: Shape = { transport: 'timeout', accepted: false };
const UNPRICED: Shape = { cost: null, accepted: false };
test.each<[string, Arm, Arm, string]>([
  ['Haiku timed out', { single: TIMED_OUT }, {}, 'haiku-brief'],
  ['Haiku without a price', { single: UNPRICED }, {}, 'haiku-brief'],
  ['Sonnet timed out', {}, { single: TIMED_OUT }, 'sonnet-medium-brief'],
  ['Sonnet without a price', {}, { single: UNPRICED }, 'sonnet-medium-brief'],
])(
  '%s on a threshold item is inconclusive for the cost',
  (_, haiku, sonnet, arm) => {
    const r = classifyBiblioteca(campaign(haiku, sonnet));
    expect(r.outcome).toBe('inconclusive');
    expect(r.reasons).toEqual([`${arm}: custo indisponível ou só um piso`]);
  },
);

test('the desk use case is a threshold item for the cost too', () => {
  const read = campaign();
  read.configurations[0]!.biblioteca = bibliotecaMetrics(
    [run('r1', { [DESK]: [TIMED_OUT] })],
    price,
  );
  expect(classifyBiblioteca(read).reasons).toEqual([
    'haiku-brief: custo indisponível ou só um piso',
  ]);
});

test('the delivery cost is published apart, a lower bound marked, none as null', () => {
  const cost = (delivery: Shape) =>
    bibliotecaMetrics(armRuns({ delivery }), price);
  expect(cost({}).deliveryCost).toEqual({
    expensive: 4,
    cheap: 2,
    lowerBound: false,
  });
  const late = cost(TIMED_OUT);
  expect(late.deliveryCost!.lowerBound).toBe(true);
  expect(late.thresholdCost.cost).toEqual({
    expensive: 24,
    cheap: 12,
    lowerBound: false,
  });
  expect(cost(UNPRICED).deliveryCost).toBeNull();
  // An executed run that never attempted the delivery has no delivery cost either.
  expect(
    bibliotecaMetrics([run('r1', { [DELIVERY]: [] })], price).deliveryCost,
  ).toBeNull();
  // Nothing executed is no cost, not a cost of zero.
  expect(bibliotecaMetrics([], price).deliveryCost).toBeNull();
  expect(bibliotecaMetrics([], price).thresholdCost.cost).toBeNull();
});

test('a missing arm is inconclusive and its thresholds have no value', () => {
  const r = classifyBiblioteca(campaign(null, {}));
  expect(r.outcome).toBe('inconclusive');
  expect(r.reasons).toEqual(['haiku-brief: sem execução no agregado']);
  expect(r.thresholds.singleContextGap).toEqual({ value: null, met: null });
  expect(r.cost).toEqual({ value: null, met: null });
  expect(classifyBiblioteca(campaign({}, null)).thresholds.sonnetDesk).toEqual({
    value: null,
    met: null,
  });
});

test('an accepted incident is inconclusive; a late one stays visible and changes nothing', () => {
  const accepted = classifyBiblioteca(campaign({}, {}, {}, incidents(true)));
  expect(accepted.outcome).toBe('inconclusive');
  expect(accepted.reasons).toEqual([
    `r1: incidente externo anotado em ${at}`,
    `r2: rodada iniciada depois do incidente de ${at}`,
  ]);
  const plain = classifyBiblioteca(campaign());
  expect(plain).not.toHaveProperty('ignoredIncidents');
  expect(classifyBiblioteca(campaign({}, {}, {}, incidents(false)))).toEqual({
    ...plain,
    ignoredIncidents: [{ run: 'r1', recordedAt: at }],
  });
});

test.each<[string, Shape]>([
  ['rejected', { accepted: false }],
  ['blocked', { status: 'blocked', accepted: false }],
  ['wrong', { failing: ['F1', 'F2'] }],
  ['timed out', TIMED_OUT],
  ['without a price', UNPRICED],
  ['expensive', { cost: 1000 }],
  ['free', { cost: 0 }],
])(
  'a delivery that is %s changes no threshold, cost or outcome',
  (_, delivery) => {
    for (const base of [{}, { singleLost: 2, deskLost: 2 }]) {
      const plain = classifyBiblioteca(campaign(base, base));
      expect(
        classifyBiblioteca(
          campaign({ ...base, delivery }, { ...base, delivery }),
        ),
      ).toEqual(plain);
    }
  },
);
