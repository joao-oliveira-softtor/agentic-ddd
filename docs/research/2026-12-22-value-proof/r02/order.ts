/**
 * Property (b) by enumeration, on the real `Order` of `examples/orders`: confirm only from pending,
 * cancelled is final, a refusal changes nothing, and a pending order can be confirmed.
 */
import { CreateOrderProps } from '../../../../examples/orders/domain/create-order-props';
import { Order } from '../../../../examples/orders/domain/order';
import { checkLang } from '../../../../src/compiler/lang/check';
import { OrderItem } from '../../../../examples/orders/domain/order-item';

const COMMANDS = ['confirm', 'cancel'] as const;
type Command = (typeof COMMANDS)[number];
type State = Order['status'];
/** What `orders.agentic` declares, read from the file. */
const text = checkLang(
  await Bun.file(
    new URL('../../../../examples/orders/orders.agentic', import.meta.url),
  ).text(),
);
if (!text.ok) throw Error(JSON.stringify(text.errors));
const declared = (command: Command) =>
  text.ir.entities
    .find((e) => e.name === 'Order')!
    .methods.find((m) => m.name === command)!.transition as {
    from: State[];
    to: State;
  };
const DECLARED = { confirm: declared('confirm'), cancel: declared('cancel') };
const DEPTH = 8;

const newOrder = () =>
  Order.create(
    new CreateOrderProps({
      id: 'o1',
      customerId: 'c1',
      items: [new OrderItem({ sku: 'a', quantity: 1, unitPrice: 1 })],
    }),
  );
/** Whether the order accepted the command, and the events it recorded. */
function step(order: Order, command: Command) {
  order.pullEvents();
  let accepted = true;
  try {
    if (command === 'confirm') order.confirm();
    else order.cancel('reason');
  } catch {
    accepted = false;
  }
  return { accepted, events: order.pullEvents().length };
}

let steps = 0;
let failures = 0;
const reached = new Map<State, Command[]>([['pending', []]]);
for (let length = 1; length <= DEPTH; length++)
  for (let word = 0; word < 2 ** length; word++) {
    const commands = Array.from(
      { length },
      (_, i) => COMMANDS[(word >> i) & 1]!,
    );
    const order = newOrder();
    commands.forEach((command, i) => {
      const before = order.status;
      const { accepted, events } = step(order, command);
      const { from, to } = DECLARED[command];
      const allowed = from.includes(before);
      steps++;
      if (
        accepted !== allowed ||
        order.status !== (allowed ? to : before) ||
        events !== (allowed ? 1 : 0)
      )
        failures++;
      if (!reached.has(order.status))
        reached.set(order.status, commands.slice(0, i + 1));
    });
  }
console.log(
  `real Order: ${steps} steps in every sequence of up to ${DEPTH} commands, ${failures} against the declared transitions`,
);
for (const [state, commands] of reached)
  console.log(`witness: ${state} is reached by [${commands.join(', ')}]`);

// Without the guard of confirm: the shortest sequence that confirms an order that was not pending.
const unguarded = (s: State, c: Command): State | null =>
  c === 'confirm'
    ? 'confirmed'
    : DECLARED[c].from.includes(s)
      ? 'cancelled'
      : null;
const queue: { state: State; commands: Command[] }[] = [
  { state: 'pending', commands: [] },
];
for (const { state, commands } of queue) {
  if (commands.length > DEPTH) break;
  const bad = COMMANDS.find(
    (c) => c === 'confirm' && state === 'cancelled' && unguarded(state, c),
  );
  if (bad) {
    console.log('without the guard of confirm, a cancelled order is confirmed');
    console.log(
      `REPLAY ${JSON.stringify({ kind: 'order', commands: [...commands, bad] })}`,
    );
    break;
  }
  for (const c of COMMANDS) {
    const next = unguarded(state, c);
    if (next) queue.push({ state: next, commands: [...commands, c] });
  }
}
process.exit(failures ? 1 : 0);
