import { renderBrief } from '../briefs';
import type { Delta } from '../delta/schema';
import { AgenticError, type IR } from '../ir';
import { renderPacket } from '../packet';
import { itemSpecification } from '../item-spec';
import { evaluateStatus, waves, type ProjectStatus } from '../state';

/** Estado de uma IR vinda do texto: nada implementado, sem propostas, lock nem testes. */
export function textStatus(ir: IR): ProjectStatus {
  return evaluateStatus({
    ir,
    implemented: new Map(),
    proposals: [],
    lock: null,
    evidence: { cases: [], exitCode: 0 },
    mode: 'static',
  });
}

export function textWaves(ir: IR): string[][] {
  return waves(textStatus(ir)).waves;
}

export function textPacket(ir: IR, id: string): string {
  const item = textStatus(ir).items.find((i) => i.id === id);
  if (!item)
    throw new AgenticError('state.item-not-found', `work item ${id} not found`);
  return renderPacket(item, itemSpecification(ir, item, []), 'agentic.config.ts');
}

type Rules = NonNullable<Delta['entities']>[number]['invariants'];

/** The rules of an item: the class-level ones for the entity, its own for a method; none for other items. */
function rulesOf(delta: Delta, id: string): Rules {
  return (delta.entities ?? []).flatMap((e) => [
    ...(id === `entity:${e.name}` ? e.invariants : []),
    ...e.methods.flatMap((m) =>
      id === `method:${e.name}.${m.name}` ? (m.invariants ?? []) : [],
    ),
  ]);
}

/** One line per example of the item's rules, in declaration order (empty when the item has none). */
function exampleLines(delta: Delta, id: string): string[] {
  return rulesOf(delta, id).flatMap((r) =>
    r.examples.map(
      (e) =>
        `- ${r.id}: given ${JSON.stringify(e.given)} when ${JSON.stringify(e.when)} then ${JSON.stringify(e.then)}`,
    ),
  );
}

export function textBrief(ir: IR, id: string, delta: Delta): string {
  try {
    const lines = exampleLines(delta, id);
    return renderBrief({
      packet: textPacket(ir, id),
      textModulePath: ir.modules[0]!.path,
      extras: lines.length
        ? [{ title: 'Rule examples', content: lines.join('\n') }]
        : [],
    });
  } catch (error) {
    if (error instanceof AgenticError) throw error;
    throw new AgenticError('lang.brief-invalid', (error as Error).message);
  }
}
