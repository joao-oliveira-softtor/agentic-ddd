import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseTask } from '../scripts/evals/value-plan';
import { PROMPTS } from '../scripts/evals/value-prompts';
import { LIMITS } from '../scripts/evals/value-runner';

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
const SONNET_PLANS = named(/^[PF].*(prepare|secondLook)/);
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
    expect(names).toHaveLength(20);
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
    ).toEqual(HAIKU_WORK);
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

  test('P and F divide the rules in the same words, and nobody else does', () => {
    expect(
      saying(
        'Declare shapes, types and field validation; leave the other rules to Haiku.',
      ),
    ).toEqual(SONNET_PLANS);
    expect(
      saying('runs again only if `work/redo.txt` names it, even when'),
    ).toEqual(SONNET_PLANS.filter((name) => !name.includes('build prepare')));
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

  test('F is sent to the skill and warned of what can stop it, and only F', () => {
    const inF = named(/^F.*(prepare|secondLook)/);
    expect(saying('First read `.claude/skills/agentic-ddd/SKILL.md`')).toEqual(
      inF,
    );
    expect(saying('A syntax error in one domain file')).toEqual(inF);
    expect(saying('acceptance criteria', 'archived proposals')).toEqual(
      inF.filter((name) => name !== 'F build prepare'),
    );
    expect(names.filter((n) => /agentic/.test(texts[n]!))).toEqual(inF);
    // The ways around its limits that the first texts had did not come back.
    expect(
      names.filter((n) => /`uses`|use-case|lines/.test(texts[n]!)),
    ).toEqual(
      names.filter((n) => /the lines that carry it out/.test(texts[n]!)),
    );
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
