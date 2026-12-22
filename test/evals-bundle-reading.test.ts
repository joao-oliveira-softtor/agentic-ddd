import { expect, test } from 'bun:test';
import { join } from 'node:path';
import type { CampaignReport } from '../scripts/evals/aggregate';
import {
  BUNDLE_ARMS,
  BUNDLE_READING,
  classifyBundle,
} from '../scripts/evals/bundle-reading';

const root = join(import.meta.dir, '..');
const read = (path: string) => Bun.file(join(root, path)).text();

const okRun = (id: string) => ({
  id,
  status: 'completed',
  finalItems: 4,
  items: [{ state: 'accepted' }],
  review: null,
});
const arm = (id: string, patch: Record<string, unknown> = {}) => ({
  configuration: id,
  plannedRuns: 2,
  executedRuns: 2,
  final: { numerator: 8 },
  finalItems: 8,
  initialItems: 7,
  corrections: 1,
  certifiedRuns: 2,
  timeouts: 0,
  infrastructureFailures: 0,
  runMetrics: [okRun(`${id}-r1`), okRun(`${id}-r2`)],
  cost: {
    available: true,
    lowerBound: false,
    total: { expensive: 0.4, cheap: 0.3 },
    perAcceptedItem: { withoutReview: { expensive: 0.04, cheap: 0.0488 } },
  },
  ...patch,
});
const campaign = (
  b0: Record<string, unknown> | null = {},
  p0: Record<string, unknown> | null = {},
) =>
  ({
    configurations: [
      ...(b0 ? [arm(BUNDLE_ARMS.b0, b0)] : []),
      ...(p0 ? [arm(BUNDLE_ARMS.p0, p0)] : []),
    ],
  }) as unknown as CampaignReport;
const withCost = (cheap: number) => ({
  cost: {
    available: true,
    lowerBound: false,
    total: { expensive: 1, cheap: 1 },
    perAcceptedItem: { withoutReview: { expensive: cheap, cheap } },
  },
});

test('a linha de base do A0 nos 4 itens recalculada do aggregate do ciclo 21 bate com BUNDLE_READING', async () => {
  const json = JSON.parse(
    await read(
      'docs/superpowers/validation/2026-10-22-cycle-21/real/aggregate/aggregate.json',
    ),
  );
  const a0 = json.configurations.find(
    (c: { configuration: string }) => c.configuration === 'a0-sonnet-medium',
  );
  const items = a0.runMetrics
    .flatMap(
      (r: { items: { item: string; state: string; attempts: number }[] }) =>
        r.items,
    )
    .filter((i: { item: string }) => !i.item.startsWith('operator:'));
  const b = BUNDLE_READING.baseline;
  expect(
    items.filter((i: { state: string }) => i.state === 'accepted').length,
  ).toBe(b.final.value);
  expect(
    items.filter((i: { attempts: number }) => i.attempts === 1).length,
  ).toBe(b.initial.value);
  expect(
    items.reduce((n: number, i: { attempts: number }) => n + i.attempts - 1, 0),
  ).toBe(b.corrections.value);
  expect(a0.timeouts).toBe(b.timeouts.value);
  expect(a0.certifiedRuns).toBe(b.certified.value);
  const cost = a0.cost.perAcceptedItem.withoutReview.cheap;
  expect(+cost.toFixed(4)).toBe(b.costPerAcceptedItem5Items.value);
  expect(+(cost / 2).toFixed(4)).toBe(BUNDLE_READING.thresholds.T2.value);
});

test('o texto da pré-registro contém cada limiar de BUNDLE_READING na linha do próprio T', async () => {
  const text = await read('evals/campaigns/cycle-23-bundle/PREREGISTRATION.md');
  const sym = { min: '≥', max: '≤', eq: '=' } as const;
  for (const [id, t] of Object.entries(BUNDLE_READING.thresholds)) {
    const row = text.split('\n').find((l) => l.startsWith(`| ${id} |`));
    const unit = id === 'T2' ? 'US$ ' : '';
    expect(row).toContain(`| ${sym[t.op]} ${unit}${t.value}`);
  }
});

test('todos os limiares atendidos recomendam', () => {
  const r = classifyBundle(campaign());
  expect(r.outcome).toBe('recommend');
  expect(r.reasons).toEqual([]);
  expect(Object.values(r.thresholds).every((t) => t.met)).toBe(true);
});

test.each([
  ['T1', { finalItems: 7 }, { finalItems: 6 }],
  ['T2', withCost(0.0488), withCost(0.0489)],
  ['T4', { corrections: 2 }, { corrections: 3 }],
] as const)(
  'fronteira de %s: atendido no limite, não atendido além',
  (id, ok, bad) => {
    expect(classifyBundle(campaign(ok)).thresholds[id].met).toBe(true);
    expect(classifyBundle(campaign(ok)).outcome).toBe('recommend');
    expect(classifyBundle(campaign(bad)).thresholds[id].met).toBe(false);
    expect(classifyBundle(campaign(bad)).outcome).toBe('no-change');
  },
);

test('T5: só 2 de 2 certificados; 1 não atende', () => {
  const r = classifyBundle(campaign({ certifiedRuns: 1 }));
  expect(r.thresholds.T5).toEqual({ value: 1, met: false });
  expect(r.outcome).toBe('no-change');
});

test('T3, T6 e T8 são reportados, mas fora da regra 2', () => {
  const r = classifyBundle(
    campaign({ initialItems: 5, timeouts: 2 }, { finalItems: 0 }),
  );
  expect(r.thresholds.T3.met).toBe(false);
  expect(r.thresholds.T6.met).toBe(false);
  expect(r.thresholds.T8).toEqual({ value: 0, met: false });
  expect(r.outcome).toBe('recommend');
});

test.each([
  [
    'run infra_error',
    { runMetrics: [{ ...okRun('x'), status: 'infra_error' }, okRun('y')] },
  ],
  [
    'run não completed',
    { runMetrics: [{ ...okRun('x'), status: 'budget_exhausted' }, okRun('y')] },
  ],
  [
    'item infra_error',
    {
      runMetrics: [
        { ...okRun('x'), items: [{ state: 'infra_error' }] },
        okRun('y'),
      ],
    },
  ],
  [
    'slot not_run',
    {
      runMetrics: [
        { ...okRun('x'), items: [{ state: 'not_run' }] },
        okRun('y'),
      ],
    },
  ],
  ['slot ausente', { executedRuns: 1 }],
  ['tentativa infra_error numa run completed', { infrastructureFailures: 1 }],
  [
    'custo indisponível',
    { cost: { available: false, lowerBound: false, total: null } },
  ],
])('%s no B0 torna a leitura inconclusiva', (_, patch) => {
  const r = classifyBundle(campaign(patch));
  expect(r.outcome).toBe('inconclusive');
  expect(r.reasons.length).toBeGreaterThan(0);
});

test('sem execução do P0 (ou do B0) é inconclusivo; defeito no P0 também', () => {
  expect(classifyBundle(campaign({}, null)).outcome).toBe('inconclusive');
  const r = classifyBundle(campaign(null, {}));
  expect(r.outcome).toBe('inconclusive');
  expect(r.thresholds.T1).toEqual({ value: null, met: null });
  expect(classifyBundle(campaign({}, { executedRuns: 1 })).outcome).toBe(
    'inconclusive',
  );
});

test('custo só piso (lowerBound) no B0 é inconclusivo, mesmo abaixo do limiar', () => {
  const r = classifyBundle(
    campaign({
      cost: { ...withCost(0.04).cost, lowerBound: true },
    }),
  );
  expect(r.outcome).toBe('inconclusive');
  expect(r.thresholds.T2).toEqual({ value: null, met: null });
});

test('slot ausente do índice (1 de 2 planejados) é inconclusivo', () => {
  const r = classifyBundle(campaign({ plannedRuns: 1, executedRuns: 1 }));
  expect(r.outcome).toBe('inconclusive');
});

test('B0 todo zerado: cada limiar lê o 0, sem virar nulo', () => {
  const r = classifyBundle(
    campaign({
      finalItems: 0,
      initialItems: 0,
      corrections: 0,
      certifiedRuns: 0,
      ...withCost(0),
    }),
  );
  expect(r.thresholds).toMatchObject({
    T1: { value: 0, met: false },
    T2: { value: 0, met: true },
    T3: { value: 0, met: false },
    T4: { value: 0, met: true },
    T5: { value: 0, met: false },
  });
});

test('custo disponível sem withoutReview: T2 sem valor, sem exceção', () => {
  const r = classifyBundle(
    campaign({
      cost: { available: true, lowerBound: false, perAcceptedItem: {} },
    }),
  );
  expect(r.thresholds.T2).toEqual({ value: null, met: null });
});

test.each([
  ['recommend', {}],
  ['no-change', { finalItems: 0 }],
])(
  'um incidente anotado torna %s inconclusivo, sem mudar limiar',
  (outcome, b0) => {
    const plain = classifyBundle(campaign(b0));
    expect(plain.outcome).toBe(outcome as 'recommend');
    const at = '2026-12-21T10:00:00Z';
    const read = classifyBundle({
      ...campaign(b0),
      incidents: [
        { run: 'b0-r1', recordedAt: at, accepted: true, startedAfter: ['p0-r1'] },
      ],
    } as unknown as CampaignReport);
    expect(read).toEqual({
      outcome: 'inconclusive',
      reasons: [
        `b0-r1: incidente externo anotado em ${at}`,
        `p0-r1: rodada iniciada depois do incidente de ${at}`,
      ],
      thresholds: plain.thresholds,
    });
  },
);

test('um registro não aceito só é listado: outcome e thresholds de um no-change não mudam', () => {
  const b0 = { finalItems: 0 };
  const plain = classifyBundle(campaign(b0));
  expect(plain.outcome).toBe('no-change');
  expect(plain).not.toHaveProperty('ignoredIncidents');
  const at = '2026-12-21T10:00:00Z';
  const late = { run: 'b0-r1', recordedAt: at };
  expect(
    classifyBundle({
      ...campaign(b0),
      incidents: [{ ...late, accepted: false, startedAfter: [] }],
    } as unknown as CampaignReport),
  ).toEqual({ ...plain, ignoredIncidents: [late] });
});
