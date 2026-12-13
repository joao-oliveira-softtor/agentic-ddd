import { ValueObject } from '@agentic-ddd/core';
import { AgentValueObject } from '@agentic-ddd/decorators';

export interface OrderItemInputProps {
  readonly quantity: number;
  readonly sku: string;
  readonly unit_price: number;
}

@AgentValueObject({ description: 'Item informado ao criar um pedido.' })
export class OrderItemInput extends ValueObject<OrderItemInputProps> {
  constructor(props: OrderItemInputProps) {
    super(props);
  }
}
