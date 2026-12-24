import { describe, expect, test } from 'bun:test';
import {
  AgentEntity,
  AgentMethod,
  createRegistry,
  withRegistry,
} from '@agentic-ddd/decorators';
import { buildIR } from '../ir';
import { DEFAULT_CONVENTIONS } from '../conventions';
import { renderText } from '../delta/render';
import { validateDelta, type Delta } from '../delta/schema';
import { workItems } from '../graph';
import { checkLang } from './check';
import { textPacket, textStatus, textWaves } from './work';

const ZOO = `module zoo

value Reason "Why." { code: string }

value Sign "What the gate shows." { text: string }

value Unused "Nobody cites it." { x: string }

event ZooShut of Zoo "The zoo is shut." { id: string }

entity Zoo "A zoo." {
  states open | shut
  rule named "It has a name."
    example given "no name" when "built" then "refused"
  static build(sign: Sign): Zoo "Builds a zoo." {
    rule signed "It has a sign."
      example given "no sign" when "built" then "refused"
  }
  shut(reason: Reason) "Shuts the zoo." {
    open -> shut
    emits ZooShut
    rule once "It is shut once."
      example given "a shut zoo" when "shut" then "refused"
  }
}

entity Gate "The gate." {
  close(zoo: Zoo) "Closes the gate." {
    uses Zoo.shut
  }
}
`;
const ok = (text: string) => {
  const r = checkLang(text, { file: 'zoo/zoo.agentic' });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r;
};
const errorsOf = (text: string) => {
  const r = checkLang(text);
  return r.ok
    ? []
    : r.errors.map((e) => `${e.line}:${e.column} ${e.code} ${e.message}`);
};
const sectionOf = (text: string, id: string) => {
  const { ir, written } = ok(text);
  return textPacket(ir, id, written).split('## Business text')[1]!;
};
const hashOf = (text: string, id: string) =>
  textStatus(ok(text).ir).items.find((i) => i.id === id)!.specHash;
const dependsOn = (text: string) =>
  Object.fromEntries(workItems(ok(text).ir).map((i) => [i.id, i.dependsOn]));

/** One entity `E` with these methods, each `name -> body`. */
const entity = (name: string, methods: Record<string, string>) =>
  `entity ${name} "${name}." {\n${Object.entries(methods)
    .map(([m, body]) => `  ${m} "${m}." { ${body} }`)
    .join('\n')}\n}\n`;

describe('the order of the work', () => {
  test('a method comes after the one it uses, of another entity', () => {
    expect(textWaves(ok(ZOO).ir)).toEqual([
      [
        'entity:Gate',
        'entity:Zoo',
        'valueobject:Reason',
        'valueobject:Sign',
        'valueobject:Unused',
      ],
      ['method:Zoo.shut'],
      ['method:Gate.close'],
    ]);
  });

  test('siblings, static methods and Portuguese', () => {
    const text = `módulo m\n${entity('A', {
      'a()': 'usa A.b, A.make, B.make',
      'b()': '',
      'static make()': 'usa A.other, B.make',
      'static other()': '',
    })}${entity('B', { 'static make()': '' })}`.replaceAll(
      'entity',
      'entidade',
    );
    expect(dependsOn(text)).toEqual({
      'entity:A': ['entity:B'],
      'entity:B': [],
      'method:A.a': ['entity:A', 'entity:B', 'method:A.b'],
      'method:A.b': ['entity:A'],
    });
  });

  test('without `uses` the IR has no such key', () => {
    const { ir } = ok(ZOO.replace('    uses Zoo.shut\n', ''));
    expect(JSON.stringify(ir)).not.toContain('"uses"');
  });

  test('the order they are written in is not part of the IR, from the text or from decorators', () => {
    const uses = (text: string) =>
      ok(ZOO.replace('uses Zoo.shut', text)).ir.entities[0]!.methods[0]!.uses;
    const sorted = ['method:Zoo.build', 'method:Zoo.shut'];
    expect(uses('uses Zoo.shut, Zoo.build')).toEqual(sorted);
    const registry = createRegistry();
    withRegistry(registry, () => {
      @AgentEntity({ description: 'The gate.' })
      class Gate {
        @AgentMethod({ description: 'Closes.', uses: sorted.toReversed() })
        close(): void {}
        @AgentMethod({ description: 'Rests.' })
        rest(): void {}
      }
      void Gate;
    });
    const [close, rest] = buildIR(registry, {
      root: process.cwd(),
      modules: [],
    }).ir.entities[0]!.methods;
    expect(close!.uses).toEqual(sorted);
    expect(rest).not.toHaveProperty('uses');
  });

  test('a changed contract changes the hash of who uses it, as in a use case', () => {
    const text = `${ZOO}
usecase shut_zoo "Shuts." {
  when "Always."
  uses Zoo.shut
  emits ZooShut
}
`;
    const changed = text.replace('It is shut once.', 'Never twice.');
    for (const id of ['method:Gate.close', 'usecase:shut_zoo'])
      expect(hashOf(changed, id)).not.toBe(hashOf(text, id));
    expect(hashOf(changed, 'entity:Gate')).toBe(hashOf(text, 'entity:Gate'));
  });
});

describe('what is refused, and where', () => {
  test('an unknown method, the method itself, one listed twice and two `uses`', () => {
    const at = (uses: string) =>
      errorsOf(ZOO.replace('    uses Zoo.shut', `    ${uses}`));
    expect(at('uses Zoo.shut, Zoo.nope')).toEqual([
      '29:20 delta.reference-unknown "Zoo.nope" is not a method declared in this file',
    ]);
    expect(at('uses Gate.close')).toEqual([
      '29:10 delta.reference-unknown "Gate.close" cannot use itself',
    ]);
    expect(at('uses Zoo.shut, Zoo.shut')[0]).toStartWith(
      '29:20 delta.name-collision',
    );
    expect(at('uses Zoo.shut uses Zoo.build')).toEqual([
      '29:19 lang.syntax uses is declared twice',
    ]);
  });

  test('a cycle names its members, and only them', () => {
    const text = `module m\n${entity('A', { 'z()': 'uses A.a', 'a()': 'uses B.b' })}${entity('B', { 'b()': 'uses A.c', 'c()': '' })}`;
    expect(errorsOf(text.replace('A.c', 'A.a'))).toEqual([
      '4:3 validate.method-uses-cycle these methods use each other in a loop, so none can be done first: A.a -> B.b -> A.a',
    ]);
    expect(
      errorsOf(
        `módulo m\n${entity('A', { 'a()': 'usa A.b', 'b()': 'usa A.a' })}`,
      ),
    ).toEqual([
      '3:3 validate.method-uses-cycle estes métodos usam uns aos outros em círculo, então nenhum pode ser feito primeiro: A.a -> A.b -> A.a',
    ]);
  });

  test('static methods of one entity in a cycle', () => {
    expect(
      errorsOf(
        `module m\n${entity('A', { 'static a()': 'uses A.b', 'static b()': 'uses A.a' })}`,
      )[0],
    ).toContain('A.a -> A.b -> A.a');
  });

  test('a cycle through the entity that delivers a static method', () => {
    expect(
      errorsOf(
        `module m\n${entity('A', { 'static a()': 'uses B.b', 'static c()': '' })}${entity('B', { 'b()': 'uses A.c' })}`,
      ),
    ).toEqual([
      '2:1 validate.method-uses-cycle these items wait for each other in a loop, so none can be done first: A.a (static, done with A) uses B.b; B.b uses A.c (static, done with A). Take one of these links out: a use case can call the methods in turn',
    ]);
  });

  const steps = (text: string) => errorsOf(text).map((e) => e.split(/first: |primeiro: /)[1]);
  const CAGE = `entity Cage "c." {
  contains Zoo
  static make(id: string): Cage "Makes."
}
entity Zoo "z." {
  static build(id: string): Zoo "Builds." {
    uses Cage.make
  }
}
`;
  test('a cycle of `contains` and a static method says which link each step is', () => {
    expect(steps(`module m\n${CAGE}`)).toEqual([
      'Cage contains Zoo; Zoo.build (static, done with Zoo) uses Cage.make (static, done with Cage). Take one of these links out: a use case can call the methods in turn',
    ]);
    expect(steps(`módulo m\n${CAGE}`)).toEqual([
      'Cage contém Zoo; Zoo.build (estático, feito com Zoo) usa Cage.make (estático, feito com Cage). Tire uma destas ligações: um caso de uso pode chamar os métodos um depois do outro',
    ]);
  });

  test('static methods with no loop of calls, whose entities wait for each other', () => {
    const text = `${entity('A', { 'static a()': 'uses B.b', 'static c()': '' })}${entity('B', { 'static b()': '', 'static d()': 'uses A.c' })}`;
    expect(steps(`module m\n${text}`)[0]).toStartWith(
      'A.a (static, done with A) uses B.b (static, done with B); B.d (static, done with B) uses A.c (static, done with A).',
    );
  });

  test('a static method that uses one of its own entity that is not', () => {
    const text = entity('A', { 'static a()': 'uses A.b', 'b()': '' });
    expect(steps(`module m\n${text}`)[0]).toStartWith(
      'A.a (static, done with A) uses A.b; A.b is done after A.',
    );
    expect(steps(`módulo m\n${text}`)[0]).toStartWith(
      'A.a (estático, feito com A) usa A.b; A.b é feito depois de A.',
    );
  });

  test('two links between the same items are both named', () => {
    const text = CAGE.replace('Makes."', 'Makes." {\n    uses Zoo.other\n  }').replace(
      'uses Cage.make\n  }',
      'uses Cage.make\n  }\n  static other() "Other."',
    );
    expect(steps(`module m\n${text}`)[0]).toStartWith(
      'Cage contains Zoo and Cage.make (static, done with Cage) uses Zoo.other (static, done with Zoo); Zoo.build',
    );
  });

  test('a `contains` cycle is reported alone', () => {
    const errors = errorsOf(
      `module m\nentity A "a." {\n contains B\n}\nentity B "b." {\n contains A\n}\n`,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('validate.contains-cycle');
  });

  test('a long chain is no cycle, and does not overflow', () => {
    const chain = Array.from({ length: 30 }, (_, e) =>
      entity(
        `E${e}`,
        Object.fromEntries(
          Array.from({ length: 100 }, (_, m) => {
            const next = e * 100 + m + 1;
            return [
              `m${m}()`,
              next < 3000
                ? `uses E${Math.floor(next / 100)}.m${next % 100}`
                : '',
            ];
          }),
        ),
      ),
    ).join('');
    expect(textWaves(ok(`module m\n${chain}`).ir)).toHaveLength(3001);
  }, 60_000);
});

describe('the events of a use case', () => {
  const useCase = (emits: string) => `${ZOO}
usecase close_gate "Closes." {
  when "Always."
  uses Gate.close
  ${emits}
}
`;
  test('include the ones a used method causes through its own `uses`', () => {
    expect(errorsOf(useCase('emits ZooShut'))).toEqual([]);
    expect(errorsOf(useCase(''))[0]).toContain(
      '"Zoo.shut" emits "ZooShut", so this use case must list "ZooShut" in emits',
    );
  });
});

describe('the packet', () => {
  test('shows the contract of the used method, with its values', () => {
    const section = sectionOf(ZOO, 'method:Gate.close');
    expect(section).toContain(`close(zoo: Zoo) "Closes the gate." {
  uses Zoo.shut
}

// Zoo.shut
shut(reason: Reason) "Shuts the zoo." {
  open -> shut
  emits ZooShut
  rule once "It is shut once."
    example given "a shut zoo" when "shut" then "refused"
}

value Reason "Why." { code: string }
`);
    expect(section).not.toContain('Unused');
    expect(section).not.toContain('Sign');
    const { ir, written } = ok(ZOO);
    const json = textPacket(ir, 'method:Gate.close', written);
    expect(json).toContain('"id": "event:ZooShut"');
    expect(json).toContain('"id": "invariant:Zoo/once"');
  });

  test('a method shows the data of its entity and what it uses, and a value both cite once', () => {
    const text = ZOO.replace(
      'entity Gate "The gate." {',
      'entity Gate "The gate." {\n  contains Reason\n  data { closedFor?: Reason }',
    );
    const section = sectionOf(text, 'method:Gate.close');
    const at = [
      'close(zoo: Zoo) "Closes the gate."',
      'data { closedFor?: Reason }',
      '// Zoo.shut',
      'value Reason "Why."',
    ].map((s) => section.indexOf(s));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at).not.toContain(-1);
    expect(section.split('value Reason').length - 1).toBe(1);
    expect(section).not.toContain('value Sign');
  });

  test('an entity shows what its static methods use, but not its own again', () => {
    const text = ZOO.replace(
      '  close(zoo',
      '  static make() "Makes." { uses Zoo.build, Gate.plain }\n  static plain() "Plain."\n  close(zoo',
    );
    const section = sectionOf(text, 'entity:Gate');
    expect(section).toContain('// Zoo.build\nstatic build(sign: Sign)');
    expect(section).toContain('value Sign');
    expect(section).not.toContain('// Gate.plain');
    const { ir, written } = ok(text);
    expect(textPacket(ir, 'entity:Gate', written)).toContain(
      '"id": "method:Zoo.build"',
    );
  });

  test('a use case shows the methods it uses and the ports it needs', () => {
    const section = sectionOf(
      `${ZOO}
port Zoos of Zoo "Stores zoos." {
  find(by: Unused): Zoo "Finds."
}
usecase build_zoo "Builds." {
  when "Always."
  uses Zoo.build
  needs Zoos
}
`,
      'usecase:build_zoo',
    );
    expect(section).toContain('// Zoo.build\nstatic build(sign: Sign)');
    expect(section).toContain('port Zoos of Zoo');
    expect(section).toContain('value Sign');
    expect(section).toContain('value Unused');
    expect(section).not.toContain('value Reason');
  });
});

describe('the JSON of the packet', () => {
  test('shows an entity once when several of its methods are used', () => {
    const many = ZOO.replace('uses Zoo.shut', 'uses Zoo.shut, Zoo.open').replace(
      '  shut(reason',
      '  open() "Opens."\n  shut(reason',
    );
    const { ir, written } = ok(many);
    const json = textPacket(ir, 'method:Gate.close', written)
      .split('```json\n')[1]!
      .split('\n```')[0]!;
    const { contracts } = JSON.parse(json) as { contracts: { id: string; entity?: unknown }[] };
    const of = (id: string) => contracts.find((c) => c.id === id)!.entity;
    expect(of('method:Zoo.open')).toMatchObject({ id: 'entity:Zoo' });
    expect(of('method:Zoo.shut')).toBe('entity:Zoo, as in method:Zoo.open');
  });

  test('a sibling points at the entity of the declaration', () => {
    const { ir, written } = ok(
      ZOO.replace('close(zoo: Zoo)', 'lock() "Locks."\n  close(zoo: Zoo)').replace(
        'uses Zoo.shut',
        'uses Gate.lock',
      ),
    );
    expect(textPacket(ir, 'method:Gate.close', written)).toContain(
      '"entity": "entity:Gate, as in method:Gate.close"',
    );
  });
});

describe('the code and the Delta', () => {
  const rendered = (text: string) => {
    const { delta, extras } = ok(text);
    return renderText(delta, extras, { conventions: DEFAULT_CONVENTIONS });
  };
  test('the decorator lists them sorted, and only when there are any', () => {
    const files = rendered(
      ZOO.replace('uses Zoo.shut', 'uses Zoo.shut, Zoo.build'),
    );
    const of = (name: string) =>
      files.find((f) => f.path.endsWith(`/${name}.ts`))!.content;
    expect(of('gate')).toContain(
      "uses: ['method:Zoo.build', 'method:Zoo.shut'],",
    );
    expect(of('zoo')).not.toContain('uses');
  });

  test('an added method may use one of the base, and its events count', () => {
    const base = ok(ZOO).ir;
    const delta = (uses: string[], emits: string[]): Delta => ({
      module: 'zoo',
      entities: [],
      valueObjects: [],
      ports: [],
      events: [],
      entityAdditions: [
        {
          entity: 'Gate',
          invariants: [],
          methods: [
            {
              name: 'lock',
              description: 'Locks.',
              params: [],
              returns: 'void',
              uses,
            },
          ],
        },
      ],
      useCases: [
        {
          name: 'lock_gate',
          description: 'Locks.',
          whenToUse: 'Always.',
          input: [],
          output: [],
          uses: ['method:Gate.lock'],
          emits,
        },
      ],
    });
    // Gate.close is of the base and uses Zoo.shut, which emits.
    expect(
      validateDelta(delta(['method:Gate.close'], ['ZooShut']), { base }).ok,
    ).toBe(true);
    expect(validateDelta(delta(['method:Gate.close'], []), { base }).ok).toBe(
      false,
    );
    expect(
      validateDelta(delta(['method:Gate.nope'], []), { base }),
    ).toMatchObject({
      ok: false,
      errors: [{ path: 'entityAdditions[0].methods[0].uses[0]' }],
    });
  });
});
