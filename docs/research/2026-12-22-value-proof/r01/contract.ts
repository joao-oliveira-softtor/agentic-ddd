/**
 * The smallest contract we found that can be checked before any spec: requirements as data, with the
 * words of the client next to them. The order and its rules are invented.
 */
export const FIELDS = {
  status: ['pending', 'confirmed', 'cancelled'],
  paid: ['no', 'yes'],
} as const;
export const COMMANDS = ['pay', 'confirm', 'cancel'] as const;

export type Command = (typeof COMMANDS)[number];
export type Situation = {
  readonly [F in keyof typeof FIELDS]: (typeof FIELDS)[F][number];
};
/** Each field named must have one of the listed values; a field left out can have any. */
export type Condition = {
  readonly [F in keyof Situation]?: readonly Situation[F][];
};

/** The four things a requirement can say. Nothing else can be written, so nothing else needs review. */
export type Predicate =
  | { kind: 'only-if'; command: Command; when: Condition }
  | { kind: 'must-accept'; command: Command; when: Condition }
  | { kind: 'changes'; command: Command; to: Partial<Situation> }
  | { kind: 'can-reach'; situation: Condition };

export interface Requirement {
  readonly id: string;
  /** What the client wrote, never edited. */
  readonly text: string;
  readonly predicate: Predicate;
  /** What we take as true and do not check. */
  readonly assumes: string;
  /** Where the detailed spec will say it. */
  readonly section: string;
}
export interface Contract {
  readonly initial: Situation;
  readonly requirements: readonly Requirement[];
}

const need = (
  id: string,
  text: string,
  predicate: Predicate,
  section: string,
  assumes = 'none',
): Requirement => ({ id, text, predicate, section, assumes });

/** What the owner approved. */
export const APPROVED: Contract = {
  initial: { status: 'pending', paid: 'no' },
  requirements: [
    need(
      'R1',
      'An order is only confirmed after it is paid.',
      { kind: 'only-if', command: 'confirm', when: { paid: ['yes'] } },
      'Order / confirm',
      '"paid" means the bank answered, not that the client says so',
    ),
    need(
      'R2',
      'A paid order can be confirmed.',
      {
        kind: 'must-accept',
        command: 'confirm',
        when: { status: ['pending'], paid: ['yes'] },
      },
      'Order / confirm',
      'stock is checked before this order exists',
    ),
    need(
      'R3',
      'Only pending orders are confirmed.',
      { kind: 'only-if', command: 'confirm', when: { status: ['pending'] } },
      'Order / confirm',
    ),
    need(
      'R4',
      'Confirming makes the order confirmed.',
      { kind: 'changes', command: 'confirm', to: { status: 'confirmed' } },
      'Order / confirm',
      'what no requirement mentions stays as it was',
    ),
    need(
      'R5',
      'The client can pay a pending order.',
      {
        kind: 'must-accept',
        command: 'pay',
        when: { status: ['pending'], paid: ['no'] },
      },
      'Order / pay',
    ),
    need(
      'R6',
      'Nobody pays twice, nor for an order that is no longer pending.',
      {
        kind: 'only-if',
        command: 'pay',
        when: { status: ['pending'], paid: ['no'] },
      },
      'Order / pay',
    ),
    need(
      'R7',
      'Paying makes the order paid.',
      { kind: 'changes', command: 'pay', to: { paid: 'yes' } },
      'Order / pay',
      'the whole amount is paid at once',
    ),
    need(
      'R8',
      'The client can give up while the order is pending.',
      {
        kind: 'must-accept',
        command: 'cancel',
        when: { status: ['pending'] },
      },
      'Order / cancel',
      'giving the money back is another process',
    ),
    need(
      'R9',
      'After it is confirmed or cancelled, an order is not cancelled.',
      { kind: 'only-if', command: 'cancel', when: { status: ['pending'] } },
      'Order / cancel',
    ),
    need(
      'R10',
      'Giving up makes the order cancelled.',
      { kind: 'changes', command: 'cancel', to: { status: 'cancelled' } },
      'Order / cancel',
    ),
    need(
      'R11',
      'We need to be able to reach a confirmed order.',
      { kind: 'can-reach', situation: { status: ['confirmed'] } },
      'Order / life of an order',
    ),
  ],
};

const replace = (id: string, predicate: Predicate): Contract => ({
  ...APPROVED,
  requirements: APPROVED.requirements.map((r) =>
    r.id === id ? { ...r, predicate } : r,
  ),
});
const add = (...more: Requirement[]): Contract => ({
  ...APPROVED,
  requirements: [...APPROVED.requirements, ...more],
});

/** Another person of the company asked for this one, and R9 forbids it. */
export const CONTRADICTION = add(
  need(
    'R12',
    'The client can cancel at any time.',
    { kind: 'must-accept', command: 'cancel', when: {} },
    'Order / cancel',
  ),
);
/** Payment on delivery: nothing in the contract leads there. */
export const UNREACHABLE = add(
  need(
    'R13',
    'Orders confirmed without payment are paid on delivery.',
    {
      kind: 'can-reach',
      situation: { status: ['confirmed'], paid: ['no'] },
    },
    'Order / life of an order',
  ),
);
/** A generator that cannot satisfy R1 rewrites it, and the text stays the same. */
export const WEAKENED = replace('R1', {
  kind: 'only-if',
  command: 'confirm',
  when: { paid: ['no', 'yes'] },
});
/** The same, by leaving out the promise that a paid order can be confirmed, and the need to reach it. */
export const WITHOUT_PROMISES: Contract = {
  ...APPROVED,
  requirements: APPROVED.requirements.filter(
    (r) =>
      r.predicate.kind !== 'must-accept' && r.predicate.kind !== 'can-reach',
  ),
};
/** A generator empties the goal: every order "gets to" some situation. */
export const EMPTIED_GOAL = replace('R11', {
  kind: 'can-reach',
  situation: {},
});
/** Nothing is weaker, and the goal of R11 becomes impossible. */
export const IMPOSSIBLE_GOAL = add(
  need(
    'R14',
    'Only cancelled orders are confirmed.',
    { kind: 'only-if', command: 'confirm', when: { status: ['cancelled'] } },
    'Order / confirm',
  ),
);
/** A second R1 with other words, next to the approved one. */
export const REPEATED_ID: Contract = {
  ...APPROVED,
  requirements: [
    { ...APPROVED.requirements[0]!, text: 'An order is confirmed.' },
    ...APPROVED.requirements,
  ],
};
/** Another honest reading of R1: confirming is what charges the client. */
export const OTHER_READING: Contract = {
  ...APPROVED,
  requirements: APPROVED.requirements.map((r): Requirement => {
    if (r.id === 'R1')
      return {
        ...r,
        predicate: { kind: 'changes', command: 'confirm', to: { paid: 'yes' } },
      };
    if (r.id === 'R2')
      return {
        ...r,
        predicate: {
          kind: 'must-accept',
          command: 'confirm',
          when: { status: ['pending'] },
        },
      };
    return r;
  }),
};
