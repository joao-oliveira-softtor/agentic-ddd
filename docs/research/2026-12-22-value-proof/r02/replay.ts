/**
 * Replays counterexamples outside the tool that found them. Reads the lines `REPLAY {json}` that
 * `cost.ts`, `order.ts`, `reading.ts`, `z3_checks.py` and `Proofs.lean` print. A reading runs in
 * `readValue` and an order in `Order`, both of the repository. A cost has no code of its own to run: the
 * formula is computed again, in whole numbers. Exits 1 if one does not reproduce.
 */
import { Order } from '../../../../examples/orders/domain/order';
import { CreateOrderProps } from '../../../../examples/orders/domain/create-order-props';
import { OrderItem } from '../../../../examples/orders/domain/order-item';
import { readValue } from '../../../../scripts/evals/value-reading';
import { averageGap, input, type Scores } from './reading-model';

interface Reading {
  kind: 'reading';
  /** Rules obeyed by the five runs of each of the two projects, out of `rules`. */
  F: Scores;
  S: Scores;
  rules: number;
  costF: number;
  costS: number;
  says: string;
  /** How many points F is below S on average, at least. */
  gapAtLeast: number;
}
interface Cost {
  kind: 'cost';
  cF: number;
  nF: number;
  cS: number;
  nS: number;
}
interface Trace {
  kind: 'order';
  /** The commands run on a new order; the last one is the step that must be refused. */
  commands: ('confirm' | 'cancel')[];
}

function replayReading(r: Reading): [boolean, string] {
  const { second } = readValue(input(r)).official;
  const said = second.detail
    ? `${second.outcome}/${second.detail}`
    : second.outcome;
  const gap = averageGap(r);
  return [
    said === r.says && gap >= r.gapAtLeast,
    `readValue says "${said}", F averages ${gap.toFixed(2)} points below S: ${second.text}`,
  ];
}

/** The multiplied bound holds and the ratio it stands for does not exist or breaks it. */
function replayCost({ cF, nF, cS, nS }: Cost): [boolean, string] {
  const multiplied =
    5n * BigInt(cF) * BigInt(nS) <= 4n * BigInt(cS) * BigInt(nF);
  const ratio = cF / nF / (cS / nS);
  const dividesByZero = nF === 0 || nS === 0 || cS === 0;
  return [
    multiplied && dividesByZero,
    `5*${cF}*${nS} <= 4*${cS}*${nF} is ${multiplied}; the ratio in TypeScript is ${ratio}, and ${ratio} <= 0.8 is ${ratio <= 0.8}`,
  ];
}

const newOrder = () =>
  Order.create(
    new CreateOrderProps({
      id: 'o1',
      customerId: 'c1',
      items: [new OrderItem({ sku: 'a', quantity: 1, unitPrice: 1 })],
    }),
  );

/** The model without the guard accepts the last command; the real `Order` must refuse it. */
function replayTrace({ commands }: Trace): [boolean, string] {
  const order = newOrder();
  const run = (c: 'confirm' | 'cancel') =>
    c === 'confirm' ? order.confirm() : order.cancel('reason');
  commands.slice(0, -1).forEach(run);
  const before = order.status;
  try {
    run(commands.at(-1)!);
    return [false, `Order accepted ${commands.join(', ')}`];
  } catch (error) {
    return [
      order.status === before,
      `Order refuses the last of [${commands.join(', ')}] in "${before}" (${(error as { code?: string }).code}) and stays "${order.status}"`,
    ];
  }
}

const found = (await Bun.stdin.text())
  .split('\n')
  .filter((l) => l.startsWith('REPLAY '))
  .map((l) => JSON.parse(l.slice(7)) as Reading | Cost | Trace);
let failed = found.length === 0;
for (const c of found) {
  const [ok, text] =
    c.kind === 'reading'
      ? replayReading(c)
      : c.kind === 'cost'
        ? replayCost(c)
        : replayTrace(c);
  failed ||= !ok;
  console.log(`${ok ? 'reproduced' : 'NOT REPRODUCED'}: ${text}`);
}
if (found.length === 0) console.log('no counterexample to replay');
process.exit(failed ? 1 : 0);
