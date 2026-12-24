import { stableStringify } from './canonical';
import { DEFAULT_CONVENTIONS } from './conventions';
import { isClassScopeItem } from './graph';
import { AgenticError, formatCoded } from './ir';
import {
  additionObligations,
  itemSpecification,
  type ItemSpecification,
} from './item-spec';
import { langErrors } from './lang/drift';
import type { Written } from './lang/parse';
import { declaresData, writtenItem } from './lang/written';
import { collectStatus, stateContext, type StateContext } from './project-state';
import type { WorkItemStatus } from './state';

export { isClassScopeItem };

export interface PacketOptions {
  readonly configPath: string;
  readonly item: string;
  /** @deprecated No effect: packet never runs tests. */
  readonly static?: boolean;
  /** Called with each part of the code that could not be compared with the module's text. */
  readonly onWarning?: (warning: string) => void;
}

export const shellQuote = (value: string): string =>
  /^[a-zA-Z0-9_./:-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", "'\\''")}'`;

const DATA_NOTE =
  '`data` is what the entity holds. The code has it as one type, `<Entity>Data`, with the current `state` when the entity has states; read it in `this.#data` and replace it whole. No code checks `min`, `integer` or `values` of a `data` field when it runs: a rule does. The constructor checks no rule either: it only rebuilds an entity that already exists, and a new one is created by a `static` method.';

/** Each entity whole only in the first method that carries it: with many methods of one entity, the packet would be mostly copies. */
function entitiesOnce({ declaration, contracts }: ItemSpecification): {
  declaration: unknown;
  contracts: unknown[];
} {
  const shown = new Map<string, string>();
  const once = (value: unknown): unknown => {
    const { id, entity } = value as { id: string; entity?: { id: string } };
    if (entity === undefined) return value;
    const first = shown.get(entity.id);
    if (first === undefined) shown.set(entity.id, id);
    return first === undefined
      ? value
      : { ...(value as object), entity: `${entity.id}, as in ${first}` };
  };
  return { declaration: once(declaration), contracts: contracts.map(once) };
}

export function renderPacket(
  item: WorkItemStatus,
  specification: ItemSpecification,
  configPath: string,
  /** The item in the business language, when its module has `text`: context, never part of the `specHash`. */
  text?: string,
): string {
  const state = `${item.baseState} (static: tests not run; never certifies done)`;
  return [
    '# Identification',
    '',
    `- ID: \`${item.id}\``,
    `- Layer: ${item.layer}`,
    `- Module: ${item.module}`,
    `- source: \`${item.source}\``,
    `- State: ${state}`,
    `- specHash: \`${item.specHash}\``,
    `- Dependencies: ${item.dependsOn.map((id) => `\`${id}\``).join(', ') || '—'}`,
    '',
    '## Specification',
    '',
    'Declaration, construction rules and referenced contracts:',
    '',
    '```json',
    // Without `text` the packet stays as it was, byte for byte (#414).
    stableStringify(
      text === undefined
        ? {
            declaration: specification.declaration,
            contracts: specification.contracts,
          }
        : entitiesOnce(specification),
    ).trimEnd(),
    '```',
    '',
    '## Test obligations',
    '',
    ...specification.obligations.map(
      (id) => `- \`${id}\` — test with \`covers\`.`,
    ),
    ...specification.criteria.flatMap((c) => [
      '',
      `### ${c.obligation}`,
      '',
      `Given: ${c.given}`,
      `When: ${c.when}`,
      `Then: ${c.then}`,
    ]),
    '',
    '## Executor rules',
    '',
    isClassScopeItem(item.id)
      ? "- Change only the bodies and #private members of this item's class (same number of lines) and test files. Do not change extends/implements or the public signature."
      : "- Change only this item's body and test files.",
    '- Do not change decorators, declarations, proposals or generated files.',
    '- Do not implement other items. Preserve the contracts and invariant IDs.',
    '',
    '## Verification command',
    '',
    '```bash',
    `bun run agentic verify --item ${shellQuote(item.id)} --spec-hash ${item.specHash} --config ${shellQuote(configPath)} --json`,
    '```',
    '',
    ...(text === undefined
      ? []
      : [
          '## Business text',
          '',
          'The item as its `.agentic` file says it now, then, for a method, the `data` of its entity, then the methods it `uses`, the ports it `needs` and the `value` types all of them cite; the `specHash` does not cover this section. The rules are in the written order, which is the order of the checks. Where an acceptance criterion differs from this text, the text is right.',
          '',
          ...(declaresData(text) ? [DATA_NOTE, ''] : []),
          '```text',
          text,
          '```',
          '',
        ]),
  ].join('\n');
}

/** What the texts of `modules` say, for `renderPacket`; refuses a text that is invalid or differs from the code, since the packet would contradict itself. */
export async function writtenOf(
  { project: { config, ir } }: StateContext,
  modules: ReadonlySet<string>,
  onWarning?: (warning: string) => void,
): Promise<Written> {
  const { errors, written, warnings } = await langErrors(
    config.root,
    config.modules.filter((m) => modules.has(m.name)),
    ir,
    config.conventions ?? DEFAULT_CONVENTIONS,
  );
  if (errors.length > 0)
    throw new AgenticError(
      'state.domain-invalid',
      `the business language text cannot give a packet:\n${errors.map((e) => `${e.source}: ${formatCoded(e)}`).join('\n')}`,
    );
  for (const warning of warnings) onWarning?.(warning);
  return written;
}

export async function packet(options: PacketOptions): Promise<string> {
  const context = await stateContext(options.configPath);
  const item = (await collectStatus(context, true)).items.find(
    (i) => i.id === options.item,
  );
  if (!item)
    throw new AgenticError(
      'state.item-not-found',
      `work item ${options.item} not found`,
    );
  return renderPacket(
    item,
    itemSpecification(
      context.project.ir,
      item,
      context.proposals,
      additionObligations(
        context.project.ir,
        context.lock,
        context.proposals,
      ),
    ),
    options.configPath,
    writtenItem(
      await writtenOf(context, new Set([item.module]), options.onWarning),
      context.project.ir,
      item.id,
    ),
  );
}
