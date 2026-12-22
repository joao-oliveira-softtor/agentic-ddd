import { expect, test } from 'bun:test';
import { match } from 'ts-pattern';
import {
  count,
  finished,
  first,
  gains,
  money,
  quality,
  type Scores,
  type Team,
} from '../docs/research/2026-12-22-value-proof/r06/rule';
import { inputOf, five, QUESTIONS, RULE, tables } from './helpers/value-rule';
import type { Answer, Case, Question } from './helpers/value-rule';
import { readValue } from '../scripts/evals/value-reading';

/**
 * The table of the reading rule (#381), checked before the reader changes: against its own cases, against the
 * conditions written apart, and against the rule of R06. Points are in percent.
 */
const TABLE = new URL(
  '../docs/superpowers/validation/2026-12-22-value-measurement/rule.md',
  import.meta.url,
);
const page = await Bun.file(TABLE).text();

interface Campaign {
  F: Team & { cost: number };
  O: Team & { cost: number };
  missing?: boolean;
}
/** `rule.ts` counts rules out of 50. */
const halved = (runs: readonly (number | number[])[]) =>
  runs.map((r) => five(r).map((x) => x / 2)) as Scores;
const campaignOf = (c: Case): Campaign => {
  const built = [0, 1].map(() =>
    [0, 1, 2, 3, 4].map((i) => i >= (c.incompleteBuilds?.F ?? 0)),
  ) as [boolean[], boolean[]];
  const cut = (arm: string) => c.cut?.includes(arm) ?? false;
  const { F, S } = { F: 0.7, S: 1, ...c.costUsd };
  // Ten thousandths of a dollar.
  const cost = (usd: number) => Math.round(usd * 1e4);
  return {
    F: { final: halved(c.F), built, cost: cost(F), cut: cut('F') },
    O: { final: halved(c.P ?? c.S!), cost: cost(S), cut: cut('S') },
    missing: c.missing !== undefined,
  };
};

type Conditions = Record<string, boolean>;
const wins = (a: Scores, b: Scores, head = 0) => count(a, b, head) <= 51;
/** The conditions of each table, each one whole: none knows about an order. */
function firstConditions({ F, O, missing }: Campaign): Conditions {
  const [f, p] = [F.final, O.final];
  const { by, all } = gains(f, p);
  const whole = !missing;
  const [up, down, ahead] = [wins(f, p), wins(p, f), wins(p, f, 5)];
  const level = by.every((g) => g >= 0);
  const room = p.every((runs) => runs.reduce((a, b) => a + b) <= 212.5);
  const harms = down && all < 0;
  const small = whole && all < 10 && !harms && ahead;
  return {
    'inconclusive/missing-run': !whole,
    'inconclusive/few-runs': whole && up && all >= 10 && level && ahead,
    helps: whole && up && all >= 10 && level && !ahead,
    harms: whole && harms,
    'inconclusive/projects-disagree': whole && all >= 10 && !level,
    'inconclusive/not-enough-for-the-gain': whole && all >= 10 && level && !up,
    'inconclusive/not-enough-evidence': whole && all < 10 && !harms && !ahead,
    'inconclusive/no-room': small && !room,
    'small-gain': small && room && up && all > 0,
    'no-gain': small && room && !(up && all > 0),
  };
}
function qualityConditions({ F, O, missing }: Campaign): Conditions {
  const [f, s] = [F.final, O.final];
  const { by, all } = gains(f, s);
  const whole = !missing;
  const [up, down, ahead] = [wins(f, s), wins(s, f), wins(s, f, 5)];
  const level = by.every((g) => g >= 0);
  const large = whole && up && all >= 10;
  return {
    'inconclusive/missing-run': !whole,
    'inconclusive/few-runs': large && level && ahead,
    better: large && level && !ahead,
    'inconclusive/projects-disagree': large && !level,
    'slightly-better': whole && up && all > 0 && all < 10,
    worse: whole && down && all < 0,
    'no-difference-shown': whole && !(up && all > 0) && !(down && all < 0),
  };
}
const REASONS = ['above-80', 'fewer-finished', 'below-floor', 'ten-below'];
function moneyConditions({ F, O, missing }: Campaign): Conditions {
  const [each, others] = [finished(F), finished(O)];
  const [nF, nS] = [each[0]! + each[1]!, others[0]! + others[1]!];
  const whole = !missing;
  const paid = whole && F.cost > 0 && O.cost > 0;
  const noSaving = paid && !O.cut && F.cost >= O.cost && nF <= nS;
  const open = paid && !noSaving;
  const both = open && nF > 0 && nS > 0;
  const failed = [
    F.cost / O.cost > 0.8,
    nF < nS,
    each.some((n) => n < 4),
    gains(F.final, O.final).by.some((g) => g <= -10),
  ];
  const reasons = REASONS.filter((_, i) => failed[i]);
  return {
    'no-claim/missing-run': !whole,
    'no-claim/cost-not-measured': whole && !paid,
    'no-saving': noSaving,
    'nothing-finished': open && nF === 0 && nS === 0,
    'only-F-finished': open && nF > 0 && nS === 0,
    'only-S-finished': open && nF === 0 && nS > 0,
    'no-claim/f-cut': both && F.cut === true,
    cheaper: both && !F.cut && !reasons.length,
    [`no-claim: ${reasons.join(', ')}`]: both && !F.cut && reasons.length > 0,
  };
}
const CONDITIONS = {
  first: firstConditions,
  quality: qualityConditions,
  money: moneyConditions,
};
const holding = (question: Question, c: Campaign) =>
  Object.entries(CONDITIONS[question](c)).flatMap(([name, holds]) =>
    holds ? [name] : [],
  );

/** The same answers in the words of R06, which does not name the conditions that failed nor read a missing run. */
const R06: Record<string, string> = {
  'inconclusive/few-runs': 'inconclusive: a few runs carry it',
  'inconclusive/projects-disagree': 'inconclusive: the projects disagree',
  'inconclusive/not-enough-for-the-gain':
    'inconclusive: gain seen, not enough evidence',
  'inconclusive/not-enough-evidence': 'inconclusive: not enough evidence',
  'inconclusive/no-room': 'inconclusive: no room',
  'small-gain': 'small gain',
  'no-gain': 'no gain of 10',
  'slightly-better': 'better, by less than 10 points',
  'no-difference-shown': 'no difference shown',
  'no-claim/cost-not-measured': 'no claim: cost not measured',
  'no-claim/f-cut': 'no claim: cost not measured',
  'no-saving': 'no saving',
  'nothing-finished': 'nothing finished to compare',
  'only-F-finished': 'only F finished systems',
  'only-S-finished': 'only S finished systems',
  cheaper: 'cheaper per finished system',
};
const inR06 = (answer: string) =>
  R06[answer] ?? (answer.startsWith('no-claim: ') ? 'no claim' : answer);
const askR06 = (question: Question, { F, O }: Campaign, floor = 4): string =>
  match(question)
    .with('first', () => first(F.final, O.final))
    .with('quality', () => quality(F.final, O.final))
    .with('money', () => money(F, O, floor))
    .exhaustive();

/** What the words of an answer say about the numbers printed next to them. */
const words = (question: Question, answer: string, c: Campaign) => {
  const { by, all } = gains(c.F.final, c.O.final);
  const [nF, nS] = [c.F, c.O].map((t) => {
    const [a, b] = finished(t);
    return a! + b!;
  }) as [number, number];
  const share = c.F.cost / c.O.cost;
  const averages = c.O.final.map((runs) => runs.reduce((a, b) => a + b) / 2.5);
  const claims: Conditions = {
    helps: all >= 10 && by.every((g) => g >= 0),
    better: all >= 10,
    harms: all < 0,
    worse: all < 0,
    'small-gain': all > 0 && all < 10,
    'slightly-better': all > 0 && all < 10,
    'no-gain': all < 10,
    'inconclusive/few-runs': all >= 10,
    'inconclusive/projects-disagree': all >= 10 && by.some((g) => g < 0),
    'inconclusive/not-enough-for-the-gain': all >= 10,
    'inconclusive/not-enough-evidence': all < 10,
    'inconclusive/no-room': averages.some((a) => a > 85),
    'no-difference-shown': true,
    // What the words promise: a finished system of F cost at most 80% of one of S.
    cheaper: c.F.cost / nF <= (0.8 * c.O.cost) / nS + 1e-9 && nF >= nS,
    'no-saving': share >= 1 && nF <= nS,
    'nothing-finished': nF + nS === 0,
    'only-F-finished': nF > 0 && nS === 0,
    'only-S-finished': nF === 0 && nS > 0,
    'no-claim/cost-not-measured': c.F.cost === 0 || c.O.cost === 0,
    'no-claim/f-cut': c.F.cut === true,
  };
  return claims[answer] ?? answer.startsWith('no-claim: ');
};

/** Everything wrong with one campaign, in the three questions. */
function problemsIn(c: Campaign, floor?: number) {
  return QUESTIONS.flatMap((question) => {
    const [answer, ...others] = holding(question, c);
    if (!answer || others.length)
      return [`${question}: ${[answer, ...others].join(' and ')}`];
    return [
      ...(inR06(answer) === askR06(question, c, floor)
        ? []
        : [`${question}: R06 does not say ${answer}`]),
      ...(words(question, answer, c)
        ? []
        : [`${question}: the numbers deny ${answer}`]),
    ];
  });
}

/** What is wrong between the answers and the cases. */
function problemsOf(answers: Record<Question, Answer[]>, cases: Case[]) {
  const said = (id: string, question: Question) =>
    cases.find((c) => c.id === id)?.[question];
  return QUESTIONS.flatMap((question) => {
    const known = answers[question].map((a) => a.answer);
    const parts = (answer: string) =>
      answer.startsWith('no-claim: ')
        ? answer
            .slice(10)
            .split(', ')
            .map((r) => `no-claim: ${r}`)
        : [answer];
    return [
      ...known.filter((a, i) => known.indexOf(a) !== i).map((a) => `two ${a}`),
      ...answers[question].flatMap(({ answer, mustGet, mustNot }) => {
        const other = said(mustNot, question);
        return [
          ...(said(mustGet, question) === answer
            ? []
            : [`${question}: no case must get ${answer}`]),
          ...(other === undefined || other === answer
            ? [`${question}: no case is refused ${answer}`]
            : []),
        ];
      }),
      ...cases
        .flatMap((c) => (c[question] ? parts(c[question]) : []))
        .filter((answer) => !known.includes(answer))
        .map((answer) => `${question}: ${answer} is not in the table`),
    ];
  });
}
/** The lines that the page should have, and does not. */
function missingFrom(text: string, answers = RULE.answers) {
  const { first: one, second, before } = tables();
  const lines = text.split('\n');
  const rows = QUESTIONS.flatMap((question) =>
    answers[question].map(({ answer, words: said, mustGet, mustNot }) => {
      const reason = answer.startsWith('no-claim: ');
      const name = reason ? answer.slice(10) : answer;
      const parts = [
        `| \`${name}\` | ${reason ? said.slice(10) : said} | `,
        `| \`${mustGet}\` | \`${mustNot}\` |`,
      ];
      return { name: `${question} ${answer}`, parts };
    }),
  );
  return [
    ...[...one, ...second, ...before].filter((line) => !lines.includes(line)),
    ...rows
      .filter(
        ({ parts }) => !lines.some((l) => parts.every((p) => l.includes(p))),
      )
      .map(({ name }) => name),
  ];
}

test('every answer has a case that must get it and one that must not', () => {
  expect(problemsOf(RULE.answers, RULE.cases)).toEqual([]);
  expect(new Set(RULE.cases.map((c) => c.id)).size).toBe(RULE.cases.length);
});

test('the page has the same words and the same cases', () => {
  expect(missingFrom(page)).toEqual([]);
  expect(page.match(/^\| `[^`]+` \| [\d /]+ \| [\d /]+ \|/gm)).toHaveLength(
    RULE.cases.length,
  );
});

test.each(RULE.cases)('$id', (c) => {
  const campaign = campaignOf(c);
  for (const question of QUESTIONS) {
    if (!c[question]) continue;
    expect(holding(question, campaign)).toEqual([c[question]]);
    if (campaign.missing) continue;
    expect(askR06(question, campaign)).toBe(inR06(c[question]));
    expect(words(question, c[question], campaign)).toBe(true);
  }
});

/** The same numbers every time. */
function* drawn(howMany: number): Generator<Campaign> {
  let seed = 381;
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const pick = <T>(values: readonly T[]) => values[random(values.length)]!;
  const lists = <T>(one: () => T) =>
    [0, 1].map(() => Array.from({ length: 5 }, one)) as [T[], T[]];
  const team = (base: number, cost: number): Team & { cost: number } => {
    const [swing, whole] = [pick([1, 3, 8, 20]), pick([0, 0, 5, 9])];
    const run = () =>
      random(10) < whole
        ? 50
        : Math.min(50, Math.max(0, base + random(swing) - (swing >> 1)));
    const built = lists(() => random(10) > 0);
    return { final: lists(run), built, cost, cut: random(8) === 0 };
  };
  for (let i = 0; i < howMany; i++) {
    const base = random(51);
    yield {
      F: team(base + random(12) - 5, pick([0, 60, 79, 80, 81, 99, 100, 130])),
      O: team(base, pick([0, 100, 100, 100, 100, 100])),
      missing: false,
    };
  }
}

test('each drawn campaign gets one answer, which its numbers do not deny', () => {
  const seen = new Set<string>();
  for (const c of drawn(4_000)) {
    expect(problemsIn(c)).toEqual([]);
    for (const q of QUESTIONS) seen.add(`${q} ${holding(q, c)[0]!}`);
  }
  // Every answer that needs no missing run was seen, so nothing above is empty.
  const expected = QUESTIONS.flatMap((q) =>
    RULE.answers[q].map((a) => `${q} ${a.answer}`),
  ).filter((a) => !a.endsWith('missing-run'));
  expect(expected.filter((a) => !seen.has(a))).toEqual([]);
}, 60_000);

test('every count of finished systems, at five prices', () => {
  const done = (n: number) => [0, 1, 2, 3, 4].map((i) => (i < n ? 50 : 46));
  const seen: Record<string, number> = {};
  for (let i = 0; i < 6 ** 4; i++) {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => Math.floor(i / 6 ** k) % 6);
    const [f, s] = [
      [done(a!), done(b!)],
      [done(c!), done(d!)],
    ] as [Scores, Scores];
    for (const cost of [40, 70, 80, 90, 100]) {
      const campaign: Campaign = {
        F: { final: f, cost },
        O: { final: s, cost: 100 },
      };
      const [answer, ...others] = holding('money', campaign);
      expect(others).toEqual([]);
      expect(askR06('money', campaign)).toBe(inR06(answer!));
      expect(words('money', answer!, campaign)).toBe(true);
      seen[inR06(answer!)] = (seen[inR06(answer!)] ?? 0) + 1;
    }
  }
  // 405 is the count of R06.
  expect(seen['cheaper per finished system']).toBe(405);
}, 60_000);

test('a broken table is noticed', () => {
  const { answers, cases } = RULE;
  // An answer that never comes out.
  const without = cases.filter((c) => c.first !== 'inconclusive/no-room');
  expect(problemsOf(answers, without)).toContain(
    'first: no case must get inconclusive/no-room',
  );
  // An impossible contract: the same case has to get two answers.
  const both = answers.first.map((a) => ({ ...a, mustGet: 'fp-ten' }));
  expect(problemsOf({ ...answers, first: both }, cases)).toHaveLength(9);
  // Without the floor of finished systems.
  const eleven = campaignOf(cases.find((c) => c.id === 'T11')!);
  expect(problemsIn(eleven, 4)).toEqual([]);
  expect(problemsIn(eleven, 0)).toEqual([
    'money: R06 does not say no-claim: below-floor',
  ]);
  // A page left behind: other words, and another number in a case.
  expect(missingFrom(page.replace('| harms |', '| does harm |'))).toEqual([
    'first harms',
  ]);
  expect(missingFrom(page.replace('| 59 / 59 |', '| 58 / 58 |'))).toHaveLength(
    1,
  );
});

test('what the reader answers today is written down before it changes', () => {
  const answered = Object.keys(RULE.before).map((id) => {
    const c = RULE.cases.find((other) => other.id === id)!;
    const { first: one, second } = readValue(inputOf(c)).official;
    const { text } = c.first ? one : second;
    return [id, /\): (.*?)\. (?:F averages|Some)/.exec(text)![1]!];
  });
  expect(Object.fromEntries(answered)).toEqual(RULE.before);
});
