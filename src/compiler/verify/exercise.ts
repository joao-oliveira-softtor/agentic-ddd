import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { findDecoratedClass, findMethod } from '../ast';
import type { IR } from '../ir';

export interface MutationRange {
  readonly file: string;
  readonly start: number;
  readonly end: number;
}

type Owner = { readonly source: string };

// `arquivo:linha` do IR; o arquivo é relativo à raiz.
function classOf(
  root: string,
  owner: Owner,
  method: (c: ts.ClassDeclaration) => ts.MethodDeclaration | null,
): MutationRange | null {
  const at = owner.source.lastIndexOf(':');
  const file = resolve(root, owner.source.slice(0, at));
  const sf = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const cls = findDecoratedClass(sf, Number(owner.source.slice(at + 1)));
  const body = cls && method(cls)?.body;
  return body ? { file, start: body.getStart(sf), end: body.getEnd() } : null;
}

const ranges = (found: (MutationRange | null)[]) => {
  const ok = found.filter((r): r is MutationRange => r !== null);
  return ok.length ? ok : null;
};

// Onde mutar o corpo que implementa a regra `id`; null se não há alvo.
export function mutationTargets(
  ir: IR,
  root: string,
  id: string,
): MutationRange[] | null {
  const method = (entity: IR['entities'][number], name: string) =>
    classOf(root, entity, (c) => findMethod(c, name));
  if (id.startsWith('method:')) {
    const entity = ir.entities.find((e) => e.methods.some((m) => m.id === id));
    const m = entity?.methods.find((x) => x.id === id);
    return entity && m ? ranges([method(entity, m.name)]) : null;
  }
  if (id.startsWith('usecase:')) {
    const u = ir.useCases.find((x) => x.id === id);
    return u
      ? ranges([classOf(root, u, (c) => findMethod(c, 'execute'))])
      : null;
  }
  if (!id.startsWith('invariant:')) return null;
  const entity = ir.entities.find((e) => e.invariants.some((i) => i.id === id));
  const inv = entity?.invariants.find((i) => i.id === id);
  if (entity && inv)
    return ranges(
      inv.on === null
        ? entity.methods.map((m) => method(entity, m.name))
        : entity.methods
            .filter((m) => m.id === inv.on)
            .map((m) => method(entity, m.name)),
    );
  const u = ir.useCases.find((x) => x.invariants?.some((i) => i.id === id));
  return u ? ranges([classOf(root, u, (c) => findMethod(c, 'execute'))]) : null;
}
