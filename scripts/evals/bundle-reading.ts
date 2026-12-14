import { match } from 'ts-pattern';
import type { CampaignReport } from './aggregate';
import { inconclusiveRun, pilotArm } from './pilot';

const PREREG = 'evals/campaigns/cycle-23-bundle/PREREGISTRATION.md';
const CYCLE21 =
  'docs/superpowers/validation/2026-10-22-cycle-21/real/aggregate/aggregate.json';

type Threshold = { op: 'min' | 'max' | 'eq'; value: number; source: string };
const threshold = (
  id: string,
  op: Threshold['op'],
  value: number,
): Threshold => ({ op, value, source: `${PREREG}, Thresholds, ${id}` });

/** Limiares da pré-registro 0.3.0 e a linha de base do A0 nos 4 itens, cada valor com a fonte. */
export const BUNDLE_READING = {
  thresholds: {
    T1: threshold('T1', 'min', 7),
    T2: threshold('T2', 'max', 0.0488),
    T3: threshold('T3', 'min', 6),
    T4: threshold('T4', 'max', 2),
    T5: threshold('T5', 'eq', 2),
    T6: threshold('T6', 'max', 1),
    T8: threshold('T8', 'min', 6),
  },
  // A0 nos 4 itens (sem o operador), recalculado do aggregate do ciclo 21.
  baseline: {
    final: {
      value: 8,
      source: `${CYCLE21}, runMetrics[].items sem o operador`,
    },
    initial: { value: 7, source: `${CYCLE21}, items com attempts == 1` },
    corrections: { value: 1, source: `${CYCLE21}, soma de attempts - 1` },
    timeouts: { value: 0, source: `${CYCLE21}, configurations[a0].timeouts` },
    certified: {
      value: 2,
      source: `${CYCLE21}, configurations[a0].certifiedRuns`,
    },
    // Custo dos 5 itens (com o operador); o do A0 nos 4 itens é indisponível e o dono manteve este como gate.
    costPerAcceptedItem5Items: {
      value: 0.0976,
      source: `${PREREG}, Metrics 2 (${CYCLE21}, perAcceptedItem.withoutReview.cheap)`,
    },
  },
} as const;

export const BUNDLE_ARMS = {
  b0: 'b0-haiku-bundle',
  p0: 'p0-haiku-python-neutral',
} as const;

type Id = 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T8';
type Reading = { value: number | null; met: boolean | null };
type Configuration = CampaignReport['configurations'][number];

const read = (id: Id, value: number | null): Reading => {
  const t = BUNDLE_READING.thresholds[id];
  return {
    value,
    met:
      value === null
        ? null
        : match(t.op)
            .with('min', () => value >= t.value)
            .with('max', () => value <= t.value)
            .with('eq', () => value === t.value)
            .exhaustive(),
  };
};

/** Motivos de a leitura ficar inconclusiva (regra 1) para um braço. */
function armReasons(id: string, c: Configuration | undefined): string[] {
  if (!c) return [`${id}: sem execução no agregado`];
  return [
    ...(c.executedRuns < c.plannedRuns ? [`${id}: slot não executado`] : []),
    ...c.runMetrics
      .filter((run) => inconclusiveRun(run, false))
      .map((run) => `${run.id}: run não concluída ou item sem resultado`),
    ...(pilotArm(c).cost === null ? [`${id}: custo indisponível`] : []),
  ];
}

/** Lê o agregado da campanha do bundle pela regra de leitura 0.3.0: só recomenda, nunca muda o padrão. */
export function classifyBundle(campaign: CampaignReport): {
  outcome: 'inconclusive' | 'recommend' | 'no-change';
  reasons: string[];
  thresholds: Record<Id, Reading>;
} {
  const find = (id: string) =>
    campaign.configurations.find((c) => c.configuration === id);
  const b0 = find(BUNDLE_ARMS.b0);
  const p0 = find(BUNDLE_ARMS.p0);
  const reasons = [
    ...armReasons(BUNDLE_ARMS.b0, b0),
    ...armReasons(BUNDLE_ARMS.p0, p0),
  ];
  const cost = b0?.cost.available
    ? (b0.cost.perAcceptedItem.withoutReview?.cheap ?? null)
    : null;
  const thresholds = {
    T1: read('T1', b0?.finalItems ?? null),
    T2: read('T2', cost),
    T3: read('T3', b0?.initialItems ?? null),
    T4: read('T4', b0?.corrections ?? null),
    T5: read('T5', b0?.certifiedRuns ?? null),
    T6: read('T6', b0?.timeouts ?? null),
    T8: read('T8', p0?.finalItems ?? null),
  };
  const outcome = match({
    inconclusive: reasons.length > 0,
    recommend: [
      thresholds.T1,
      thresholds.T2,
      thresholds.T4,
      thresholds.T5,
    ].every((t) => t.met === true),
  })
    .with({ inconclusive: true }, () => 'inconclusive' as const)
    .with({ recommend: true }, () => 'recommend' as const)
    .otherwise(() => 'no-change' as const);
  return { outcome, reasons, thresholds };
}
