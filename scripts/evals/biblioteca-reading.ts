import { match, P } from 'ts-pattern';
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

const PREREG =
  'evals/campaigns/cycle-24-contexts/PREREGISTRATION.md, section 2';

const registered = (
  op: Threshold['op'],
  value: number,
  what: string,
): Threshold => ({ op, value, source: `${PREREG}: ${what}` });

/** The thresholds of the reading; whether they are signed is stated only in the pre-registration. */
export const BIBLIOTECA_READING = {
  plannedRuns: 4,
  thresholds: {
    singleContextGap: registered(
      'max',
      2,
      'Haiku below Sonnet on the 20 single-context item-runs',
    ),
    deskGap: registered('max', 0, 'Haiku below Sonnet on the 4 desk item-runs'),
    sonnetSingleContext: registered('min', 18, 'Sonnet accepted of the 20'),
    sonnetDesk: registered('min', 3, 'Sonnet accepted of the 4'),
    costRatio: registered(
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
type UseCase = (typeof USE_CASES)[number];
/** Why a rule says nothing about the body. */
export type Unmeasured = 'baseCaseFailed' | 'timeout' | 'judgeDidNotRun';
export type RuleState =
  | { state: 'correct' | 'wrong' | 'blocked' }
  | { state: 'unmeasured'; reason: Unmeasured };
const unmeasured = (reason: Unmeasured): RuleState => ({
  state: 'unmeasured',
  reason,
});
/** The judge cases of each use case; the first is the one that saves the loan. */
const judgeNames = (useCase: UseCase) =>
  TUTORIALS.biblioteca.oracleCases[useCase]!;

export interface BibliotecaRun {
  id: string;
  items: readonly ItemResult[];
  accepted: (attempt: ItemAttempt | undefined) => boolean;
}
type Bands = { expensive: number; cheap: number };
type Cost = Bands & { lowerBound: boolean };
/** `null`: unavailable, never estimated. */
type Price = (usage: readonly Usage[]) => Cost | null;

function saysBlocked(finalText: string | null) {
  try {
    return parseImplementationReply(finalText ?? '').status === 'blocked';
  } catch {
    return false;
  }
}

/**
 * What the judge says of one rule. Only a body that saves the loan in the plain case is judged: one
 * that breaks there (an invented method, a member never called) also "refuses" by accident.
 */
function judged(attempt: ItemAttempt, useCase: UseCase, rule: Rule): RuleState {
  const judge = attempt.verification?.referenceTests;
  if (!judge || judge.collectionError) return unmeasured('judgeDidNotRun');
  const status = (name: string) =>
    judge.cases.find((c) => c.name.startsWith(name))?.status;
  return match([status(judgeNames(useCase)[0]!), status(`${rule} `)] as const)
    .returnType<RuleState>()
    .with(['failed', P._], () => unmeasured('baseCaseFailed'))
    .with(['passed', 'passed'], () => ({ state: 'correct' }))
    .with(['passed', 'failed'], () => ({ state: 'wrong' }))
    .with(
      ['passed', P.union('skipped', undefined)],
      [P.union('skipped', undefined), P._],
      () => unmeasured('judgeDidNotRun'),
    )
    .exhaustive();
}

/** The state of one rule on the first attempt. */
function ruleState(
  attempt: ItemAttempt | undefined,
  useCase: UseCase,
  rule: Rule,
): RuleState {
  if (attempt?.execution.transport === 'timeout') return unmeasured('timeout');
  if (
    !attempt ||
    attempt.execution.transport !== 'finished' ||
    attempt.execution.exitCode !== 0
  )
    return unmeasured('judgeDidNotRun');
  // Before the judge: an untouched body fails every case there.
  if (saysBlocked(attempt.execution.finalText)) return { state: 'blocked' };
  return judged(attempt, useCase, rule);
}

/** Names and statuses of one judge run; a discarded run has none, so no pass of it is ever read. */
function casesOf(attempt: ItemAttempt, useCase: UseCase) {
  const judge = attempt.verification?.referenceTests;
  if (!judge || judge.collectionError) return null;
  // A submitted body runs in the judge's process: a name the judge does not have is left out.
  return judge.cases
    .filter((c) => judgeNames(useCase).includes(c.name))
    .map(({ name, status }) => ({ name, status }));
}

/** Every judge case of every attempt of the pair. */
const judgeCases = (runs: readonly BibliotecaRun[]) =>
  runs.flatMap((run) =>
    USE_CASES.flatMap((useCase) =>
      attemptsOf(run, useCase).map((a) => ({
        run: run.id,
        useCase,
        attempt: a.number,
        cases: casesOf(a, useCase),
      })),
    ),
  );

const attemptsOf = (run: BibliotecaRun, item: string) =>
  run.items.find((i) => i.item === item)!.attempts;

function count(states: readonly RuleState[]) {
  const of = (state: RuleState['state']) =>
    states.filter((s) => s.state === state).length;
  const because = (reason: Unmeasured) =>
    states.filter((s) => s.state === 'unmeasured' && s.reason === reason)
      .length;
  return {
    correct: of('correct'),
    wrong: of('wrong'),
    blocked: of('blocked'),
    unmeasured: {
      baseCaseFailed: because('baseCaseFailed'),
      timeout: because('timeout'),
      judgeDidNotRun: because('judgeDidNotRun'),
    },
  };
}

function ruleStates(runs: readonly BibliotecaRun[]) {
  return runs.flatMap((run) =>
    USE_CASES.map((useCase) => {
      const first = attemptsOf(run, useCase)[0];
      return {
        run: run.id,
        useCase,
        // A refused audit (a file outside the item) keeps the states and is marked; `null`: no audit.
        auditClean: first?.audit?.ok ?? null,
        ...(Object.fromEntries(
          RULES.map((rule) => [rule, ruleState(first, useCase, rule)]),
        ) as Record<Rule, RuleState>),
      };
    }),
  );
}

function comparisons(states: ReturnType<typeof ruleStates>) {
  const of = (useCase: UseCase, rules: readonly Rule[]) =>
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

/** Cost of every attempt of these items; no attempt is no cost, not zero. */
function costOfItems(
  runs: readonly BibliotecaRun[],
  ids: readonly string[],
  price: Price,
) {
  const usage = runs.flatMap((run) =>
    ids.flatMap((item) => attemptsOf(run, item).map((a) => a.execution.usage)),
  );
  return usage.length ? price(usage) : null;
}

/** Cost of the 6 threshold items over the ones that ended accepted. */
function thresholdCost(runs: readonly BibliotecaRun[], price: Price) {
  const cost = costOfItems(runs, THRESHOLD_ITEMS, price);
  const accepted = acceptance(runs, THRESHOLD_ITEMS).final;
  return {
    accepted,
    cost,
    perAcceptedItem:
      cost && !cost.lowerBound && accepted > 0
        ? {
            expensive: cost.expensive / accepted,
            cheap: cost.cheap / accepted,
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
    judgeCases: judgeCases(runs),
    comparisons: comparisons(rules),
    inputTokens: inputTokens(runs),
    acceptance: {
      singleContext: acceptance(runs, GROUPS.singleContext),
      desk: acceptance(runs, GROUPS.desk),
      delivery: acceptance(runs, GROUPS.delivery),
    },
    thresholdCost: thresholdCost(runs, price),
    // Apart: it is in no threshold and makes nothing inconclusive.
    deliveryCost: costOfItems(runs, GROUPS.delivery, price),
  };
}

type Configuration = CampaignReport['configurations'][number];

/** Only the 6 threshold items: a delivery timeout must not decide the campaign. */
const costUnread = (c: Configuration) => {
  const cost = c.biblioteca!.thresholdCost.cost;
  return cost === null || cost.lowerBound;
};

/** Reasons for one arm to be inconclusive. */
function reasonsOf(id: string, c: Configuration | undefined) {
  const planned = BIBLIOTECA_READING.plannedRuns;
  return [
    ...armReasons(id, c, planned, costUnread),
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
