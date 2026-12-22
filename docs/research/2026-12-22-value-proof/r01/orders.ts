/** Invented code for the invented order: one that is right, and wrong ones to see if the contract notices. */
import type { Command, Situation } from './contract';
import type { Order } from './checker';

class RealOrder implements Order {
  protected status: Situation['status'] = 'pending';
  protected paid: Situation['paid'] = 'no';

  see(): Situation {
    return { status: this.status, paid: this.paid };
  }
  protected accepts(command: Command): boolean {
    if (this.status !== 'pending') return false;
    if (command === 'pay') return this.paid === 'no';
    return command === 'cancel' || this.paid === 'yes';
  }
  run(command: Command): boolean {
    if (!this.accepts(command)) return false;
    if (command === 'pay') this.paid = 'yes';
    else this.status = command === 'confirm' ? 'confirmed' : 'cancelled';
    return true;
  }
}
class RefusesAll extends RealOrder {
  protected override accepts() {
    return false;
  }
}
class AcceptsAll extends RealOrder {
  protected override accepts() {
    return true;
  }
}
class ConfirmsUnpaid extends RealOrder {
  protected override accepts(command: Command) {
    return command === 'confirm'
      ? this.status === 'pending'
      : super.accepts(command);
  }
}
/** Says yes and does nothing. */
class OnlySaysYes extends RealOrder {
  override run(command: Command) {
    return this.accepts(command);
  }
}

export const ORDERS = {
  right: () => new RealOrder(),
  'refuses everything': () => new RefusesAll(),
  'accepts everything': () => new AcceptsAll(),
  'confirms without payment': () => new ConfirmsUnpaid(),
  'says yes and does nothing': () => new OnlySaysYes(),
} satisfies Record<string, () => Order>;
