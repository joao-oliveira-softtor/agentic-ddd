import { describe, expect, test } from 'bun:test';
import { checkLang } from './check';
import { textStatus, textWaves } from './work';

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
