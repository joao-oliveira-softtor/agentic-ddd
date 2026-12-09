import { AggregateRoot, DomainError } from '@agentic-ddd/core';
import { AgentEntity, AgentMethod, Invariant } from '@agentic-ddd/decorators';
import { CreateOrderProps } from './create-order-props';
import { OrderItem } from './order-item';
import { OrderCancelled, OrderConfirmed, OrderCreated } from './order.events';

export type OrderStatus = 'pending' | 'confirmed' | 'cancelled';

@AgentEntity({
  description:
    'Pedido de compra de um cliente, com itens e ciclo de vida pendente, confirmado ou cancelado.',
  states: ['pending', 'confirmed', 'cancelled'],
  contains: () => [OrderItem],
})
@Invariant({
  id: 'ao-menos-um-item',
  text: 'Um pedido precisa ter ao menos um item.',
})
@Invariant({
  id: 'total-nao-negativo',
  text: 'O total do pedido (soma de quantidade × preço unitário) nunca pode ser negativo.',
})
export class Order extends AggregateRoot<string> {
  #status: OrderStatus;
  readonly #items: readonly OrderItem[];

  private constructor(
    id: string,
    readonly customerId: string,
    items: readonly OrderItem[],
    status: OrderStatus,
  ) {
    super(id);
    this.#items = Object.freeze([...items]);
    this.#status = status;
  }

  get items(): readonly OrderItem[] {
    return this.#items;
  }

  get status(): OrderStatus {
    return this.#status;
  }

  get total(): number {
    return this.#items.reduce(
      (sum, item) => sum + item.props.quantity * item.props.unitPrice,
      0,
    );
  }

  @AgentMethod({
    description: 'Cria um pedido pendente para um cliente.',
    emits: [OrderCreated],
  })
  static create(props: CreateOrderProps): Order {
    if (props.props.items.length === 0) {
      throw new DomainError(
        'ORDER_WITHOUT_ITEMS',
        'Um pedido precisa ter ao menos um item.',
      );
    }
    const order = new Order(
      props.props.id,
      props.props.customerId,
      props.props.items,
      'pending',
    );
    if (order.total < 0) {
      throw new DomainError(
        'ORDER_NEGATIVE_TOTAL',
        'O total do pedido não pode ser negativo.',
      );
    }
    order.record(
      new OrderCreated({
        orderId: order.id,
        customerId: order.customerId,
        total: order.total,
      }),
    );
    return order;
  }

  @AgentMethod({
    description: 'Confirma um pedido pendente.',
    transition: { from: ['pending'], to: 'confirmed' },
    emits: [OrderConfirmed],
  })
  confirm(): void {
    this.#ensureStatus(['pending'], 'confirmar');
    this.#status = 'confirmed';
    this.record(new OrderConfirmed({ orderId: this.id }));
  }

  @AgentMethod({
    description: 'Cancela um pedido pendente ou confirmado.',
    transition: { from: ['pending', 'confirmed'], to: 'cancelled' },
    emits: [OrderCancelled],
  })
  @Invariant({
    id: 'cancelamento-exige-motivo',
    text: 'Todo cancelamento precisa de um motivo não vazio.',
  })
  cancel(reason: string): void {
    if (reason.trim() === '') {
      throw new DomainError(
        'CANCELLATION_REASON_REQUIRED',
        'Informe o motivo do cancelamento.',
      );
    }
    this.#ensureStatus(['pending', 'confirmed'], 'cancelar');
    this.#status = 'cancelled';
    this.record(new OrderCancelled({ orderId: this.id }));
  }

  #ensureStatus(allowed: readonly OrderStatus[], action: string): void {
    if (!allowed.includes(this.#status)) {
      throw new DomainError(
        'ORDER_INVALID_TRANSITION',
        `Não é possível ${action} um pedido com status ${this.#status}.`,
      );
    }
  }
}
