import {
  afterAll,
  beforeAll,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
// First: keywords.ts is in an import cycle that only resolves when entered from here.
import { main } from '../src/cli/main';
import { MOTIVO_PLACEHOLDER } from '../src/compiler/changes/proposal';
import { KEYWORDS } from '../src/compiler/lang/keywords';
import { tokenize } from '../src/compiler/lang/tokens';
import { parsePublishedLock } from '../src/compiler/published';
import { checkSnapshot } from '../src/compiler/snapshot';
import { catalogue } from '../src/mcp/skills';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';

const ROOT = resolve(import.meta.dir, '..');
const REFERENCE = await readFile(
  join(ROOT, 'skills/agentic-ddd/references/business-language.md'),
  'utf8',
);
const EXAMPLE =
  /## Example: a whole module file\n[^`]*(?:`[^`\n]+`[^`]*)*```\n([\s\S]*?)```/.exec(
    REFERENCE,
  )![1]!;

// The example an author learns the language from, taken through the whole path of a text module.
describe('the reference example of the business language', () => {
  let dir: string;
  // Errors and warnings; `generate` prints its warnings among the other lines.
  const run = async (command: string, ...rest: string[]) => {
    const err: string[] = [];
    const say = (...a: unknown[]) => void err.push(a.join(' '));
    spyOn(console, 'log').mockImplementation((...a) => {
      if (/^warning/.test(String(a[0]))) say(...a);
    });
    spyOn(console, 'warn').mockImplementation(say);
    spyOn(console, 'error').mockImplementation(say);
    try {
      const code = await main([command, ...rest]);
      return { code, err: err.join('\n') };
    } finally {
      mock.restore();
    }
  };
  const config = () => ['--config', join(dir, 'agentic.config.ts')];
  const ok = { code: 0, err: '' };

  beforeAll(async () => {
    await mkdir(join(ROOT, '.tmp'), { recursive: true });
    dir = await mkdtemp(join(ROOT, '.tmp', 'reference-'));
    await mkdir(join(dir, 'library'));
    await writeFile(join(dir, 'library/library.agentic'), EXAMPLE);
    await writeFile(
      join(dir, 'agentic.config.ts'),
      `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: 'library', path: 'library', text: 'library.agentic' }] });
`,
    );
    expect(await run('generate', ...config())).toEqual(ok);
    // Exits 1: the draft still has no reason.
    await run('compile', '--draft-change', 'library', ...config());
    const proposal = join(dir, 'changes/0001-library/proposal.md');
    const draft = await readFile(proposal, 'utf8');
    await writeFile(proposal, draft.replace(MOTIVO_PLACEHOLDER, 'First text.'));
    expect(await run('compile', ...config())).toEqual(ok);
  }, 60_000);

  afterAll(() => rm(dir, { recursive: true, force: true }));

  test('uses every keyword, and the reference names both spellings', () => {
    const lexed = tokenize(EXAMPLE);
    if (!lexed.ok) throw new Error(lexed.error.message);
    const names = new Set(lexed.tokens.map((t) => t.value));
    for (const [english, portuguese] of Object.values(KEYWORDS)) {
      expect(names).toContain(english!);
      expect(REFERENCE).toMatch(new RegExp(`\`[^\`\n]*${portuguese}`));
    }
  });

  test('compile saves which modules are in text: the MCP and a published lock teach the text', async () => {
    const generated = await readFile(
      join(dir, '.agents/skills/library-dev/SKILL.md'),
      'utf8',
    );
    expect(generated).toContain('`entity <Name> "<description>" { ... }`');
    const snap = await checkSnapshot(dir);
    if (!snap.ok) throw new Error(snap.reason);
    const out = join(dir, 'published.json');
    expect(
      await run('publish-lock', '--version', '1', '--out', out, '--root', dir),
    ).toEqual(ok);
    const published = parsePublishedLock(await readFile(out, 'utf8'), out);
    for (const { lock, rules, conventions } of [snap, published]) {
      expect(conventions.textModules).toEqual(['library']);
      expect(rules.find((r) => r.key === 'core/decorators')!.body).toStartWith(
        "- Entities, methods, events, use-cases and operators are written in the module's `.agentic` file",
      );
      const docs = catalogue({
        authoring: [],
        fullLock: lock,
        rules,
        skillAccess: 'all',
        conventions,
      });
      expect(
        docs.find((d) => d.uri === 'skill://library-dev/SKILL.md')!.content,
      ).toBe(generated);
    }
  }, CLI_TEST_TIMEOUT_MS);
});
