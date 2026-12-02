import { describe, expect, test } from 'bun:test';
import { DomainError } from '@agentic-ddd/core';
import { covers } from '@agentic-ddd/testing';
import { CreateOrderProps } from '../domain/create-order-props';
import { Order } from '../domain/order';
import { OrderItem } from '../domain/order-item';
import { OrderItemInput } from '../domain/order-item-input';

const item = new OrderItem({ sku: 'SKU-1', quantity: 2, unitPrice: 10 });
const create = (id: string, items: OrderItem[]) =>
  Order.create(new CreateOrderProps({ id, customerId: 'c1', items }));

function newOrder(): Order {
  const order = create('o1', [item]);
  order.pullEvents();
  return order;
}

function expectDomainError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`esperava DomainError ${code}`);
}

describe('value objects de orders', () => {
  test(
    covers(
      ['valueobject:OrderItem'],
      'item de pedido: igualdade por valor e props imutáveis',
    ),
    () => {
      const same = new OrderItem({ sku: 'SKU-1', quantity: 2, unitPrice: 10 });
      expect(item.equals(same)).toBe(true);
      expect(
        item.equals(
          new OrderItem({ sku: 'SKU-1', quantity: 3, unitPrice: 10 }),
        ),
      ).toBe(false);
      expect(() => {
        (item.props as { quantity: number }).quantity = 9;
      }).toThrow(TypeError);
    },
  );

  test(
    covers(
      ['valueobject:CreateOrderProps'],
      'dados de criação: guarda id, cliente e itens',
    ),
    () => {
      const props = new CreateOrderProps({
        id: 'o1',
        customerId: 'c1',
        items: [item],
      });
      expect(props.props.id).toBe('o1');
      expect(props.props.customerId).toBe('c1');
      expect(props.props.items[0]!.equals(item)).toBe(true);
    },
  );

  test(
    covers(
      ['valueobject:OrderItemInput'],
      'item de entrada: igualdade por valor',
    ),
    () => {
      const input = { sku: 'SKU-1', quantity: 2, unit_price: 10 };
      expect(new OrderItemInput(input).equals(new OrderItemInput(input))).toBe(
        true,
      );
      expect(
        new OrderItemInput(input).equals(
          new OrderItemInput({ ...input, quantity: 1 }),
        ),
      ).toBe(false);
    },
  );
});

describe('Order', () => {
  test(
    covers(
      ['method:Order.create'],
      'cria pedido pendente e emite OrderCreated',
    ),
    () => {
      const order = create('o1', [item]);
      expect(order.status).toBe('pending');
      expect(order.total).toBe(20);
      const events = order.pullEvents();
      expect(events.map((e) => e.name)).toEqual(['OrderCreated']);
      expect(events[0]!.payload).toEqual({
        orderId: 'o1',
        customerId: 'c1',
        total: 20,
      });
    },
  );

  test(
    covers(
      ['method:Order.create'],
      'isola os itens do pedido de mutações externas',
    ),
    () => {
      const original = { sku: 'SKU-1', quantity: 2, unitPrice: 10 };
      const order = create('o1', [new OrderItem(original)]);
      original.unitPrice = -20;
      expect(order.total).toBe(20);
      expect(order.items[0]!.props.unitPrice).toBe(10);

      const returned = order.items[0]!.props as { unitPrice: number };
      expect(() => {
        returned.unitPrice = -20;
      }).toThrow(TypeError);
      expect(() => {
        (order.items as OrderItem[]).push(item);
      }).toThrow(TypeError);
      expect(order.items).toHaveLength(1);
      expect(order.total).toBe(20);
    },
  );

  test(
    covers(
      ['method:Order.create'],
      'isola os itens do pedido do array passado a CreateOrderProps',
    ),
    () => {
      const items = [new OrderItem({ sku: 'SKU-1', quantity: 2, unitPrice: 10 })];
      const order = create('o1', items);
      items.push(new OrderItem({ sku: 'SKU-2', quantity: 1, unitPrice: 5 }));
      items.length = 0;
      expect(order.items).toHaveLength(1);
      expect(order.total).toBe(20);
      expect(Object.isFrozen(order.items)).toBe(true);
    },
  );

  test(
    covers(['invariant:Order/ao-menos-um-item'], 'rejeita pedido sem itens'),
    () => {
      expectDomainError(() => create('o1', []), 'ORDER_WITHOUT_ITEMS');
    },
  );

  test(
    covers(
      ['invariant:Order/total-nao-negativo'],
      'rejeita pedido com total negativo',
    ),
    () => {
      expectDomainError(
        () =>
          create('o1', [
            new OrderItem({ sku: 'X', quantity: 1, unitPrice: -5 }),
          ]),
        'ORDER_NEGATIVE_TOTAL',
      );
    },
  );

  test(
    covers(
      ['method:Order.confirm'],
      'confirma pedido pendente e emite OrderConfirmed',
    ),
    () => {
      const order = newOrder();
      order.confirm();
      expect(order.status).toBe('confirmed');
      expect(order.pullEvents().map((e) => e.name)).toEqual(['OrderConfirmed']);
    },
  );

  test(
    covers(['method:Order.confirm'], 'não confirma pedido cancelado'),
    () => {
      const order = newOrder();
      order.cancel('cliente desistiu');
      expectDomainError(() => order.confirm(), 'ORDER_INVALID_TRANSITION');
    },
  );

  test(
    covers(
      ['method:Order.cancel'],
      'cancela pedido pendente ou confirmado e emite OrderCancelled',
    ),
    () => {
      const pending = newOrder();
      pending.cancel('cliente desistiu');
      expect(pending.status).toBe('cancelled');
      expect(pending.pullEvents().map((e) => e.name)).toEqual([
        'OrderCancelled',
      ]);
      const confirmed = newOrder();
      confirmed.confirm();
      confirmed.cancel('cliente desistiu');
      expect(confirmed.status).toBe('cancelled');
    },
  );

  test(
    covers(['method:Order.cancel'], 'não cancela pedido já cancelado'),
    () => {
      const order = newOrder();
      order.cancel('cliente desistiu');
      expectDomainError(
        () => order.cancel('cliente desistiu'),
        'ORDER_INVALID_TRANSITION',
      );
    },
  );

  test(
    covers(
      [
        'invariant:Order/cancelamento-exige-motivo',
        'criterion:0002/rejeita-cancelamento-sem-motivo',
      ],
      'rejeita cancelamento sem motivo ou com motivo em branco',
    ),
    () => {
      const order = newOrder();
      expectDomainError(() => order.cancel(''), 'CANCELLATION_REASON_REQUIRED');
      expectDomainError(
        () => order.cancel('   '),
        'CANCELLATION_REASON_REQUIRED',
      );
      expect(order.status).toBe('pending');
      expect(order.pullEvents()).toEqual([]);
    },
  );
});
