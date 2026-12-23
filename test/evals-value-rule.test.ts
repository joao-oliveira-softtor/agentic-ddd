import { expect, test } from 'bun:test';
import { match, P } from 'ts-pattern';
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
import { five, inputOf, QUESTIONS, RULE, tablesOf } from './helpers/value-rule';
import type { Answer, Case, Question } from './helpers/value-rule';
import { readValue } from '../scripts/evals/value-reading';
import {
  compare,
  firstAnswer,
  firstNote,
  moneyAnswer,
  qualityAnswer,
  qualityNote,
  VALUE_READING,
} from '../scripts/evals/value-rule';

/**
 * The table of the reading rule (#381), checked against its own cases, the conditions written apart, the rule of
 * R06 and the reader. Points are in percent.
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
/** The numbers of the page, under the names that the code will use. */
const limit = (name: string) =>
  RULE.numbers.find((n) => n.name === name)!.value;
const MARGIN = limit('marginPoints');
const wins = (a: Scores, b: Scores, head = 0) =>
  count(a, b, head) <= limit('swapsToWin');
/** `rule.ts` counts the head start in rules out of 50 too. */
const HEAD = MARGIN / 2;
/** The conditions of each table, each one whole: none knows about an order. */
function firstConditions({ F, O, missing }: Campaign): Conditions {
  const [f, p] = [F.final, O.final];
  const { by, all } = gains(f, p);
  const whole = !missing;
  const [up, down, ahead] = [wins(f, p), wins(p, f), wins(p, f, HEAD)];
  const level = by.every((g) => g >= 0);
  const room = p.every(
    (runs) => runs.reduce((a, b) => a + b) <= 2.5 * limit('ceilingPoints'),
  );
  const harms = down && all < 0;
  const small = whole && all < MARGIN && !harms && ahead;
  return {
    'inconclusive/missing-run': !whole,
    'inconclusive/few-runs': whole && up && all >= MARGIN && level && ahead,
    helps: whole && up && all >= MARGIN && level && !ahead,
    harms: whole && harms,
    'inconclusive/projects-disagree': whole && all >= MARGIN && !level,
    'inconclusive/not-enough-for-the-gain':
      whole && all >= MARGIN && level && !up,
    'inconclusive/not-enough-evidence':
      whole && all < MARGIN && !harms && !ahead,
    'inconclusive/no-room': small && !room,
    'small-gain': small && room && up && all > 0,
    'no-gain': small && room && !(up && all > 0),
  };
}
function qualityConditions({ F, O, missing }: Campaign): Conditions {
  const [f, s] = [F.final, O.final];
  const { by, all } = gains(f, s);
  const whole = !missing;
  const [up, down, ahead] = [wins(f, s), wins(s, f), wins(s, f, HEAD)];
  const level = by.every((g) => g >= 0);
  const large = whole && up && all >= MARGIN;
  return {
    'inconclusive/missing-run': !whole,
    'inconclusive/few-runs': large && level && ahead,
    better: large && level && !ahead,
    'inconclusive/projects-disagree': large && !level,
    'slightly-better': whole && up && all > 0 && all < MARGIN,
    worse: whole && down && all < 0,
    'no-difference-shown': whole && !(up && all > 0) && !(down && all < 0),
  };
}
const REASONS = ['cost-above', 'fewer-finished', 'below-floor', 'far-below'];
function moneyConditions({ F, O, missing }: Campaign): Conditions {
  const [each, others] = [finished(F), finished(O)];
  const [nF, nS] = [each[0]! + each[1]!, others[0]! + others[1]!];
  const whole = !missing;
  const paid = whole && F.cost > 0 && O.cost > 0;
  const noSaving = paid && !O.cut && F.cost >= O.cost && nF <= nS;
  const open = paid && !noSaving;
  const both = open && nF > 0 && nS > 0;
  const failed = [
    100 * F.cost > limit('costCeilingPercent') * O.cost,
    nF < nS,
    each.some((n) => n < limit('finishedInProject')),
    gains(F.final, O.final).by.some((g) => g <= -MARGIN),
  ];
  const reasons = REASONS.filter((_, i) => failed[i]);
  return {
    'no-claim/missing-run': !whole,
    'no-claim/cost-not-measured': whole && !paid,
    'no-saving': noSaving,
    'nothing-finished': open && nF === 0 && nS === 0,
    'only-F-finished': open && nF > 0 && nS === 0,
    'only-S-finished': open && nF === 0 && nS > 0,
    'no-claim/cost-in-part': both && F.cut === true,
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
  'no-claim/cost-in-part': 'no claim: cost not measured',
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
  /** Duels where F is less than 10 points ahead; exactly 10 is half. */
  const near = c.F.final
    .flatMap((runs, p) =>
      runs.flatMap((x) => c.O.final[p]!.map((y) => 5 - (x - y))),
    )
    .reduce((n, d) => n + (Math.sign(d) + 1) / 2, 0);
  const reasons: Conditions = {
    'cost-above': share > 0.8,
    'fewer-finished': nF < nS,
    'below-floor': finished(c.F).some((n) => n < 4),
    'far-below': by.some((g) => g <= -10),
  };
  const averages = c.O.final.map((runs) => runs.reduce((a, b) => a + b) / 2.5);
  const claims: Conditions = {
    helps: all >= 10 && by.every((g) => g >= 0),
    better: all >= 10,
    harms: all < 0,
    worse: all < 0,
    'small-gain': all > 0 && all < 10,
    'slightly-better': all > 0 && all < 10,
    'no-gain': all < 10,
    'inconclusive/few-runs': all >= 10 && 2 * near > 50,
    'inconclusive/projects-disagree': all >= 10 && by.some((g) => g < 0),
    'inconclusive/not-enough-for-the-gain': all >= 10,
    'inconclusive/not-enough-evidence': all < 10,
    'inconclusive/no-room': averages.some((a) => a > 85),
    // The winner of the duels, if there is one, does not average more.
    'no-difference-shown':
      !(wins(c.F.final, c.O.final) && all > 0) &&
      !(wins(c.O.final, c.F.final) && all < 0),
    // What the words promise: a finished system of F cost at most 80% of one of S.
    cheaper: c.F.cost / nF <= (0.8 * c.O.cost) / nS + 1e-9 && nF >= nS,
    'no-saving': share >= 1 && nF <= nS,
    'nothing-finished': nF + nS === 0,
    'only-F-finished': nF > 0 && nS === 0,
    'only-S-finished': nF === 0 && nS > 0,
    'no-claim/cost-not-measured': c.F.cost === 0 || c.O.cost === 0,
    'no-claim/cost-in-part': c.F.cut === true,
  };
  if (!answer.startsWith('no-claim: ')) return claims[answer] === true;
  // It names all that failed, and nothing else.
  const failed = Object.keys(reasons).filter((r) => reasons[r]);
  return answer === `no-claim: ${failed.join(', ')}`;
};

/** The note of the table. Money has its own words for a project far below. */
function noteOf(question: Question, answer: string, c: Campaign) {
  const { all } = gains(c.F.final, c.O.final);
  const size = all <= -MARGIN ? 'loss' : all >= MARGIN ? 'gain' : undefined;
  return match([question, size] as const)
    .with(['first', 'loss'], () =>
      c.missing || answer === 'harms' ? undefined : 'loss',
    )
    .with(['quality', P.string], () =>
      answer === 'no-difference-shown' ? size : undefined,
    )
    .otherwise(() => undefined);
}
/** Answers that need no note: they say the gain or the loss, or, when the projects disagree, another reason. */
const SAYS = {
  gain: [
    'helps',
    'better',
    'inconclusive/few-runs',
    'inconclusive/projects-disagree',
    'inconclusive/not-enough-for-the-gain',
  ],
  loss: ['harms', 'worse'],
};
/** What a note, or its absence, says against the numbers. */
function noteProblems(
  question: Question,
  answer: string,
  note: string | undefined,
  c: Campaign,
) {
  if (question === 'money' || c.missing) return note ? ['a note too many'] : [];
  const [f, o] = [c.F.final, c.O.final];
  const { all } = gains(f, o);
  return [
    { size: 'gain' as const, seen: all >= 10, shown: wins(f, o) },
    { size: 'loss' as const, seen: all <= -10, shown: wins(o, f) },
  ].flatMap(({ size, seen, shown }) => {
    if (note === size)
      return seen && !shown
        ? []
        : [`${question}: the numbers deny the ${size}`];
    return seen && !SAYS[size].includes(answer)
      ? [`${question}: ${answer} is silent about the ${size}`]
      : [];
  });
}

/** The rule of the reader itself, in points. */
function readerSays(question: Question, { F, O }: Campaign) {
  const points = (runs: readonly number[]) => runs.map((x) => 2 * x);
  const pairs = F.final.map((runs, p) => ({
    f: points(runs),
    other: points(O.final[p]!),
  }));
  const comparison = compare(pairs, 1);
  const bill = (team: Campaign['F']) => ({
    total: team.cost,
    inPart: team.cut === true,
    finished: finished(team),
  });
  const [said, note] = match(question)
    .with('first', () => {
      const one = firstAnswer(comparison);
      return [one, firstNote(one, comparison)] as const;
    })
    .with('quality', () => {
      const one = qualityAnswer(comparison);
      return [one, qualityNote(one, comparison)] as const;
    })
    .with('money', () => {
      const one = moneyAnswer(bill(F), bill(O), comparison);
      return [one, null] as const;
    })
    .exhaustive();
  return [nameOf(said), note ?? undefined];
}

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
      ...noteProblems(question, answer, noteOf(question, answer, c), c),
      ...(Bun.deepEquals(readerSays(question, c), [
        answer,
        noteOf(question, answer, c),
      ])
        ? []
        : [`${question}: the reader does not say ${answer}`]),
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
/** The tables that are not in the page, whole and with nothing more, as the data gives them. */
const missingFrom = (text: string, rule = RULE) =>
  Object.entries(tablesOf(rule)).flatMap(([name, lines]) =>
    text.includes(`\n\n${lines.join('\n')}\n\n`) ? [] : [name],
  );

test('every answer has a case that must get it and one that must not', () => {
  expect(problemsOf(RULE.answers, RULE.cases)).toEqual([]);
  expect(new Set(RULE.cases.map((c) => c.id)).size).toBe(RULE.cases.length);
});

test('the page has the tables of the data', () => {
  expect(missingFrom(page)).toEqual([]);
});

test.each(RULE.cases)('$id', (c) => {
  const campaign = campaignOf(c);
  for (const question of QUESTIONS) {
    if (!c[question]) continue;
    expect(holding(question, campaign)).toEqual([c[question]]);
    const note = question === 'money' ? undefined : c.note;
    expect(noteOf(question, c[question], campaign)).toBe(note);
    expect(noteProblems(question, c[question], note, campaign)).toEqual([]);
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
      expect(readerSays('money', campaign)[0]).toBe(answer!);
      expect(words('money', answer!, campaign)).toBe(true);
      seen[inR06(answer!)] = (seen[inR06(answer!)] ?? 0) + 1;
    }
  }
  // 405 is the count of R06.
  expect(seen['cheaper per finished system']).toBe(405);
}, 60_000);

test('each note has a case that must get it and a close one that must not', () => {
  const byId = (id: string) => RULE.cases.find((c) => c.id === id)!;
  for (const { question, note, mustGet, mustNot } of RULE.notes) {
    const [got, not] = [byId(mustGet), byId(mustNot)];
    const asked = question as Question;
    expect([got[asked], got.note]).toEqual([not[asked], note]);
    expect(not.note).toBeUndefined();
    // Exactly 10 points, and less than half a point under it.
    const size = (c: Case) => {
      const { F, O } = campaignOf(c);
      return Math.abs(gains(F.final, O.final).all);
    };
    expect(size(got)).toBe(10);
    expect(size(not)).toBeGreaterThan(9.5);
    expect(size(not)).toBeLessThan(10);
    // Without the note, and with it in the wrong place.
    const answer = got[asked]!;
    expect(noteProblems(asked, answer, undefined, campaignOf(got))).toEqual([
      `${asked}: ${answer} is silent about the ${note}`,
    ]);
    expect(noteProblems(asked, answer, note, campaignOf(not))).toEqual([
      `${asked}: the numbers deny the ${note}`,
    ]);
  }
  // A loss that was shown is not one without evidence.
  const shown = campaignOf(byId('T06'));
  expect(noteProblems('quality', 'worse', 'loss', shown)).toHaveLength(1);
});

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
  // A page left behind: words, a condition, a number, or an answer too many.
  const left = (from: string, to: string) => {
    expect(page).toContain(from);
    return missingFrom(page.replace(from, to));
  };
  expect(left('| harms |', '| does harm |')).toEqual(['answers:first']);
  expect(left('5 × cost of F > 4', '5 × cost of F ≥ 4')).toEqual(['reasons']);
  expect(left('| 51 of 1,024 |', '| 400 of 1,024 |')).toEqual(['numbers']);
  expect(left('\n| 10 | ', '\n| 10 | `new` |\n| 10 | ')).toEqual([
    'answers:first',
  ]);
  expect(left('| 59 / 59 |', '| 58 / 58 |')).toHaveLength(1);
});

const nameOf = ({
  outcome,
  detail,
  reasons = [],
}: {
  outcome: string;
  detail: string | null;
  reasons?: readonly string[];
}) =>
  reasons.length
    ? `${outcome}: ${reasons.join(', ')}`
    : [outcome, detail].filter(Boolean).join('/');
/** The words of the table; the ones of several reasons go together. */
const answerWords = (question: Question, answer: string) => {
  const words = (name: string) =>
    RULE.answers[question].find((a) => a.answer === name)!.words;
  const [, reasons] = answer.split('no-claim: ');
  if (!reasons) return words(answer);
  const each = reasons.split(', ').map((r) => words(`no-claim: ${r}`));
  return `no claim: ${each.map((w) => w.slice('no claim: '.length)).join('; ')}`;
};
const wordsOf = (question: Question, answer: string, note?: string) =>
  answerWords(question, answer) +
  (RULE.notes.find((n) => n.question === question && n.note === note)?.words ??
    '');

test.each(RULE.cases)('the reader on $id', (c) => {
  const { official, withoutFindings } = readValue(inputOf(c));
  for (const reading of [official, withoutFindings])
    for (const question of QUESTIONS) {
      if (!c[question]) continue;
      expect(nameOf(reading[question])).toBe(c[question]);
      expect(reading[question].text).toContain(
        `): ${wordsOf(question, c[question], c.note)}. `,
      );
      if (question !== 'money')
        expect<string | null>(reading[question].note).toBe(c.note ?? null);
    }
});

test('the numbers of the page are the ones of the code', () => {
  const inCode: Record<string, unknown> = VALUE_READING;
  expect(inCode.signed).toBe(false);
  for (const { name, value } of RULE.numbers)
    expect([name, inCode[name]]).toEqual([name, value]);
});
