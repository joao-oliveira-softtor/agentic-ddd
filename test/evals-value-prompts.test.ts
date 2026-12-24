import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256 } from '../scripts/evals/isolation';
import { CORRECTIONS } from '../scripts/evals/value-items';
import { parseTask } from '../scripts/evals/value-plan';
import { PROMPTS } from '../scripts/evals/value-prompts';
import { LIMITS } from '../scripts/evals/value-runner';
import { MODULE_TEXT } from '../scripts/evals/value-starters';

const PUBLISHED =
  'docs/superpowers/validation/2026-12-22-value-measurement/PROMPTS.md';
const ARMS = ['S', 'H', 'P', 'F'] as const;
const STAGES = ['build', 'change'] as const;
const minutes = (ms: number) => ms / 60_000;

/** Every text, named as in the published document: `P build work`. */
const texts = Object.fromEntries(
  ARMS.flatMap((arm) =>
    STAGES.flatMap((stage) =>
      Object.entries(PROMPTS[arm][stage]).map(
        ([step, text]) => [`${arm} ${stage} ${step}`, text as string] as const,
      ),
    ),
  ),
);
const names = Object.keys(texts);
const named = (pattern: RegExp) => names.filter((name) => pattern.test(name));
const saying = (...words: string[]) =>
  names.filter((name) => words.every((word) => texts[name]!.includes(word)));

const LONG = named(/prepare|secondLook/);
const HAIKU_WORK = named(/work/);
const SONNET_PLANS = named(/^P.*(prepare|secondLook)/);
const SONNET_IN_F = named(/^F.*(prepare|secondLook|correct)/);
const paragraph = (text: string, start: string) =>
  text.split('\n\n').find((part) => part.startsWith(start));

describe('the texts of the four arms (#359)', () => {
  test('the code sends exactly the published texts', () => {
    const page = readFileSync(join(import.meta.dir, '..', PUBLISHED), 'utf8');
    const published = page
      .replaceAll('\r\n', '\n')
      .matchAll(/^### `(.+)`\n\n````text\n([\s\S]*?)\n````$/gm);
    expect(
      Object.fromEntries(
        [...published].flatMap(([, title, text]) =>
          title!.startsWith('S and H ')
            ? ['S', 'H'].map((arm) => [title!.replace('S and H', arm), text])
            : [[title, text]],
        ),
      ),
    ).toEqual(texts);
    expect(names).toHaveLength(22);
  });

  test('the texts of P, S and H are those of before F wrote only its text (#418)', () => {
    const { P, S, H } = PROMPTS;
    expect(sha256(JSON.stringify([S, H, P]))).toBe(
      '910a66d0910c1ecbc50b363b9cdc92897246a24aae3d7fdd6a01db08331d6ea0',
    );
  });

  test('S and H differ only in the model', () => {
    expect(PROMPTS.S).toEqual(PROMPTS.H);
  });

  test('the four arms are told the same about what counts', () => {
    for (const stage of STAGES) {
      const long = LONG.filter((name) => name.includes(stage));
      const work = HAIKU_WORK.filter((name) => name.includes(stage));
      for (const group of [long, work]) {
        const said = group.map((name) =>
          paragraph(texts[name]!, 'What counts'),
        );
        expect(said[0]).toContain('Only the behaviour');
        expect(said[0]).toContain('Hidden tests call the operations');
        expect(said[0]).toContain('returns plain data');
        expect(new Set(said).size).toBe(1);
      }
      const [first] = long.map((name) =>
        paragraph(texts[name]!, 'What counts'),
      );
      expect(first).toContain('`bun run smoke`');
      expect(first).toContain('`createApp()` gives a new system');
      expect(first).toContain(
        `at most ${minutes(LIMITS.longSessionMs)} minutes`,
      );
      expect(first).toContain(
        `this stage at most ${minutes(LIMITS.stageMs[stage])},`,
      );
    }
    expect(
      saying(
        `This session has at most ${minutes(LIMITS.workSessionMs)} minutes`,
      ),
    ).toEqual(named(/work|correct/));
    expect(
      saying(
        `without network, for at most ${minutes(LIMITS.commandMs)} minutes`,
      ),
    ).toEqual(SONNET_PLANS);
  });

  test('the advice is the same for all who get it', () => {
    const watch = LONG.map((name) => paragraph(texts[name]!, 'Watch list'));
    expect(watch[0]).toContain('**Limits.**');
    expect(new Set(watch).size).toBe(1);
    const code = HAIKU_WORK.map((name) =>
      paragraph(texts[name]!, 'How to write the code'),
    );
    expect(code[0]).toContain('exact value');
    expect(new Set(code).size).toBe(1);
  });

  test('only P leaves field validation to Sonnet, and P and F list what to redo in the same words', () => {
    expect(
      saying(
        'Declare shapes, types and field validation; leave the other rules to Haiku.',
      ),
    ).toEqual(SONNET_PLANS);
    expect(
      saying('runs again only if `work/redo.txt` names it, even when'),
    ).toEqual(
      names.filter((name) =>
        /^[PF] (build secondLook|change (prepare|secondLook))/.test(name),
      ),
    );
    expect(saying('`{"status":"blocked"}`')).toEqual(HAIKU_WORK);
    expect(named(/^[SH]/).filter((n) => /Haiku/.test(texts[n]!))).toEqual([]);
    expect(names.filter((n) => /Sonnet/.test(texts[n]!))).toEqual([]);
  });

  test('P learns the exact form of its files, and the script reads it', () => {
    const inP = named(/^P.*prepare/);
    expect(saying('depends: 01-name, 02-name')).toEqual(inP);
    for (const name of inP) {
      const [, sample] = /```\n([\s\S]*?)\n```/.exec(texts[name]!)!;
      expect(parseTask(sample!, ['01-name', '02-name', '03-name'])).toEqual({
        dependsOn: ['01-name', '02-name'],
        check:
          'bun test ./checks/01-name.test.ts ./checks/02-name.test.ts ./checks/03-name.test.ts',
      });
    }
    expect(saying('100 KiB')).toEqual(named(/^P.*(prepare|secondLook)/));
  });

  test('Sonnet in F is sent to the guide of the language, and told what is undone and what comes back', () => {
    expect(
      saying(
        'First read `.claude/skills/agentic-ddd/references/business-language.md`',
        `The text is \`${MODULE_TEXT}\`. You write that file, and nothing else but \`work/redo.txt\``,
        'is undone, code and tests included',
      ),
    ).toEqual(SONNET_IN_F);
    expect(saying('Give every entity its `data` in the first version')).toEqual(
      named(/^F.*(prepare|secondLook)/),
    );
    expect(names.filter((n) => /agentic/.test(texts[n]!))).toEqual(SONNET_IN_F);
    expect(PROMPTS.F.build.correct).toBe(PROMPTS.F.change.correct);
    // It is shorter than what P gets for the same step.
    for (const stage of STAGES)
      for (const step of ['prepare', 'secondLook'] as const)
        expect(PROMPTS.F[stage][step].length).toBeLessThan(
          PROMPTS.P[stage][step].length,
        );
  });

  test('the design publishes how many times Sonnet corrects its text', () => {
    const design = readFileSync(
      join(
        import.meta.dir,
        '../docs/superpowers/specs/2026-12-22-value-measurement-design.md',
      ),
      'utf8',
    );
    expect(design).toContain(
      `at most ${CORRECTIONS} short sessions **(proposed)**`,
    );
  });

  test('Haiku in F writes the tests and, for now, the wiring', () => {
    const inF = named(/^F.*work/);
    expect(
      saying('you may also write `src/app.ts`', 'nobody else writes them'),
    ).toEqual(inF);
  });

  test('no word of the public sample, and no build text says the word "change"', () => {
    const all = Object.values(texts).join('\n');
    expect(all).not.toMatch(/provisional/i);
    expect(all).not.toMatch(/\b(cars?|parking|plates?|garage|vehicles?)\b/i);
    expect(
      named(/build/).filter((name) => /chang/i.test(texts[name]!)),
    ).toEqual([]);
  });
});
