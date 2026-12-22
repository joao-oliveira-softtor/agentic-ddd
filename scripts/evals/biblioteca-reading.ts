import { match } from 'ts-pattern';
import type { CampaignReport } from './aggregate';
import {
  armReasons,
  ignoredIncidents,
  incidentReasons,
  readThreshold,
  type Threshold,
} from './bundle-reading';
import type { ItemAttempt, ItemResult, Usage } from './contracts';
import { tallyItems } from './item-tally';
import { parseImplementationReply } from './judge';
import { TUTORIALS } from './tutorials';

export const BIBLIOTECA_ARMS = {
  haiku: 'haiku-brief',
  sonnet: 'sonnet-medium-brief',
} as const;

const proposed = (
  op: Threshold['op'],
  value: number,
  what: string,
): Threshold => ({ op, value, source: `proposed, not signed: ${what}` });

/** The proposals of the reading. None is signed: the cycle-24 pre-registration has to repeat them. */
export const BIBLIOTECA_READING = {
  plannedRuns: 4,
  thresholds: {
    singleContextGap: proposed(
      'max',
      2,
      'Haiku below Sonnet on the 20 single-context item-runs',
    ),
    deskGap: proposed('max', 1, 'Haiku below Sonnet on the 4 desk item-runs'),
    sonnetSingleContext: proposed('min', 18, 'Sonnet accepted of the 20'),
    sonnetDesk: proposed('min', 3, 'Sonnet accepted of the 4'),
    costRatio: proposed(
      'max',
      0.5,
      'Haiku over Sonnet, cost per accepted item of the 6 threshold items, cheap band',
    ),
  },
} as const;

const DESK = 'usecase:emprestar_no_balcao';
const DELIVERY = 'usecase:emprestar_para_entrega';
const USE_CASES = [DELIVERY, DESK] as const;
const ITEM_IDS = TUTORIALS.biblioteca.items.map((i) => i.id);
const GROUPS = {
  singleContext: ITEM_IDS.filter((id) => !id.startsWith('usecase:')),
  desk: [DESK],
  delivery: [DELIVERY],
};
/** The delivery use case only describes: it is in no threshold, cost included. */
const THRESHOLD_ITEMS = [...GROUPS.singleContext, ...GROUPS.desk];
const BOUNDARY = ['F1', 'F2'] as const;
const LOCAL = ['L1', 'L2'] as const;
const RULES = [...BOUNDARY, ...LOCAL];
type Rule = (typeof RULES)[number];
export type RuleState = 'correct' | 'wrong' | 'blocked' | 'unmeasured';

export interface BibliotecaRun {
  id: string;
  items: readonly ItemResult[];
  accepted: (attempt: ItemAttempt | undefined) => boolean;
}
type Bands = { expensive: number; cheap: number };
/** `null`: unavailable, or only a lower bound. */
type Price = (usage: readonly Usage[]) => Bands | null;

function saysBlocked(finalText: string | null) {
  try {
    return parseImplementationReply(finalText ?? '').status === 'blocked';
  } catch {
    return false;
  }
}

/** The rule's case in a judge run that says something about one rule. */
function ruleCase(attempt: ItemAttempt, rule: Rule) {
  const judge = attempt.verification?.referenceTests;
  // A body that breaks at runtime fails every case: that names no rule.
  if (
    !judge ||
    judge.collectionError ||
    judge.cases.every((c) => c.status === 'failed')
  )
    return undefined;
  return judge.cases.find((c) => c.name.startsWith(`${rule} `))?.status;
}

/** The state of one rule on the first attempt. */
function ruleState(attempt: ItemAttempt | undefined, rule: Rule): RuleState {
  if (
    !attempt ||
    attempt.execution.transport !== 'finished' ||
    attempt.execution.exitCode !== 0
  )
    return 'unmeasured';
  // Before the judge: an untouched body fails every case there.
  if (saysBlocked(attempt.execution.finalText)) return 'blocked';
  return match(ruleCase(attempt, rule))
    .with('passed', () => 'correct' as const)
    .with('failed', () => 'wrong' as const)
    .with('skipped', undefined, () => 'unmeasured' as const)
    .exhaustive();
}

const attemptsOf = (run: BibliotecaRun, item: string) =>
  run.items.find((i) => i.item === item)!.attempts;

const count = (states: readonly RuleState[]) => ({
  correct: states.filter((s) => s === 'correct').length,
  wrong: states.filter((s) => s === 'wrong').length,
  blocked: states.filter((s) => s === 'blocked').length,
  unmeasured: states.filter((s) => s === 'unmeasured').length,
});

function ruleStates(runs: readonly BibliotecaRun[]) {
  return runs.flatMap((run) =>
    USE_CASES.map((useCase) => {
      const first = attemptsOf(run, useCase)[0];
      return {
        run: run.id,
        useCase,
        // A refused audit (a file outside the item) keeps the states and is marked.
        auditClean: first?.audit?.ok !== false,
        ...(Object.fromEntries(
          RULES.map((rule) => [rule, ruleState(first, rule)]),
        ) as Record<Rule, RuleState>),
      };
    }),
  );
}

function comparisons(states: ReturnType<typeof ruleStates>) {
  const of = (useCase: string, rules: readonly Rule[]) =>
    count(
      states
        .filter((s) => s.useCase === useCase)
        .flatMap((s) => rules.map((rule) => s[rule])),
    );
  return {
    boundaryVsLocal: Object.fromEntries(
      USE_CASES.map((useCase) => [
        useCase,
        { boundary: of(useCase, BOUNDARY), local: of(useCase, LOCAL) },
      ]),
    ),
    deskVsDelivery: { desk: of(DESK, RULES), delivery: of(DELIVERY, RULES) },
  };
}

/** Input of each accepted attempt. `inputTokens` already sums uncached input, cache write and cache read. */
const inputTokens = (runs: readonly BibliotecaRun[]) =>
  ITEM_IDS.map((item) => ({
    item,
    accepted: runs.flatMap((run) =>
      attemptsOf(run, item)
        .filter((a) => run.accepted(a))
        .map(({ execution: { usage } }) => ({
          run: run.id,
          tokens:
            usage.inputTokens.status === 'available'
              ? usage.inputTokens.value
              : null,
        })),
    ),
  }));

/** Items of `ids` accepted on the first and on the last attempt, over every run. */
function acceptance(runs: readonly BibliotecaRun[], ids: readonly string[]) {
  const tallies = runs.map((run) =>
    tallyItems(
      run.items.filter((i) => ids.includes(i.item)),
      run.accepted,
    ),
  );
  return {
    first: tallies.reduce((n, t) => n + t.initial, 0),
    final: tallies.reduce((n, t) => n + t.final, 0),
  };
}

/** Cost of every attempt of the 6 threshold items over the ones that ended accepted. */
function thresholdCost(runs: readonly BibliotecaRun[], price: Price) {
  const total = price(
    runs.flatMap((run) =>
      THRESHOLD_ITEMS.flatMap((item) =>
        attemptsOf(run, item).map((a) => a.execution.usage),
      ),
    ),
  );
  const accepted = acceptance(runs, THRESHOLD_ITEMS).final;
  return {
    accepted,
    perAcceptedItem:
      total && accepted > 0
        ? {
            expensive: total.expensive / accepted,
            cheap: total.cheap / accepted,
          }
        : null,
  };
}

/** One configuration of the aggregate, over its executed `biblioteca` runs. */
export function bibliotecaMetrics(
  runs: readonly BibliotecaRun[],
  price: Price,
) {
  const rules = ruleStates(runs);
  return {
    rules,
    comparisons: comparisons(rules),
    inputTokens: inputTokens(runs),
    acceptance: {
      singleContext: acceptance(runs, GROUPS.singleContext),
      desk: acceptance(runs, GROUPS.desk),
      delivery: acceptance(runs, GROUPS.delivery),
    },
    thresholdCost: thresholdCost(runs, price),
  };
}

type Configuration = CampaignReport['configurations'][number];

/** Reasons for one arm to be inconclusive. */
function reasonsOf(id: string, c: Configuration | undefined) {
  const planned = BIBLIOTECA_READING.plannedRuns;
  return [
    ...armReasons(id, c, planned),
    // The minimums are counts over exactly the planned item-runs.
    ...(c && c.plannedRuns > planned
      ? [`${id}: mais repetições que as ${planned} previstas`]
      : []),
  ];
}

const final = (c: Configuration | undefined, group: 'singleContext' | 'desk') =>
  c?.biblioteca?.acceptance[group].final ?? null;
const cheap = (c: Configuration | undefined) =>
  c?.biblioteca?.thresholdCost.perAcceptedItem?.cheap ?? null;
const combine = (
  a: number | null,
  b: number | null,
  f: (a: number, b: number) => number,
) => (a === null || b === null ? null : f(a, b));
const gap = (sonnet: number, haiku: number) => sonnet - haiku;

/** Reads the aggregate of a `biblioteca` campaign: recommends nothing and changes no default. */
export function classifyBiblioteca(campaign: CampaignReport) {
  const find = (id: string) =>
    campaign.configurations.find((c) => c.configuration === id && c.biblioteca);
  const haiku = find(BIBLIOTECA_ARMS.haiku);
  const sonnet = find(BIBLIOTECA_ARMS.sonnet);
  const reasons = [
    ...reasonsOf(BIBLIOTECA_ARMS.haiku, haiku),
    ...reasonsOf(BIBLIOTECA_ARMS.sonnet, sonnet),
    ...incidentReasons(campaign),
  ];
  const limit = BIBLIOTECA_READING.thresholds;
  const thresholds = {
    singleContextGap: readThreshold(
      limit.singleContextGap,
      combine(
        final(sonnet, 'singleContext'),
        final(haiku, 'singleContext'),
        gap,
      ),
    ),
    deskGap: readThreshold(
      limit.deskGap,
      combine(final(sonnet, 'desk'), final(haiku, 'desk'), gap),
    ),
    sonnetSingleContext: readThreshold(
      limit.sonnetSingleContext,
      final(sonnet, 'singleContext'),
    ),
    sonnetDesk: readThreshold(limit.sonnetDesk, final(sonnet, 'desk')),
  };
  const outcome = match({
    inconclusive: reasons.length > 0,
    fit:
      thresholds.sonnetSingleContext.met === true &&
      thresholds.sonnetDesk.met === true,
    local: thresholds.singleContextGap.met === true,
    desk: thresholds.deskGap.met === true,
  })
    .with({ inconclusive: true }, () => 'inconclusive' as const)
    .with({ fit: false }, () => 'unfit-project' as const)
    .with({ local: false }, () => 'does-not-implement' as const)
    .with({ desk: false }, () => 'single-context-only' as const)
    .with(
      { inconclusive: false, fit: true, local: true, desk: true },
      () => 'implements' as const,
    )
    .exhaustive();
  return {
    outcome,
    reasons,
    thresholds,
    // Stated apart: it never changes the outcome.
    cost: readThreshold(
      limit.costRatio,
      combine(cheap(haiku), cheap(sonnet), (h, s) => h / s),
    ),
    ...ignoredIncidents(campaign),
  };
}
