import { beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { findMethod } from '../ast';
import { analyzeProject } from '../compile';
import type { IR } from '../ir';
import { mutationTargets } from './exercise';

const ROOT = resolve(import.meta.dir, '../../..');
let ir: IR;
beforeAll(async () => {
  ir = (await analyzeProject({ configPath: join(ROOT, 'agentic.config.ts') }))
    .ir;
});

const texts = (id: string) =>
  (mutationTargets(ir, ROOT, id) ?? []).map((r) =>
    readFileSync(r.file, 'utf8').slice(r.start, r.end),
  );

describe('mutationTargets (orders)', () => {
  test('método: o corpo, chaves incluídas', () => {
    const [body, ...rest] = texts('method:Order.cancel');
    expect(rest).toEqual([]);
    expect(body?.startsWith('{')).toBe(true);
    expect(body).toContain('CANCELLATION_REASON_REQUIRED');
  });

  test('invariante de entidade sem método: um intervalo por método', () => {
    expect(texts('invariant:Order/ao-menos-um-item')).toHaveLength(3);
  });

  test('invariante de método: o corpo do método', () => {
    expect(texts('invariant:Order/cancelamento-exige-motivo')).toEqual(
      texts('method:Order.cancel'),
    );
  });

  test('use-case: o corpo de execute', () => {
    const [body] = texts('usecase:cancel_order');
    expect(body?.startsWith('{')).toBe(true);
    expect(body).toContain('ctx.publish(order.pullEvents())');
  });

  test.each(['operator:order-operator', 'valueobject:OrderItem', 'x:y'])(
    '%s não tem alvo',
    (id) => {
      expect(mutationTargets(ir, ROOT, id)).toBeNull();
    },
  );
});

describe('findMethod', () => {
  const parse = (code: string) => {
    const sf = ts.createSourceFile('a.ts', code, ts.ScriptTarget.Latest, true);
    return sf.statements.find(ts.isClassDeclaration) as ts.ClassDeclaration;
  };
  test('acha pelo nome; null se não existe', () => {
    const cls = parse('class A { m() {} }');
    expect(findMethod(cls, 'm')?.name.getText()).toBe('m');
    expect(findMethod(cls, 'x')).toBeNull();
  });
  test('com overloads devolve a implementação, não a primeira assinatura', () => {
    const cls = parse(
      'class A { m(a: string): void; m(a: number): void; m(a: unknown): void { return; } }',
    );
    expect(findMethod(cls, 'm')?.body?.getText()).toBe('{ return; }');
  });
});
