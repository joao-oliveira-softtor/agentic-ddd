import { z } from 'zod';
import { DomainEvent } from '@agentic-ddd/core';
import { AgentEvent } from '@agentic-ddd/decorators';

const orderCreatedPayload = z.object({
  customerId: z.string(),
  orderId: z.string(),
  total: z.number(),
});

@AgentEvent({
  description: 'Um pedido foi criado e está pendente.',
  payload: orderCreatedPayload,
})
export class OrderCreated extends DomainEvent<
  z.infer<typeof orderCreatedPayload>
> {}

@AgentEvent({
  description: 'Um pedido pendente foi confirmado.',
  payload: z.object({ orderId: z.string() }),
})
export class OrderConfirmed extends DomainEvent<{ readonly orderId: string }> {}

@AgentEvent({
  description: 'Um pedido foi cancelado.',
  payload: z.object({ orderId: z.string() }),
})
export class OrderCancelled extends DomainEvent<{ readonly orderId: string }> {}
