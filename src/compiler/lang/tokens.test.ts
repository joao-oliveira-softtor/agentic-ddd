import { describe, expect, test } from 'bun:test';
import { ERROR_CODES } from '../../contracts/codes';
import { KEYWORDS, isKeyword, type Keyword } from './keywords';
import { shown, tokenize } from './tokens';

const read = (source: string) => {
  const r = tokenize(source);
  if (!r.ok) throw new Error('unexpected error: ' + r.error.message);
  return r.tokens;
};
const shape = (source: string) =>
  read(source).map((t) => `${t.kind}:${t.value}@${t.line}:${t.column}`);
const errorOf = (source: string) => {
  const r = tokenize(source);
  if (r.ok) throw new Error('expected an error');
  return r.error;
};

describe('tokenize', () => {
  test('reads every sign and ends with end', () => {
    expect(shape('{ } ( ) : , | ? [ ] ->')).toEqual([
      'sign:{@1:1',
      'sign:}@1:3',
      'sign:(@1:5',
      'sign:)@1:7',
      'sign::@1:9',
      'sign:,@1:11',
      'sign:|@1:13',
      'sign:?@1:15',
      'sign:[@1:17',
      'sign:]@1:19',
      'sign:->@1:21',
      'end:@1:23',
    ]);
  });

  test('pending->confirmed is three tokens', () => {
    expect(shape('pending->confirmed')).toEqual([
      'name:pending@1:1',
      'sign:->@1:8',
      'name:confirmed@1:10',
      'end:@1:19',
    ]);
  });

  test('a hyphen joins a name only before a letter, digit or underscore', () => {
    expect(shape('a-b a-1 a-_')).toEqual([
      'name:a-b@1:1',
      'name:a-1@1:5',
      'name:a-_@1:9',
      'end:@1:12',
    ]);
    expect(errorOf('a- b')).toMatchObject({
      code: 'lang.syntax',
      message: 'unknown character "-"',
      line: 1,
      column: 2,
    });
  });

  test('names accept accents, digits and underscores', () => {
    expect(shape('descrição _x1')).toEqual([
      'name:descrição@1:1',
      'name:_x1@1:11',
      'end:@1:14',
    ]);
  });

  test('text resolves its three escapes and starts at the opening quote', () => {
    const [text] = read('  "a\\"b\\\\c\\nd"');
    expect(text).toEqual({
      kind: 'text',
      value: 'a"b\\c\nd',
      line: 1,
      column: 3,
      start: 2,
      end: 14,
    });
  });

  test('comments are ignored up to the end of the line', () => {
    expect(shape('a // x "unclosed\nb')).toEqual([
      'name:a@1:1',
      'name:b@2:1',
      'end:@2:2',
    ]);
  });

  test('CRLF and BOM give the same positions as plain LF', () => {
    const plain = shape('a\n  b "t"\nc');
    expect(shape('\uFEFFa\r\n  b "t"\r\nc')).toEqual(plain);
  });

  test('a token on the third line has its line and column', () => {
    expect(read('a\nb\n   cd')[2]).toMatchObject({
      value: 'cd',
      line: 3,
      column: 4,
    });
  });

  test('NFC: a decomposed name equals the composed one', () => {
    expect(read('é')[0]?.value).toBe('é');
  });

  test('. is a sign, so Order.cancel is three words and a hyphen name is one', () => {
    expect(shape('Order.cancel caso-de-uso')).toEqual([
      'name:Order@1:1',
      'sign:.@1:6',
      'name:cancel@1:7',
      'name:caso-de-uso@1:14',
      'end:@1:25',
    ]);
  });

  test('unknown characters, including a lone - or /', () => {
    expect(errorOf('a\n  @')).toMatchObject({
      code: 'lang.syntax',
      message: 'unknown character "@"',
      line: 2,
      column: 3,
    });
    expect(errorOf('/ x').message).toBe('unknown character "/"');
    expect(errorOf('- x').message).toBe('unknown character "-"');
  });

  test('unclosed text, at a line end or the file end', () => {
    const expected = {
      code: 'lang.syntax',
      message: 'text is not closed on the same line',
      line: 1,
      column: 3,
    };
    expect(errorOf('a "x\nb"')).toMatchObject(expected);
    expect(errorOf('a "x')).toMatchObject(expected);
  });

  test('a backslash ending the line or the file leaves the text unclosed', () => {
    const expected = {
      code: 'lang.syntax',
      message: 'text is not closed on the same line',
      line: 1,
      column: 3,
    };
    expect(errorOf('a "bc\\\nd')).toMatchObject(expected);
    expect(errorOf('a "bc\\')).toMatchObject(expected);
    expect(errorOf('a "bc\\\r\nd')).toMatchObject(expected);
  });

  test('unknown escape shows a whole character outside the basic plane', () => {
    expect(errorOf('a "\\😀"').message).toBe('unknown escape "\\😀"');
  });

  test('unknown escape shows an invisible character as U+XXXX', () => {
    expect(errorOf('a "\\\u00a0"').message).toBe('unknown escape "\\U+00A0"');
  });

  test('unknown escape points at the backslash', () => {
    expect(errorOf('ab "x\\q"')).toMatchObject({
      code: 'lang.syntax',
      message: 'unknown escape "\\q"',
      line: 1,
      column: 6,
    });
    // The column counts from the start of its own line.
    expect(errorOf('a\nab "x\\q"')).toMatchObject({ line: 2, column: 6 });
  });
});

describe('keywords', () => {
  test('Entity is not a keyword', () => {
    expect(isKeyword('Entity', 'entity')).toBe(false);
    expect(isKeyword('entity', 'entity')).toBe(true);
  });

  test('every spelling matches its row, and none is in two rows', () => {
    const seen = new Map<string, Keyword>();
    for (const [keyword, spellings] of Object.entries(KEYWORDS) as [
      Keyword,
      readonly string[],
    ][]) {
      for (const s of spellings) {
        expect(isKeyword(s, keyword)).toBe(true);
        expect(seen.get(s)).toBeUndefined();
        seen.set(s, keyword);
      }
    }
    expect(Object.keys(KEYWORDS)).toHaveLength(31);
  });

  test('declares the lang error codes', () => {
    expect(ERROR_CODES).toHaveProperty(['lang.syntax']);
    expect(ERROR_CODES).toHaveProperty(['lang.file-unreadable']);
    expect(ERROR_CODES).toHaveProperty(['lang.not-proposable']);
    expect(ERROR_CODES).toHaveProperty(['lang.brief-invalid']);
    expect(ERROR_CODES).toHaveProperty(['lang.file-outside-root']);
    expect(ERROR_CODES).toHaveProperty(['lang.constraint-invalid']);
    expect(ERROR_CODES).toHaveProperty(['lang.module-mismatch']);
    expect(ERROR_CODES).toHaveProperty(['lang.drift']);
    expect(ERROR_CODES).toHaveProperty(['lang.text-outside-module']);
    expect(ERROR_CODES).toHaveProperty(['lang.remove-implemented']);
    expect(ERROR_CODES).toHaveProperty(['lang.not-expressible']);
    expect(ERROR_CODES).toHaveProperty(['lang.rename-invalid']);
  });

  test('digits make a number token', () => {
    expect(tokenize('min 12')).toMatchObject({
      ok: true,
      tokens: [
        { kind: 'name', value: 'min' },
        { kind: 'number', value: '12', line: 1, column: 5 },
        { kind: 'end' },
      ],
    });
  });

  test('a combining mark continues a name and never starts one', () => {
    const name = 'e\u0323\u0301';
    expect(tokenize(`a${name}b`)).toMatchObject({
      ok: true,
      tokens: [
        { kind: 'name', value: `a${name}b`.normalize('NFC') },
        { kind: 'end' },
      ],
    });
    expect(tokenize('\u0301x')).toMatchObject({
      ok: false,
      error: { message: 'unknown character "\u0301"' },
    });
  });
});

describe('shown', () => {
  test.each([
    ['\u00a0', '"U+00A0"'],
    ['\u200b', '"U+200B"'],
    ['a b', '"a b"'],
    ['\u{1f600}\u2028', '"😀U+2028"'],
    ['\u{e0001}', '"U+E0001"'],
  ])('%j becomes %s', (value, expected) => {
    expect(shown(value)).toBe(expected);
  });

  test('a long token is cut at 80 characters inside the quotes', () => {
    expect(shown('x'.repeat(100))).toBe(`"${'x'.repeat(80)}..."`);
  });

  test('an invisible character is named in the unknown character error', () => {
    for (const [src, code] of [
      ['m\u00a0', 'U+00A0'],
      ['m\u200b', 'U+200B'],
    ])
      expect(tokenize(src)).toMatchObject({
        ok: false,
        error: { message: `unknown character "${code}"` },
      });
  });
});
