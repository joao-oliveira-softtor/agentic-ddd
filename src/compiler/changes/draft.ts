import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ResolvedConfig } from '../config';
import { collectExamples } from '../delta/render';
import type { Delta as TextDelta } from '../delta/schema';
import { EMPTY_IR, semanticDiff, type DiffItem } from '../diff';
import { AgenticError, type IR } from '../ir';
import type { DomainLock } from '../lock';
import {
  nextChangeId,
  parseProposal,
  renderDraft,
  KEBAB,
  type AcceptanceCriterion,
  type Proposal,
} from './proposal';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** One criterion per example of each rule (`invariant:`) added or modified in a module with text. */
export function criteriaFromExamples(
  items: readonly DiffItem[],
  texts: ReadonlyMap<string, TextDelta>,
): AcceptanceCriterion[] {
  const criteria: AcceptanceCriterion[] = [];
  const counts = new Map<string, number>();
  const used = new Set<string>();
  for (const [module, delta] of texts) {
    const wanted = new Set(
      items
        .filter((i) => i.module === module && i.kind !== 'removed')
        .map((i) => i.id),
    );
    for (const example of collectExamples(delta)) {
      if (!wanted.has(example.invariant)) continue;
      const n = (counts.get(example.invariant) ?? 0) + 1;
      counts.set(example.invariant, n);
      const [entity, rule] = example.invariant
        .slice('invariant:'.length)
        .split('/');
      const named = `${entity!.toLowerCase()}-${rule}-${n}`;
      // An id outside kebab-case, or already used (entities that differ only in case), becomes criterion-<k>.
      const id =
        KEBAB.test(named) && !used.has(named)
          ? named
          : `criterion-${criteria.length + 1}`;
      used.add(id);
      criteria.push({
        id,
        covers: [example.invariant],
        given: example.given,
        when: example.when,
        // eslint-disable-next-line unicorn/no-thenable
        then: example.then,
        manual: false,
      });
    }
  }
  return criteria;
}

function parseValidDraft(raw: string, dirName: string, path: string): Proposal {
  const parsed = parseProposal(raw, dirName, path, false);
  if (parsed.proposal === null || parsed.errors.length > 0)
    throw new AgenticError(
      parsed.errors[0]?.code ?? 'proposal.frontmatter-invalid',
      `--draft-change: the draft is invalid: ${parsed.errors.map((e) => e.message).join('; ')}`,
    );
  return parsed.proposal;
}

export async function writeDraft(
  config: ResolvedConfig,
  ir: IR,
  lock: DomainLock | null,
  proposals: readonly Proposal[],
  slug: string,
  texts: ReadonlyMap<string, TextDelta> = new Map(),
): Promise<{ path: string; proposal: Proposal }> {
  if (!SLUG.test(slug))
    throw new AgenticError(
      'proposal.slug-invalid',
      `--draft-change: the slug "${slug}" must be kebab-case`,
    );
  if (proposals.some((p) => !p.archived)) {
    throw new AgenticError(
      'proposal.open-exists',
      `an open proposal already exists in ${config.changesDir}/; apply or remove it before creating another`,
    );
  }
  const required = semanticDiff(lock?.ir ?? EMPTY_IR, ir).filter(
    (item) => item.classification !== 'docs',
  );
  if (required.length === 0)
    throw new AgenticError(
      'proposal.draft-no-change',
      'there is no domain change to propose',
    );
  const id = nextChangeId(proposals);
  const pick = (kind: string): string[] =>
    required.filter((item) => item.kind === kind).map((item) => item.id);
  const raw = renderDraft({
    id,
    slug,
    delta: {
      added: pick('added'),
      modified: pick('modified'),
      removed: pick('removed'),
    },
    acceptance: criteriaFromExamples(required, texts),
  });
  const dirName = `${id}-${slug}`;
  const path = `${config.changesDir}/${dirName}/proposal.md`;
  const proposal = parseValidDraft(raw, dirName, path);
  await mkdir(join(config.outRoot, config.changesDir, dirName), {
    recursive: true,
  });
  await writeFile(join(config.outRoot, path), raw);
  return { path, proposal };
}
