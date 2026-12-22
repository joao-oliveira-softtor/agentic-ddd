import { match } from 'ts-pattern';
import type { CampaignReport } from './aggregate';
import { inconclusiveRun, pilotArm } from './pilot';

const PREREG = 'evals/campaigns/cycle-23-bundle/PREREGISTRATION.md';
const CYCLE21 =
  'docs/superpowers/validation/2026-10-22-cycle-21/real/aggregate/aggregate.json';

export type Threshold = {
  op: 'min' | 'max' | 'eq';
  value: number;
  source: string;
};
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

// 2 repetições por braço (pré-registro, "2 repetitions"); um índice com menos tem slot ausente.
const PLANNED_RUNS = 2;

type Id = 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T8';
type Reading = { value: number | null; met: boolean | null };
type Configuration = CampaignReport['configurations'][number];

/** A value against its threshold; no value, no answer. */
export const readThreshold = (t: Threshold, value: number | null): Reading => ({
  value,
  met:
    value === null
      ? null
      : match(t.op)
          .with('min', () => value >= t.value)
          .with('max', () => value <= t.value)
          .with('eq', () => value === t.value)
          .exhaustive(),
});
const read = (id: Id, value: number | null) =>
  readThreshold(BUNDLE_READING.thresholds[id], value);

/** The bundle rule: the whole arm has to be priced, and not as a minimum. */
const armCostUnread = (c: Configuration) =>
  pilotArm(c).cost === null || c.cost.lowerBound;
/** Motivos de a leitura ficar inconclusiva (regra 1) para um braço. */
export function armReasons(
  id: string,
  c: Configuration | undefined,
  plannedRuns: number,
  costUnread = armCostUnread,
): string[] {
  if (!c) return [`${id}: sem execução no agregado`];
  return [
    ...(c.plannedRuns < plannedRuns || c.executedRuns < c.plannedRuns
      ? [`${id}: slot ausente ou não executado`]
      : []),
    ...c.runMetrics
      .filter((run) => inconclusiveRun(run, false))
      .map((run) => `${run.id}: run não concluída ou item sem resultado`),
    // D27: regra 1 vale também para falha de infraestrutura de tentativa, mesmo em run `completed`.
    ...(c.infrastructureFailures > 0
      ? [`${id}: falha de infraestrutura em tentativa`]
      : []),
    ...(costUnread(c) ? [`${id}: custo indisponível ou só um piso`] : []),
  ];
}

/** Todo incidente aceito torna a leitura inconclusiva; rodada começada depois dele (D35) é apontada. */
export const incidentReasons = ({ incidents = [] }: CampaignReport) =>
  incidents
    .filter((i) => i.accepted)
    .flatMap((i) => [
      `${i.run}: incidente externo anotado em ${i.recordedAt}`,
      ...i.startedAfter.map(
        (run) =>
          `${run}: rodada iniciada depois do incidente de ${i.recordedAt}`,
      ),
    ]);

/** Registros posteriores ao fim da rodada: não mudam a leitura, mas ficam à vista. */
export const ignoredIncidents = ({ incidents = [] }: CampaignReport) => {
  const ignored = incidents
    .filter((i) => !i.accepted)
    .map(({ run, recordedAt }) => ({ run, recordedAt }));
  return ignored.length > 0 ? { ignoredIncidents: ignored } : {};
};

type Count =
  'finalItems' | 'initialItems' | 'corrections' | 'certifiedRuns' | 'timeouts';
const count = (c: Configuration | undefined, key: Count) => c?.[key] ?? null;

/** Custo por item aceito; só piso ou indisponível não vale (regra 1). */
const cheapCost = (b0: Configuration | undefined) =>
  b0?.cost.available && !b0.cost.lowerBound
    ? (b0.cost.perAcceptedItem.withoutReview?.cheap ?? null)
    : null;

/** Lê os sete limiares. */
const readThresholds = (
  b0: Configuration | undefined,
  p0: Configuration | undefined,
): Record<Id, Reading> => ({
  T1: read('T1', count(b0, 'finalItems')),
  T2: read('T2', cheapCost(b0)),
  T3: read('T3', count(b0, 'initialItems')),
  T4: read('T4', count(b0, 'corrections')),
  T5: read('T5', count(b0, 'certifiedRuns')),
  T6: read('T6', count(b0, 'timeouts')),
  T8: read('T8', count(p0, 'finalItems')),
});

/** Lê o agregado da campanha do bundle pela regra de leitura 0.3.0: só recomenda, nunca muda o padrão. */
export function classifyBundle(campaign: CampaignReport): {
  outcome: 'inconclusive' | 'recommend' | 'no-change';
  reasons: string[];
  thresholds: Record<Id, Reading>;
  ignoredIncidents?: { run: string; recordedAt: string }[];
} {
  const find = (id: string) =>
    campaign.configurations.find((c) => c.configuration === id);
  const b0 = find(BUNDLE_ARMS.b0);
  const p0 = find(BUNDLE_ARMS.p0);
  const reasons = [
    ...armReasons(BUNDLE_ARMS.b0, b0, PLANNED_RUNS),
    ...armReasons(BUNDLE_ARMS.p0, p0, PLANNED_RUNS),
    ...incidentReasons(campaign),
  ];
  const thresholds = readThresholds(b0, p0);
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
  return { outcome, reasons, thresholds, ...ignoredIncidents(campaign) };
}
