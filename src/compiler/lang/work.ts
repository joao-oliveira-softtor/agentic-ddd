import { renderBrief } from '../briefs';
import { AgenticError, type IR } from '../ir';
import { renderPacket } from '../packet';
import { itemSpecification } from '../item-spec';
import { evaluateStatus, waves, type ProjectStatus } from '../state';
import type { Written } from './parse';
import { writtenItem } from './written';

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

export function textPacket(ir: IR, id: string, written: Written): string {
  const item = textStatus(ir).items.find((i) => i.id === id);
  if (!item)
    throw new AgenticError('state.item-not-found', `work item ${id} not found`);
  return renderPacket(
    item,
    itemSpecification(ir, item, []),
    'agentic.config.ts',
    writtenItem(written, ir, id),
  );
}

export function textBrief(ir: IR, id: string, written: Written): string {
  try {
    return renderBrief({
      packet: textPacket(ir, id, written),
      textModulePath: ir.modules[0]!.path,
    });
  } catch (error) {
    if (error instanceof AgenticError) throw error;
    throw new AgenticError('lang.brief-invalid', (error as Error).message);
  }
}
