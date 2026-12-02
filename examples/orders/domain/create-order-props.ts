import { ValueObject } from '@agentic-ddd/core';
import { AgentValueObject } from '@agentic-ddd/decorators';
import { type OrderItem } from './order-item';

export interface CreateOrderPropsProps {
  readonly customerId: string;
  readonly id: string;
  readonly items: OrderItem[];
}

@AgentValueObject({ description: 'Dados para criar um pedido.' })
export class CreateOrderProps extends ValueObject<CreateOrderPropsProps> {
  constructor(props: CreateOrderPropsProps) {
    super(props);
  }
}
