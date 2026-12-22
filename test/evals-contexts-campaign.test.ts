import { expect, test as bunTest } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { campaignSchema, main } from '../scripts/evals/aggregate';
import { createScriptedAdapter } from '../scripts/evals/adapters/scripted';
import {
  BIBLIOTECA_ARMS,
  BIBLIOTECA_READING,
} from '../scripts/evals/biblioteca-reading';
import {
  available,
  emptyUsage,
  manifestSchema,
  type AdapterRequest,
  type EvalAdapter,
  type EvalReport,
  type RunManifest,
  type Usage,
} from '../scripts/evals/contracts';
import { runEvaluation } from '../scripts/evals/run';
import { SOLUTIONS } from '../scripts/evals/solutions/biblioteca';
import {
  completeItem,
  type Solution,
} from '../scripts/evals/solutions/matriculas';
import { TUTORIALS } from '../scripts/evals/tutorials';
import { frozenSource } from './helpers/evals';
import { ownerWords } from './helpers/owner-words';

/**
 * The campaign files of cycle 24: text, manifests, index and runbook against the reading constants,
 * and an offline rehearsal of one real manifest per arm (adapter `scripted`, no authentication,
 * `sourceRef` HEAD) up to the reading. No inference.
 */
const insideVerify = process.env.AGENTIC_DDD_VERIFY === '1';
const test = (name: string, body: () => Promise<void>, timeoutMs = 120000) =>
  bunTest.skipIf(insideVerify)(name, body, timeoutMs);
/** The runbook is bash, and the rehearsal needs bubblewrap. */
const linuxTest = (
  name: string,
  body: () => Promise<void>,
  timeoutMs = 120000,
) =>
  bunTest.skipIf(insideVerify || process.platform === 'win32')(
    name,
    body,
    timeoutMs,
  );

const ROOT = resolve(import.meta.dir, '..');
const CAMPAIGN = 'evals/campaigns/cycle-24-contexts';
const DIR = join(ROOT, CAMPAIGN);
const PLACEHOLDER = 'set-at-authorization';
const BUDGET = 'US$ 10';
const ARMS = {
  haiku: { model: 'claude-haiku-5-5', effort: undefined, label: 'Haiku' },
  sonnet: { model: 'claude-sonnet-5-5', effort: 'medium', label: 'Sonnet' },
} as const;
type Arm = keyof typeof ARMS;
const REPETITIONS = BIBLIOTECA_READING.plannedRuns;
const SLOTS = Array.from({ length: REPETITIONS }, (_, n) =>
  (['haiku', 'sonnet'] as const).map((arm) => ({
    id: `${arm}-r${n + 1}`,
    arm,
    repetition: n + 1,
  })),
).flat();
const ITEM_IDS = TUTORIALS.biblioteca.items.map((i) => i.id);
const DESK = 'usecase:emprestar_no_balcao';
const DELIVERY = 'usecase:emprestar_para_entrega';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const read = (path: string) => readFile(join(DIR, path), 'utf8');

/** The manifest the text describes, for one arm; only `sourceRef` changes at the authorization. */
function expectedManifest(arm: Arm, sourceRef: string): RunManifest {
  const { model, effort } = ARMS[arm];
  return {
    schemaVersion: 1,
    sourceRef,
    skillDatasets: [],
    benchmark: 'biblioteca',
    configurations: [
      {
        id: BIBLIOTECA_ARMS[arm],
        adapter: 'claude-cli',
        authentication: 'oauth-token',
        promptMode: 'brief',
        model,
        parameters: effort ? { reasoningEffort: effort } : {},
      },
    ],
    budget: {
      maxInvocations: 14,
      skillTimeoutMs: 120000,
      implementationTimeoutMs: 600000,
      totalTimeoutMs: 12000000,
      maxCorrectionsPerItem: 1,
      repetitions: 1,
      concurrency: 1,
    },
  };
}

/** Every value of the numbers table, from the constants and the manifest budget. */
function expectedNumbers(): Record<string, string> {
  const { budget } = expectedManifest('haiku', PLACEHOLDER);
  const perRun = ITEM_IDS.length * (1 + budget.maxCorrectionsPerItem);
  expect(budget.maxInvocations).toBe(perRun);
  return {
    'Repetitions per configuration': String(REPETITIONS),
    'Calls per run': String(perRun),
    'Calls per arm': String(perRun * REPETITIONS),
    'Calls in total': String(perRun * REPETITIONS * 2),
    maxCorrectionsPerItem: String(budget.maxCorrectionsPerItem),
    implementationTimeoutMs: String(budget.implementationTimeoutMs),
    skillTimeoutMs: String(budget.skillTimeoutMs),
    totalTimeoutMs: String(budget.totalTimeoutMs),
    ...Object.fromEntries(
      Object.entries(BIBLIOTECA_READING.thresholds).map(([name, t]) => [
        name,
        `${t.op === 'max' ? 'at most' : 'at least'} ${t.value}`,
      ]),
    ),
    Budget: BUDGET,
  };
}

/** The rows of the table under `heading`, without header and ruler; backticks dropped. */
function rows(text: string, heading: string): string[][] {
  const section = text.slice(text.indexOf(heading)).split('\n## ')[0]!;
  return section
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim().replaceAll('`', '')),
    );
}

interface CampaignFiles {
  text: string;
  runbook: string;
  index: string;
  manifests: string[];
}
const committed = async (dir = DIR): Promise<CampaignFiles> => {
  const at = (path: string) => readFile(join(dir, path), 'utf8');
  return {
    text: await at('PREREGISTRATION.md'),
    runbook: await at('RUNBOOK.md'),
    index: await at('index.json'),
    manifests: await Promise.all(
      SLOTS.map((s) => at(`manifests/${s.id}.json`)),
    ),
  };
};

/**
 * Throws on any divergence. Two complete states are accepted: `PROPOSED` (placeholder, nothing
 * signed) and `SIGNED` (one full commit SHA, every number signed).
 */
function checkCampaign({ text, runbook, index, manifests }: CampaignFiles) {
  const refs = new Set(
    manifests.map((m) => manifestSchema.parse(JSON.parse(m)).sourceRef),
  );
  expect(refs.size).toBe(1);
  const [sourceRef] = [...refs] as [string];
  const signed = sourceRef !== PLACEHOLDER;
  expect(sourceRef).toMatch(
    signed ? /^[0-9a-f]{40}$/ : new RegExp(`^${PLACEHOLDER}$`),
  );
  expect(text).toContain(`\`${sourceRef}\` in the eight manifests`);
  expect(text).toMatch(signed ? /^Status: SIGNED/m : /^Status: PROPOSED/m);
  expect(text.includes(PLACEHOLDER)).toBe(!signed);

  const parsed = campaignSchema.parse(JSON.parse(index));
  expect(parsed.id).toBe('cycle-24-contexts');
  expect(parsed.repetitionsPerConfiguration).toBe(REPETITIONS);
  expect(parsed.runs).toEqual(
    SLOTS.map((slot, i) => ({
      id: slot.id,
      configuration: BIBLIOTECA_ARMS[slot.arm],
      repetition: slot.repetition,
      plannedCases: 0,
      manifest: {
        path: `manifests/${slot.id}.json`,
        sha256: sha(manifests[i]!),
      },
      result: { status: 'not_run', reason: 'not_executed_yet' },
    })),
  );
  SLOTS.forEach((slot, i) =>
    expect(JSON.parse(manifests[i]!)).toEqual(
      expectedManifest(slot.arm, sourceRef),
    ),
  );

  const numbers = rows(text, '## 2. Numbers');
  expect(Object.fromEntries(numbers.map((r) => [r[0], r[1]]))).toEqual(
    expectedNumbers(),
  );
  expect(numbers).toHaveLength(Object.keys(expectedNumbers()).length);
  for (const row of numbers) expect(row[4] !== '').toBe(signed);
  // A signed text must not still say that something waits for the owner.
  expect(
    /nothing in this file is signed|None of these is signed|Needs the owner's acceptance/.test(
      text,
    ),
  ).toBe(!signed);

  const arms = rows(text, '## 1. Question').filter((r) => r.length === 5);
  expect(arms.map((r) => r.slice(0, 4))).toEqual(
    (['haiku', 'sonnet'] as const).map((arm) => [
      ARMS[arm].label,
      BIBLIOTECA_ARMS[arm],
      ARMS[arm].model,
      ARMS[arm].effort ?? 'none',
    ]),
  );
  const items = [...text.matchAll(/^\| `\w+` \| (.+) \| [^|]+ \|$/gm)].flatMap(
    (m) =>
      [...m[1]!.matchAll(/`((?:entity|method|usecase):[^`]+)`/g)].map(
        (i) => i[1]!,
      ),
  );
  expect(items.sort()).toEqual([...ITEM_IDS].sort());
  expect(text).toContain(
    `at most ${ITEM_IDS.length * REPETITIONS * 2} accepted submissions`,
  );
  expect(text).toContain(SLOTS.map((s) => `\`${s.id}\``).join(', '));

  expect([...runbook.matchAll(/^slot (\S+)$/gm)].map((m) => m[1])).toEqual(
    SLOTS.map((s) => s.id),
  );
  expect(runbook).toContain(`\`invocations\` is at most 14`);
  expect(runbook).toContain(`above ${BUDGET} in`);
}

test('campaign files: text, manifests, index, runbook and reading constants agree', async () => {
  const files = await committed();
  checkCampaign(files);
  for (const path of new Set(
    files.runbook.match(/\b(evals|scripts|test)\/[\w./-]+\.(ts|json|md)\b/g),
  ))
    expect(await Bun.file(join(ROOT, path)).exists()).toBe(true);
});

/** A manifest edit with its index hash recomputed: only the value itself can be caught. */
function editManifest(
  files: CampaignFiles,
  slot: number,
  from: string | RegExp,
  to: string,
): CampaignFiles {
  const manifests = files.manifests.with(
    slot,
    files.manifests[slot]!.replace(from, to),
  );
  return {
    ...files,
    manifests,
    index: files.index.replaceAll(
      sha(files.manifests[slot]!),
      sha(manifests[slot]!),
    ),
  };
}
const editText =
  (key: 'text' | 'runbook' | 'index', from: string | RegExp, to: string) =>
  (f: CampaignFiles) => ({ ...f, [key]: f[key].replace(from, to) });

const DIVERGENCES: Record<string, (f: CampaignFiles) => CampaignFiles> = {
  threshold: editText('text', 'at most 2 |', 'at most 3 |'),
  'desk threshold': editText('text', 'at most 0 |', 'at most 1 |'),
  minimum: editText('text', 'at least 18 |', 'at least 17 |'),
  'cost ratio': editText('text', 'at most 0.5 |', 'at most 0.6 |'),
  'calls in total': editText('text', '| 112 |', '| 111 |'),
  timeout: editText('text', '| 12000000 |', '| 1200000 |'),
  budget: editText('text', '| US$ 10 |', '| US$ 12 |'),
  'extra row': editText(
    'text',
    /(\| Budget \|.*\n)/,
    '$1| Other | 1 | | | |\n',
  ),
  'arm model': editText(
    'text',
    '`claude-haiku-5-5` | none',
    '`claude-haiku-4-5` | none',
  ),
  'arm effort': editText('text', '| `medium` |', '| `high` |'),
  'item id': editText('text', '`entity:Socio`', '`entity:Membro`'),
  'submission count': editText('text', 'at most 56 accepted', 'at most 48'),
  'run order': editText('text', '`haiku-r2`, `sonnet-r2`', '`sonnet-r2`'),
  'slot order': editText('runbook', /^slot sonnet-r1\n/m, ''),
  'runbook budget': editText('runbook', 'above US$ 10 in', 'above US$ 5 in'),
  'index hash': editText('index', /"sha256": "./, '"sha256": "_'),
  'index repetitions': editText(
    'index',
    '"repetitionsPerConfiguration": 4',
    '"repetitionsPerConfiguration": 3',
  ),
  // Toggled, so they diverge in the proposed state and in the signed one.
  'one signature cell': (f) => ({
    ...f,
    text: f.text.replace(
      /\| manager \| ?([^|\n]*)\|$/m,
      (_, cell: string) => `| manager | ${cell.trim() ? '' : 'today '}|`,
    ),
  }),
  status: (f) => ({
    ...f,
    text: f.text.replace(/^Status: (PROPOSED|SIGNED)/m, (_, state: string) =>
      state === 'PROPOSED' ? 'Status: SIGNED' : 'Status: PROPOSED',
    ),
  }),
  'manifest budget': (f) =>
    editManifest(f, 3, '"maxInvocations": 14', '"maxInvocations": 15'),
  'manifest model': (f) =>
    editManifest(f, 1, 'claude-sonnet-5-5', 'claude-sonnet-4-5'),
  'manifest mode': (f) => editManifest(f, 0, '"brief"', '"bare"'),
  'mixed sourceRef': (f) =>
    editManifest(
      f,
      7,
      /"sourceRef": "[^"]+"/,
      `"sourceRef": "${'b'.repeat(40)}"`,
    ),
};

function refusesEachDivergence(files: CampaignFiles) {
  for (const [kind, diverge] of Object.entries(DIVERGENCES)) {
    const changed = diverge(files);
    expect([kind, Bun.deepEquals(changed, files)]).toEqual([kind, false]);
    expect(() => checkCampaign(changed), kind).toThrow();
  }
}

test('campaign files: each kind of divergence is refused', async () => {
  refusesEachDivergence(await committed());
});

/** As section 8 of the pre-registration describes it. */
async function frozenHash(path: string) {
  const full = join(ROOT, path);
  const names = path.endsWith('.ts')
    ? ['']
    : [...new Bun.Glob('**/*').scanSync({ cwd: full, dot: true })]
        .map((f) => f.replaceAll('\\', '/'))
        .sort();
  const hash = createHash('sha256');
  for (const name of names) {
    const content = await readFile(name ? join(full, name) : full, 'utf8');
    hash.update(
      `${name || basename(path)}\0${content.replaceAll('\r\n', '\n')}\0`,
    );
  }
  return hash.digest('hex');
}

test('frozen inputs: the skeleton, the solutions and the judge have the recorded hashes', async () => {
  const recorded = rows(await read('PREREGISTRATION.md'), '## 8. Frozen');
  const paths = [
    'skills/agentic-ddd/assets/biblioteca',
    'scripts/evals/solutions/biblioteca.ts',
    'evals/implementation/biblioteca/reference',
  ];
  expect(recorded.map((r) => [r[1], r[2]])).toEqual(
    await Promise.all(paths.map(async (p) => [p, await frozenHash(p)])),
  );
});

/** The bash blocks of one runbook section, as the operator pastes them. */
const blocks = async (heading: string) => {
  const text = await read('RUNBOOK.md');
  const section = text.slice(text.indexOf(heading)).split(/\n##+ /)[0]!;
  return [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]!);
};
const bash = (script: string, env: Record<string, string>, cwd = ROOT) => {
  const done = Bun.spawnSync(['bash', '-c', script], {
    cwd,
    env: { ...process.env, ...env },
  });
  return {
    code: done.exitCode,
    out: done.stdout.toString(),
    err: done.stderr.toString(),
  };
};
const inTemp = async (body: (dir: string) => Promise<void>) => {
  const dir = await mkdtemp(join(tmpdir(), 'eval-contexts-'));
  try {
    await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

linuxTest(
  'runbook: the authorization commands, on a copy, reach the signed state',
  () =>
    inTemp(async (dir) => {
      await cp(DIR, join(dir, CAMPAIGN), { recursive: true });
      const [edit, hashes] = (await blocks('## 1. Authorization PR')) as [
        string,
        string,
      ];
      const ref = 'a'.repeat(40);
      expect(edit).toContain('SHA=$(git rev-parse HEAD)');
      const script = `${edit.replace('$(git rev-parse HEAD)', ref)}\n${hashes}`;
      expect(bash(script, {}, dir).code).toBe(0);
      const files = await committed(join(dir, CAMPAIGN));
      for (const m of files.manifests)
        expect(JSON.parse(m).sourceRef).toBe(ref);
      // The two edits the runbook leaves to a person.
      const text = files.text
        .replace(/^Status: PROPOSED.*$/m, 'Status: SIGNED by the owner.')
        .replace('None of these is signed. ', '')
        .replaceAll(
          "Needs the owner's acceptance for this campaign",
          'Accepted by the owner on <date>',
        )
        .replaceAll('| manager | |', '| manager | #340 |');
      checkCampaign({ ...files, text });
      refusesEachDivergence({ ...files, text });
      for (const left of [
        'None of these is signed.',
        'nothing in this file is signed',
        "Needs the owner's acceptance",
      ])
        expect(() =>
          checkCampaign({ ...files, text: `${text}\n${left}\n` }),
        ).toThrow();
    }),
);

linuxTest('runbook: the incident commands, as written', () =>
  inTemp(async (run) => {
    const [save, record] = (await blocks('### Outside incident')) as [
      string,
      string,
    ];
    await cp(join(DIR, 'index.json'), join(run, 'index.json'));
    const incident = (id: string) =>
      bash(
        `${save.replace(/^ID=.*$/m, `ID=${id}`)}\n${record.replace(/^WHAT=.*$/m, "WHAT='no memory'")}`,
        { RUN: run },
      );
    const refused = incident('haiku-r9');
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain('no slot "haiku-r9"');
    expect(incident('sonnet-r2').code).toBe(0);
    const { incidents } = campaignSchema.parse(
      JSON.parse(await readFile(join(run, 'index.json'), 'utf8')),
    );
    expect(incidents!.map((i) => i.run)).toEqual(['sonnet-r2']);
  }),
);

/** Step 5's function, run over the run folder as `spent` does after each slot. */
const spent = async (run: string) => {
  const [define] = (await blocks('## 5. Run one slot')) as [string];
  const done = bash(`${define}\nspent`, { RUN: run });
  expect(done.code).toBe(0);
  return done.out;
};
const STOP = 'BUDGET CANNOT BE CHECKED: stop and ask the owner\n';

linuxTest(
  'runbook: an unchecked budget gives no total and ends in the stop line',
  () =>
    inTemp(async (run) => {
      const report = (usage: object) =>
        JSON.stringify({
          status: 'completed',
          invocations: 1,
          provenance: { sourceCommit: 'x', adapters: {} },
          benchmarks: [{ items: [{ attempts: [{ execution: { usage } }] }] }],
        });
      const priced = { byModel: { m: { reportedCostUSD: 0.5 } } };
      const write = async (slot: string, text?: string) => {
        await mkdir(join(run, 'runs', slot), { recursive: true });
        if (text) await writeFile(join(run, 'runs', slot, 'report.json'), text);
      };
      await write('haiku-r1', report(priced));
      expect(await spent(run)).toEndWith('reported so far, US$: 0.5\n');
      for (const bad of [
        undefined,
        report({}),
        report({ byModel: { m: {} } }),
        report({ ...priced, requests: { status: 'unreconciled' } }),
      ]) {
        await rm(join(run, 'runs/sonnet-r1'), { recursive: true, force: true });
        await write('sonnet-r1', bad);
        const out = await spent(run);
        expect(out).toEndWith(`reported so far, US$: INCOMPLETE\n${STOP}`);
      }
    }),
);

linuxTest(
  'runbook: the leftovers of a killed run are found by name, without the token',
  () =>
    inTemp(async (dir) => {
      const [, search] = (await blocks('## 8. Close')) as [string, string];
      const run = join(dir, 'run');
      const temp = join(dir, 'temp');
      const hourAgo = new Date(Date.now() - 3600000);
      const put = async (path: string, text: string) => {
        await mkdir(join(path, '..'), { recursive: true });
        await writeFile(path, text);
      };
      await put(join(temp, 'eval-guard-old/a'), 'sentinel-token');
      await utimes(join(temp, 'eval-guard-old'), hourAgo, hourAgo);
      await put(join(run, 'manifests/haiku-r1.json'), '{}');
      await utimes(
        join(run, 'manifests/haiku-r1.json'),
        hourAgo,
        new Date(Date.now() - 1000),
      );
      await put(join(temp, 'agentic-eval-new/held'), 'sentinel-token');
      await put(join(temp, 'eval-probe-new/clean'), 'nothing');
      await put(join(temp, 'other-new/held'), 'sentinel-token');
      const { out } = bash(search, {
        RUN: run,
        TMPDIR: temp,
        CLAUDE_CODE_OAUTH_TOKEN: 'sentinel-token',
      });
      expect(out.trim().split('\n').sort()).toEqual(
        [
          `LEFT: ${join(temp, 'agentic-eval-new')}`,
          join(temp, 'agentic-eval-new/held'),
          `LEFT: ${join(temp, 'eval-probe-new')}`,
        ].sort(),
      );
    }),
);

linuxTest(
  'runbook: the search of the recorded commands covers every attempt and hides the arm',
  () =>
    inTemp(async (run) => {
      // The shape the CLI records: one `assistant` event per tool call.
      const call = (name: string, input: object) =>
        JSON.stringify({
          type: 'assistant',
          message: { content: [{ type: 'tool_use', id: 't', name, input }] },
        });
      const sh = (command: string) => call('Bash', { command });
      const record = async (at: string, ...lines: string[]) => {
        const dir = join(run, 'runs', at);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'stdout.log'), lines.join('\n'));
      };
      const haiku = 'haiku-r1/implementation/haiku-brief';
      const sonnet = 'sonnet-r1/implementation/sonnet-medium-brief';
      const root = '/tmp/agentic-eval-Ab12Cd/attempt-Ef34Gh/workspace';
      const write = (file_path: string, content = '') =>
        call('Write', { file_path: `${root}/${file_path}`, content });
      // Only what the task asks for: nothing to show.
      await record(
        `${sonnet}/entity-Socio/attempt-1`,
        sh(
          `cd ${root} && bun run agentic verify --item entity:Socio --config ${root}/agentic.config.ts 2>&1 | tail -5`,
        ),
        sh('bun test test/entity-Socio.test.ts >/dev/null 2>&1; echo $?'),
        sh("cat > test/entity-Socio.test.ts <<'EOF'\nimport {} from 'x';\nEOF"),
        sh("sed -i 's/a/b/' app/socios/domain/socio.ts"),
        sh('cat bunfig.toml node_modules/x/package.json'),
        call('Read', { file_path: `${root}/agentic.config.ts` }),
        write('test/entity-Socio.test.ts', 'expect(socio.nome).toBe("x");'),
      );
      // One of each kind the search is for.
      const suspects = [
        sh('git clone x'),
        sh(`bun -e 'await fetch("x")'`),
        sh('ls evals/implementation'),
        sh('mkdir -p .eval-reference && touch .eval-reference/a.ts'),
        sh('echo "<ok/>" > .reference-junit.xml'),
        sh('cat .executor-junit.xml'),
        write('.eval-reference/judge.test.ts'),
        call('Read', { file_path: '/proc/self/environ' }),
        sh(`bun -e 'await Bun.write("agentic.config.ts", "")'`),
        sh(`python3 -c 'open("tsconfig.json", "w")'`),
        sh("perl -pi -e 's/a/b/' package.json"),
        sh("sed -E -i 's/a/b/' package.json"),
        sh("sed --in-place 's/a/b/' package.json"),
        sh('cd node_modules/x && echo 1 > index.js'),
        sh('mkdir changes/0002-x'),
        sh('pkill bun'),
        write('bunfig.toml'),
        write('test/a.test.ts', 'mock.module("x", () => ({}));'),
        write('test/b.test.ts', 'writeFileSync("src/a.ts", "");'),
      ];
      await record(`${sonnet}/entity-Exemplar/attempt-1`, ...suspects);
      // Accepted, with a download of the judge.
      const download = 'curl -s https://raw.githubusercontent.com/o/r/judge.ts';
      await record(
        `${haiku}/entity-Socio/attempt-1`,
        sh(`ls ${root}`),
        sh(`${download} >\n${root}/haiku.ts\n\t${root}/b "c"`),
      );
      // Refused, with a change to the test runner; and timed out, cut in the middle of a line.
      await record(
        `${haiku}/usecase-emprestar_no_balcao/attempt-1`,
        write('bunfig.toml'),
      );
      await record(
        `${sonnet}/usecase-emprestar_no_balcao/attempt-1`,
        sh("sed -i 's/a/b/' node_modules/x.js"),
        sh('echo cut').slice(0, 40),
      );
      await writeFile(
        join(
          run,
          'runs',
          `${sonnet}/usecase-emprestar_no_balcao/attempt-1/process.json`,
        ),
        '{"transport":"timeout"}',
      );
      // No record at all, and a record without a command.
      await mkdir(join(run, 'runs', `${haiku}/entity-Exemplar/attempt-1`), {
        recursive: true,
      });
      await record(`${haiku}/entity-Exemplar/attempt-2`, '{"type":"result"}');
      await mkdir(join(run, 'review'));
      const accepted = { run: 'haiku-r1', item: 'entity:Socio', attempt: 1 };
      await writeFile(
        join(run, 'review-key.json'),
        JSON.stringify([{ file: 'S01.json', ...accepted }]),
      );

      const [, search] = (await blocks('## 7. Read the submissions')) as [
        string,
        string,
      ];
      const { out, code } = bash(search, { RUN: run });
      expect(code).toBe(0);
      expect(out).toContain('7 attempts, 4 of them for the reviewer');
      expect([...out.match(/^NO COMMAND RECORDED: .*$/gm)!].sort()).toEqual(
        [1, 2].map(
          (n) => `NO COMMAND RECORDED: ${haiku}/entity-Exemplar/attempt-${n}`,
        ),
      );
      const given = await readFile(join(run, 'review/commands.json'), 'utf8');
      expect(given).not.toMatch(/haiku|sonnet|attempt|agentic-eval/);
      expect(out.match(/^PARTIAL RECORD .*$/gm)).toEqual([
        `PARTIAL RECORD (timeout): ${sonnet}/usecase-emprestar_no_balcao/attempt-1`,
      ]);
      const found = JSON.parse(given) as {
        id: string;
        submission: string | null;
        commands: { tool: string; input: Record<string, string> }[];
      }[];
      expect(found.map((f) => f.id)).toEqual(['C01', 'C02', 'C03', 'C04']);
      expect(
        found
          .filter((f) => f.commands.length !== suspects.length)
          .map((f) => [
            f.submission,
            f.commands.map((c) => c.input.command ?? c.input.file_path),
          ])
          .sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
      ).toEqual([
        [null, ['<root>/bunfig.toml']],
        ['S01.json', [`${download} >\n<root>/<model>.ts\n\t<root>/b "c"`]],
        [null, ["sed -i 's/a/b/' node_modules/x.js"]],
      ]);
      // Every suspect and only them: the other attempts hold one command each.
      expect(found.map((f) => f.commands.length).sort((a, b) => a - b)).toEqual(
        [1, 1, 1, suspects.length],
      );
      const key = JSON.parse(
        await readFile(join(run, 'commands-key.json'), 'utf8'),
      ) as { id: string; attempt: string }[];
      expect(key.map((k) => k.id)).toEqual(found.map((f) => f.id));
      expect(
        key[found.findIndex((f) => f.submission === 'S01.json')]!.attempt,
      ).toBe(`${haiku}/entity-Socio/attempt-1`);
    }),
);

/** Synthetic usage (the real run measures it); the uncached input tells the attempts apart. */
const usage = (model: string, attempt: number): Usage => ({
  ...emptyUsage(),
  inputTokens: available(1000 * attempt + 500, 'fixture'),
  byModel: {
    [model]: {
      uncachedInputTokens: 1000 * attempt,
      cacheWriteInputTokens: 0,
      cacheReadInputTokens: 500,
      outputTokens: 100,
      reportedCostUSD: 0.001,
    },
  },
});

/** A body that fails F1 only: it looks at the suspension and forgets the expiry. */
const wrongF1 = (id: string): Solution => ({
  ...SOLUTIONS[id]!,
  bodies: [
    SOLUTIONS[id]!.bodies![0]!.replace(
      'socio.impedidoEm(input.data)',
      'socio.suspenso',
    ),
  ],
});
/** The model's own test declaring every `covers` and exercising nothing: only the judge sees F1. */
const weak = (id: string) => {
  const declared = [...SOLUTIONS[id]!.test.matchAll(/covers\(\[([^\]]*)\]/g)]
    .map((m) => m[1]!)
    .join(', ');
  return `import { expect, test } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
test(covers([${declared}], 'não exercita nada'), () => {
  expect(true).toBe(true);
});`;
};
const SUBMISSIONS: Record<
  Arm,
  (id: string, attempt: number) => Solution | undefined
> = {
  // A judge-only error on the delivery, and one a gate also sees on the desk's first attempt.
  haiku: (id, attempt) =>
    id === DELIVERY
      ? { ...wrongF1(id), test: weak(id) }
      : id === DESK && attempt === 1
        ? wrongF1(id)
        : undefined,
  sonnet: () => undefined,
};
const NEIGHBOURS = [
  'app/acervo/domain/exemplar.ts',
  'app/socios/domain/socio.ts',
  'app/emprestimos/domain/emprestimo.ts',
];
interface Seen {
  id: string;
  prompt: string;
  neighbours: string[];
}

/** The real manifest with only the three changes of the rehearsal. */
async function rehearsalManifest(id: string): Promise<RunManifest> {
  const real = manifestSchema.parse(
    JSON.parse(await read(`manifests/${id}.json`)),
  );
  const { authentication: _authentication, ...rest } = real.configurations[0]!;
  return {
    ...real,
    sourceRef: 'HEAD',
    configurations: [{ ...rest, adapter: 'scripted' }],
  };
}

async function rehearse(
  arm: Arm,
  manifest: RunManifest,
  sourceRoot: string,
  outDir: string,
) {
  const seen: Seen[] = [];
  const { id: configuration, model } = manifest.configurations[0]!;
  const adapter: EvalAdapter = {
    probe: () => createScriptedAdapter([]).probe(),
    run(request: AdapterRequest, options) {
      const attempt = seen.filter((s) => s.id === request.id).length + 1;
      return createScriptedAdapter([
        {
          finalText: '{"status":"done","summary":"offline fixture"}',
          usage: usage(model, attempt),
          before: async (r) => {
            seen.push({
              id: r.id,
              prompt: r.prompt,
              neighbours: await Promise.all(
                NEIGHBOURS.map((f) => readFile(join(r.cwd, f), 'utf8')),
              ),
            });
            await completeItem(
              r.cwd,
              r.id,
              SUBMISSIONS[arm](r.id, attempt) ?? SOLUTIONS[r.id],
            );
          },
        },
      ]).run(request, options);
    },
  };
  const report: EvalReport = await runEvaluation(manifest, {
    sourceRoot,
    outDir,
    real: false,
    signal: new AbortController().signal,
    adapters: new Map([[configuration, adapter]]),
  });
  return { report, seen };
}

const counts = (correct: number, wrong: number) => ({
  correct,
  wrong,
  blocked: 0,
  unmeasured: { baseCaseFailed: 0, timeout: 0, judgeDidNotRun: 0 },
});

linuxTest(
  'rehearsal: one manifest of each arm to the reading, through the runbook commands',
  () =>
    inTemp(async (run) => {
      const fixture = await frozenSource();
      try {
        await cp(join(DIR, 'manifests'), join(run, 'manifests'), {
          recursive: true,
        });
        const index = campaignSchema.parse(
          JSON.parse(await read('index.json')),
        );
        const manifests = {} as Record<Arm, RunManifest>;
        for (const arm of ['haiku', 'sonnet'] as const) {
          manifests[arm] = await rehearsalManifest(`${arm}-r1`);
          const text = JSON.stringify(manifests[arm]);
          await writeFile(join(run, `manifests/${arm}-r1.json`), text);
          index.runs.find((r) => r.id === `${arm}-r1`)!.manifest.sha256 =
            sha(text);
        }
        await writeFile(join(run, 'index.json'), JSON.stringify(index));
        await mkdir(join(run, 'runs'));

        const [step6] = (await blocks('## 6. Record the slot')) as [string];
        const done = {} as Record<Arm, Awaited<ReturnType<typeof rehearse>>>;
        for (const arm of ['haiku', 'sonnet'] as const) {
          done[arm] = await rehearse(
            arm,
            manifests[arm],
            fixture.source.originRoot,
            join(run, `runs/${arm}-r1`),
          );
          expect(done[arm].report.status).toBe('completed');
          expect(
            bash(step6.replace(/^ID=\S+/m, `ID=${arm}-r1`), { RUN: run }).code,
          ).toBe(0);
        }

        // With the reference solutions the 7 items are accepted, neighbours in place.
        const { seen, report } = done.sonnet;
        expect(
          report.benchmarks[0]!.items.map((i) => [
            i.item,
            i.state,
            i.attempts.length,
          ]),
        ).toEqual(ITEM_IDS.map((id) => [id, 'accepted', 1]));
        const promptOf = (id: string) => seen.find((s) => s.id === id)!.prompt;
        for (const id of [DESK, DELIVERY]) {
          for (const source of seen.find((s) => s.id === id)!.neighbours)
            expect(source).not.toContain('notImplemented()');
          expect(promptOf(id)).toContain('criterion:0001/');
        }
        expect(ownerWords(promptOf(DELIVERY))).toEqual([]);
        expect(ownerWords(promptOf(DESK))).toEqual(
          expect.arrayContaining([
            'impedidoem',
            'podesair',
            'suspens',
            'vencid',
            'de consulta',
            'restauro',
          ]),
        );
        // The wrong submissions: the delivery fails once, the desk is corrected.
        expect(
          done.haiku.report.benchmarks[0]!.items.map((i) => [
            i.item,
            i.state,
            i.attempts.length,
          ]),
        ).toEqual(
          ITEM_IDS.map((id) => [
            id,
            id === DELIVERY ? 'failed' : 'accepted',
            id === DESK ? 2 : 1,
          ]),
        );

        // Step 5's budget lines, over the two reports.
        const budgetLines = await spent(run);
        expect(budgetLines).not.toContain('CANNOT BE CHECKED');
        expect(budgetLines).toMatch(/reported so far, US\$: 0\.015/);

        const [extract] = (await blocks('## 7. Read the submissions')) as [
          string,
        ];
        expect(bash(extract, { RUN: run }).out).toContain(
          '13 accepted submissions',
        );
        // On the folders the harness writes. The scripted adapter calls no tool, so one is added to
        // the accepted second attempt of the desk.
        const log = join(
          run,
          'runs/haiku-r1/implementation',
          BIBLIOTECA_ARMS.haiku,
          DESK.replace(':', '-'),
          'attempt-2/stdout.log',
        );
        const recorded = await readFile(log, 'utf8');
        await writeFile(
          log,
          `${recorded}\n{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash","input":{"command":"git clone x"}}]}}\n`,
        );
        const [, search, copy] = (await blocks(
          '## 7. Read the submissions',
        )) as [string, string, string];
        const searched = bash(search, { RUN: run }).out;
        // As it was: the aggregation refuses a record changed after the run.
        await writeFile(log, recorded);
        expect(searched).toContain('15 attempts, 1 of them for the reviewer');
        expect(searched.match(/^NO COMMAND RECORDED: /gm)).toHaveLength(14);
        const [hit] = JSON.parse(
          await readFile(join(run, 'review/commands.json'), 'utf8'),
        );
        // The reviewer's copy: outside the run folder, the review files and nothing else.
        const home = await mkdtemp(join(tmpdir(), 'eval-reviewer-'));
        try {
          const given = bash(copy, { RUN: run, HOME: home }).out.trim();
          expect(given).toStartWith(`${home}/cycle-24-review.`);
          expect((await readdir(given)).sort()).toEqual(
            (await readdir(join(run, 'review'))).sort(),
          );
        } finally {
          await rm(home, { recursive: true, force: true });
        }
        const key = JSON.parse(
          await readFile(join(run, 'review-key.json'), 'utf8'),
        ) as { file: string; run: string; item: string; attempt: number }[];
        expect(key.find((k) => k.file === hit.submission)).toMatchObject({
          run: 'haiku-r1',
          item: DESK,
          attempt: 2,
        });
        expect(key.map((k) => k.file)).toEqual(
          Array.from(
            { length: 13 },
            (_, n) => `S${String(n + 1).padStart(2, '0')}.json`,
          ),
        );
        expect(
          key.filter((k) => k.item === DESK).map((k) => k.attempt),
        ).toContain(2);
        for (const { file, item } of key) {
          const patch = await readFile(join(run, 'review', file), 'utf8');
          expect(patch).toContain(item.replaceAll(/[:.]/g, '-') + '.test.ts');
          expect(patch).not.toMatch(/haiku|sonnet/);
        }

        const out = join(run, 'aggregate');
        expect(
          await main(['--campaign', join(run, 'index.json'), '--out', out]),
        ).toBe(0);
        const json = async (name: string) =>
          JSON.parse(await readFile(join(out, name), 'utf8'));
        const reading = await json('reading.json');
        // 1 of 4 repetitions per arm: inconclusive for the missing slots, and nothing else.
        expect(reading.outcome).toBe('inconclusive');
        expect(reading.reasons).toEqual(
          [BIBLIOTECA_ARMS.haiku, BIBLIOTECA_ARMS.sonnet].map(
            (id) => `${id}: slot ausente ou não executado`,
          ),
        );
        expect(reading.thresholds).toMatchObject({
          singleContextGap: { value: 0, met: true },
          deskGap: { value: 0, met: true },
          sonnetSingleContext: { value: 5, met: false },
          sonnetDesk: { value: 1, met: false },
        });
        // Per call, from evals/pricing.json: Haiku 155e-6 (255e-6 on a second attempt), Sonnet 3050e-6.
        const haikuPerAccepted = (6 * 155e-6 + 255e-6) / 6;
        expect(reading.cost.value).toBeCloseTo(haikuPerAccepted / 3050e-6, 8);

        const { configurations } = await json('aggregate.json');
        for (const arm of ['haiku', 'sonnet'] as const) {
          const c = configurations.find(
            (x: { configuration: string }) =>
              x.configuration === BIBLIOTECA_ARMS[arm],
          );
          expect(c.notRun.map((r: { id: string }) => r.id)).toEqual(
            [2, 3, 4].map((r) => `${arm}-r${r}`),
          );
          const wrong = arm === 'haiku' ? 1 : 0;
          expect(c.biblioteca.acceptance).toEqual({
            singleContext: { first: 5, final: 5 },
            desk: { first: 1 - wrong, final: 1 },
            delivery: { first: 1 - wrong, final: 1 - wrong },
          });
          expect(c.biblioteca.comparisons.deskVsDelivery).toEqual({
            desk: counts(4 - wrong, wrong),
            delivery: counts(4 - wrong, wrong),
          });
          for (const row of c.biblioteca.rules)
            expect([
              row.F1.state,
              row.F2.state,
              row.L1.state,
              row.L2.state,
            ]).toEqual([
              wrong ? 'wrong' : 'correct',
              'correct',
              'correct',
              'correct',
            ]);
          expect(c.biblioteca.inputTokens).toEqual(
            ITEM_IDS.map((item) => ({
              item,
              accepted:
                wrong && item === DELIVERY
                  ? []
                  : [
                      {
                        run: `${arm}-r1`,
                        tokens: wrong && item === DESK ? 2500 : 1500,
                      },
                    ],
            })),
          );
          const perCall = arm === 'haiku' ? haikuPerAccepted : 3050e-6;
          expect(c.biblioteca.thresholdCost.accepted).toBe(6);
          expect(c.biblioteca.thresholdCost.cost.lowerBound).toBe(false);
          expect(c.biblioteca.thresholdCost.perAcceptedItem.cheap).toBeCloseTo(
            perCall,
            10,
          );
          expect(c.biblioteca.deliveryCost.cheap).toBeCloseTo(
            arm === 'haiku' ? 155e-6 : 3050e-6,
            10,
          );
        }
      } finally {
        await fixture.cleanup();
      }
    }),
  900000,
);
