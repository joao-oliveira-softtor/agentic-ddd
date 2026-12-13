import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AgenticError } from '../ir';
import { renderBrief } from '../briefs';
import { checkLang } from './check';
import { textBrief, textPacket, textStatus, textWaves } from './work';

const SHOP = `module shop

entity Cart "Um carrinho." {
  states open | closed
  static open(id: string): Cart "Abre um carrinho."
  close() "Fecha o carrinho." {
    open -> closed
  }
}

usecase close_cart "Fecha um carrinho." {
  when "Quando o cliente termina."
  uses Cart.close
}

operator cart-operator "Opera carrinhos." {
  instructions "Feche carrinhos."
  can close_cart
}
`;

const irOf = (text: string) => {
  const r = checkLang(text, { file: 'shop/shop.agentic' });
  if (!r.ok) throw new Error('expected a valid module');
  return r.ir;
};
const deltaOf = (text: string) => {
  const r = checkLang(text, { file: 'shop/shop.agentic' });
  if (!r.ok) throw new Error('expected a valid module');
  return r.delta;
};

describe('textStatus and textWaves', () => {
  test('every item starts declared', () => {
    const items = textStatus(irOf(SHOP)).items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.baseState === 'declared')).toBe(true);
  });

  test('waves follow the dependencies', () => {
    expect(textWaves(irOf(SHOP))).toEqual([
      ['entity:Cart'],
      ['method:Cart.close'],
      ['usecase:close_cart'],
      ['operator:cart-operator'],
    ]);
  });

  test('without the use case and the operator only entity and method remain', () => {
    const entityOnly = SHOP.slice(0, SHOP.indexOf('usecase'));
    expect(textWaves(irOf(entityOnly))).toEqual([
      ['entity:Cart'],
      ['method:Cart.close'],
    ]);
  });
});

const ORDERS_FILE = 'examples/orders/orders.agentic';
const ordersDelta = () => {
  const r = checkLang(
    readFileSync(join(import.meta.dir, '../../..', ORDERS_FILE), 'utf8'),
    { file: ORDERS_FILE },
  );
  if (!r.ok) throw new Error('expected orders to be valid');
  return r.delta;
};
const ordersIr = () => {
  const r = checkLang(
    readFileSync(join(import.meta.dir, '../../..', ORDERS_FILE), 'utf8'),
    { file: ORDERS_FILE },
  );
  if (!r.ok) throw new Error('expected orders to be valid');
  return r.ir;
};

describe('textPacket and textBrief', () => {
  test('the packet of a method is declared and carries the verify command', () => {
    const ir = ordersIr();
    const packet = textPacket(ir, 'method:Order.cancel');
    const item = textStatus(ir).items.find((i) => i.id === 'method:Order.cancel')!;
    expect(packet).toContain('- State: declared (static: tests not run; never certifies done)');
    expect(packet).toContain(`verify --item method:Order.cancel --spec-hash ${item.specHash}`);
  });

  test('the brief says the file is any *.ts under the module and forbids the text', () => {
    const brief = textBrief(ordersIr(), 'method:Order.cancel', ordersDelta());
    expect(brief).toContain('May change: a `*.ts` file under `examples/orders` that declares `method:Order.cancel`');
    expect(brief).toContain('business language files (`*.agentic`)');
  });

  test('the brief of a method lists the examples of its rules, outside the specHash', () => {
    const ir = ordersIr();
    const brief = textBrief(ir, 'method:Order.cancel', ordersDelta());
    expect(brief).toContain('### Rule examples (sha256:');
    expect(brief).toContain(
      '- cancelamento-exige-motivo: given "um pedido pendente" when "ele é cancelado com motivo vazio" then "o cancelamento é rejeitado"',
    );
    const item = textStatus(ir).items.find((i) => i.id === 'method:Order.cancel')!;
    expect(brief).toContain(`--spec-hash ${item.specHash}`);
    expect(textPacket(ir, 'method:Order.cancel')).toContain(item.specHash);
  });

  test('the brief of an entity lists the class-level rules', () => {
    const delta = ordersDelta();
    const classRule = delta.entities![0]!.invariants[0];
    const brief = textBrief(ordersIr(), 'entity:Order', delta);
    expect(brief).toContain(`- ${classRule!.id}: given "`);
  });

  test('the entity brief does not list a method rule, nor the method brief a class rule', () => {
    const delta = ordersDelta();
    const methodRule = delta.entities![0]!.methods.find((m) => m.name === 'cancel')!.invariants![0]!;
    const classRule = delta.entities![0]!.invariants[0]!;
    expect(textBrief(ordersIr(), 'entity:Order', delta)).not.toContain(`- ${methodRule.id}:`);
    expect(textBrief(ordersIr(), 'method:Order.cancel', delta)).not.toContain(`- ${classRule.id}:`);
  });

  test('quotes and newlines in an example are escaped: one line per example', () => {
    const text = SHOP.replace(
      '    open -> closed\n',
      '    open -> closed\n    rule r1 "Regra."\n      example given "a \\"b\\"\\nc" when "x" then "y"\n',
    );
    const brief = textBrief(irOf(text), 'method:Cart.close', deltaOf(text));
    const lines = brief.split('\n').filter((l) => l.startsWith('- r1:'));
    expect(lines).toEqual(['- r1: given "a \\"b\\"\\nc" when "x" then "y"']);
  });

  test('an item without rules has no examples section', () => {
    const brief = textBrief(irOf(SHOP), 'method:Cart.close', deltaOf(SHOP));
    expect(brief).not.toContain('Rule examples');
  });

  test('an unknown item is state.item-not-found', () => {
    for (const fn of [textPacket, textBrief])
      try {
        fn(ordersIr(), 'method:Order.nope', ordersDelta());
        throw new Error('should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AgenticError);
        expect((error as AgenticError).code).toBe('state.item-not-found');
      }
  });

  test('renderBrief without textModulePath keeps the source path', () => {
    const packet = textPacket(ordersIr(), 'method:Order.cancel');
    const brief = renderBrief({ packet });
    expect(brief).not.toContain('business language files');
    expect(brief).toContain('May change: `');
  });

  test('textModulePath "." reads under `.`', () => {
    const packet = textPacket(ordersIr(), 'method:Order.cancel');
    expect(renderBrief({ packet, textModulePath: '.' })).toContain('under `.`');
  });

  test('texts at the Delta limit overflow the budget as lang.brief-invalid', () => {
    const big = `"${'x'.repeat(9000)}"`;
    const text = SHOP.replace('"Opera carrinhos."', big)
      .replace('"Feche carrinhos."', big)
      .replace('"Fecha um carrinho." {\n  when', `${big} {\n  when`);
    try {
      textBrief(irOf(text), 'operator:cart-operator', deltaOf(text));
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AgenticError);
      expect((error as AgenticError).code).toBe('lang.brief-invalid');
    }
  });
});
