import type { IR } from '../ir';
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
