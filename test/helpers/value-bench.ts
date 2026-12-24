import { cp, readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sha256 } from '../../scripts/evals/isolation';
import {
  cliAdapter,
  type CampaignConfig,
  type CampaignPlace,
  type Means,
} from '../../scripts/evals/value-bench';
import type { Tools } from '../../scripts/evals/value-main';
import {
  hashOf,
  hashTree,
  readJson,
  writeJson,
} from '../../scripts/evals/value-evidence';
import type { Prompts } from '../../scripts/evals/value-prompts';
import { SAMPLE, temp, write } from './value-run';

/**
 * A campaign with everything real but the model (#397): in place of the CLI there is a program that runs its
 * prompt as a script, in the closed area and with the token, and prints what the CLI prints.
 */
/** New each time: a copy of the repository would have a written one. */
export const TOKEN = `sk-test-${crypto.randomUUID()}`;
const FAKE_CLI = `#!/bin/sh
[ "$1" = --version ] && { echo '1.0 (fake)'; exit; }
model=; for a; do [ "$before" = --model ] && model=$a; before=$a; done
mkdir -p src
out=$(sh -c "$a" 2>&1 | tail -c 2000 | tr -d '"\\\\' | tr '\\n' ' ')
n="{\\"input_tokens\\":1000,\\"output_tokens\\":1}"
echo "{\\"type\\":\\"system\\",\\"subtype\\":\\"init\\",\\"apiKeySource\\":\\"none\\",\\"model\\":\\"$model\\"}"
echo "{\\"type\\":\\"assistant\\",\\"message\\":{\\"id\\":\\"m1\\",\\"model\\":\\"$model\\",\\"usage\\":$n,\\"content\\":[{\\"type\\":\\"tool_use\\",\\"id\\":\\"t1\\",\\"name\\":\\"Bash\\",\\"input\\":{\\"command\\":\\"echo by $model\\"}}]}}"
echo "{\\"type\\":\\"result\\",\\"subtype\\":\\"success\\",\\"is_error\\":false,\\"result\\":\\"$out\\",\\"modelUsage\\":{\\"$model\\":{\\"inputTokens\\":1000,\\"cacheCreationInputTokens\\":0,\\"cacheReadInputTokens\\":0,\\"outputTokens\\":100}}}"
`;
const app = async (stage: string) =>
  write(
    'src/app.ts',
    await readFile(join(SAMPLE, stage, 'src/app.ts'), 'utf8'),
  ) + 'exit 0\n';
const [build, final] = [await app('build'), await app('final')];
const idle = 'exit 0\n';
const task = (name: string) =>
  write(
    `work/${name}.md`,
    'depends: none\ncheck: grep -q createApp src/app.ts',
  );
const text =
  write(
    'src/system/domain.agentic',
    'module system\n\nvalue Fee "What a stay costs." { amount: number }',
  ) + idle;
const tested = write(
  'src/fee.test.ts',
  `import { covers } from '@agentic-ddd/testing';
import { test } from 'bun:test';
test(covers(['valueobject:Fee'], 'a fee'), () => {});`,
);
const redo = `echo valueobject:Fee > work/redo.txt; ${idle}`;
/** Every team ends with the reference; in P and F it is Haiku who writes it. */
const alone = {
  build: { prepare: build, secondLook: idle },
  change: { prepare: final, secondLook: idle },
};
export const SCRIPTS: Prompts = {
  S: alone,
  H: alone,
  P: {
    build: { prepare: task('01-build') + idle, work: build, secondLook: idle },
    change: {
      prepare: task('02-change') + idle,
      work: final,
      secondLook: idle,
    },
  },
  F: {
    build: {
      prepare: text,
      correct: idle,
      work: tested + build,
      secondLook: idle,
    },
    change: { prepare: redo, correct: idle, work: final, secondLook: idle },
  },
};

export interface RealBench {
  folder: string;
  config: Extract<CampaignConfig, { kind: 'pilot' }>;
  place: CampaignPlace;
  /** The arguments of `open`, and what the commands work with. */
  open: string[];
  tools: Tools;
}
const git = (cwd: string, ...args: string[]) => {
  const run = Bun.spawnSync(['git', '-C', cwd, ...args]);
  if (run.exitCode !== 0) throw Error(run.stderr.toString());
  return run.stdout.toString().trim();
};
export async function realBench(prompts = SCRIPTS): Promise<RealBench> {
  const root = await temp('bench');
  const repository = join(root, 'repository');
  const checkout = resolve(import.meta.dir, '../..');
  git(root, 'clone', '--quiet', '--shared', checkout, repository);
  await symlink(
    join(checkout, 'node_modules'),
    join(repository, 'node_modules'),
  );
  const sealed = join(root, 'sealed');
  for (const name of ['p1', 'p2'])
    await cp(SAMPLE, join(sealed, name, 'one'), { recursive: true });
  // The second project has one rule less, as the sealed ones differ.
  const cases = join(sealed, 'p2/one/cases.json');
  const rules = (await readJson(cases)) as { id: string }[];
  await writeJson(
    cases,
    rules.filter(({ id }) => id !== 'R2'),
  );
  const signed = await hashTree(sealed);
  const place = {
    repository,
    sealed,
    work: join(root, 'work'),
    cli: join(root, 'claude'),
    token: join(root, 'token'),
  };
  await writeFile(place.cli, FAKE_CLI, { mode: 0o755 });
  await writeFile(place.token, TOKEN, { mode: 0o600 });
  const folder = join(root, 'campaign');
  const path = join(repository, 'pilot.json');
  const config: RealBench['config'] = {
    kind: 'pilot',
    authorization: { by: 'a test', date: '2026-12-22', budgetUsd: 60 },
    lossesPerArm: 2,
    frameworkCommit: git(repository, 'rev-parse', 'HEAD'),
    cli: { version: '1.0 (fake)', sha256: sha256(FAKE_CLI) },
    promptsSha256: hashOf(prompts),
    pricingSha256: sha256(await readFile(join(checkout, 'evals/pricing.json'))),
    projects: [{ name: 'p1', version: 'one' }],
    practice: true,
    sonnetAlone: false,
  };
  await writeJson(path, config);
  git(repository, 'add', 'pilot.json');
  const author = ['-c', 'user.name=test', '-c', 'user.email=test@example.com'];
  git(repository, ...author, 'commit', '--quiet', '--message', 'the pilot');
  return {
    folder,
    place,
    config,
    open: Object.entries({
      campaign: folder,
      config: path,
      sealed,
      work: place.work,
      cli: place.cli,
      token: place.token,
    }).flatMap(([name, value]) => [`--${name}`, value]),
    tools: {
      repository,
      means: async (cli, token): Promise<Means> => ({
        adapter: cliAdapter(cli, token),
        prompts,
        sealed: signed,
      }),
      sealed: () => Promise.resolve(signed),
    },
  };
}
