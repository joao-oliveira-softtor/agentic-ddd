import { ValueObject } from '@agentic-ddd/core';
import { AgentValueObject } from '@agentic-ddd/decorators';

export interface OrderItemProps {
  readonly quantity: number;
  readonly sku: string;
  readonly unitPrice: number;
}

@AgentValueObject({ description: 'Item de um pedido.' })
export class OrderItem extends ValueObject<OrderItemProps> {
  constructor(props: OrderItemProps) {
    super(props);
  }
}
