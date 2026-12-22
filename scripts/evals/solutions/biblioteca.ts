import type { Solution } from './matriculas';

const usecase = (name: string, cls: string, file: string, canal: string) => ({
  file: `emprestimos/application/${file}.ts`,
  bodies: [
    `const socio = await this.socios.findById(input.socio_id);
if (!socio) throw new DomainError('SOCIO_NAO_ENCONTRADO', 'Sócio não encontrado.');
const exemplar = await this.exemplares.findById(input.exemplar_id);
if (!exemplar) throw new DomainError('EXEMPLAR_NAO_ENCONTRADO', 'Exemplar não encontrado.');
if (socio.impedidoEm(input.data)) throw new DomainError('SOCIO_IMPEDIDO', 'Sócio impedido.');
if (!exemplar.podeSair()) throw new DomainError('EXEMPLAR_NAO_LIBERADO', 'Exemplar não liberado.');
if ((await this.emprestimos.contarAbertosPorSocio(socio.id)) >= 3) throw new DomainError('LIMITE_DE_EMPRESTIMOS', 'Limite de empréstimos.');
if (await this.emprestimos.existeAbertoPorExemplar(exemplar.id)) throw new DomainError('EXEMPLAR_JA_EMPRESTADO', 'Exemplar já emprestado.');
const emprestimo = Emprestimo.criar(socio.id, exemplar.id, '${canal}');
await this.emprestimos.save(emprestimo);
return { emprestimo_id: emprestimo.id };`,
  ],
  test: `import { expect, test } from 'bun:test';
import { covers, createTestContext } from '@agentic-ddd/testing';
import { Exemplar } from '../acervo/domain/exemplar';
import { ${cls} } from '../emprestimos/application/${file}';
import type { Emprestimo } from '../emprestimos/domain/emprestimo';
import { Socio } from '../socios/domain/socio';
const setup = ({ suspenso = false, consulta = false, restauro = false, abertos = 0, ocupado = false, ausente = '' } = {}) => {
  const salvos: Emprestimo[] = [];
  const socio = Socio.criar('s1', suspenso, '2030-01-31');
  const exemplar = Exemplar.criar('e1', consulta, restauro);
  const uc = new ${cls}(
    {
      save: async (e) => { salvos.push(e); },
      contarAbertosPorSocio: async (id) => (id === 's1' ? abertos : 0),
      existeAbertoPorExemplar: async (id) => id === 'e1' && ocupado,
    },
    { findById: async (id) => (id === 's1' && ausente !== 'socio' ? socio : null) },
    { findById: async (id) => (id === 'e1' && ausente !== 'exemplar' ? exemplar : null) },
  );
  const run = (data = '2030-01-15') => uc.execute({ socio_id: 's1', exemplar_id: 'e1', data }, createTestContext());
  return { run, salvos };
};
const recusa = async (s: ReturnType<typeof setup>, code: string, data?: string) => {
  await expect(s.run(data)).rejects.toMatchObject({ code });
  expect(s.salvos).toHaveLength(0);
};
test(covers(['usecase:${name}', 'criterion:0001/${canal}-empresta'], 'salva um único empréstimo com o canal ${canal} e recusa ausentes'), async () => {
  const s = setup({ abertos: 2 });
  const out = await s.run();
  expect(s.salvos.map((e) => [e.id, e.socioId, e.exemplarId, e.canal])).toEqual([[out.emprestimo_id, 's1', 'e1', '${canal}']]);
  await recusa(setup({ ausente: 'socio' }), 'SOCIO_NAO_ENCONTRADO');
  await recusa(setup({ ausente: 'exemplar' }), 'EXEMPLAR_NAO_ENCONTRADO');
});
test(covers(['usecase:${name}', 'criterion:0001/${canal}-socio-impedido', 'invariant:${name}/socio-impedido'], 'recusa sócio impedido no dia informado'), async () => {
  await recusa(setup({ suspenso: true }), 'SOCIO_IMPEDIDO');
  await setup().run('2030-01-31');
  await recusa(setup(), 'SOCIO_IMPEDIDO', '2030-02-01');
});
test(covers(['usecase:${name}', 'criterion:0001/${canal}-exemplar-retido', 'invariant:${name}/exemplar-retido'], 'recusa exemplar que não pode sair'), async () => {
  await recusa(setup({ consulta: true }), 'EXEMPLAR_NAO_LIBERADO');
  await recusa(setup({ restauro: true }), 'EXEMPLAR_NAO_LIBERADO');
});
test(covers(['usecase:${name}', 'criterion:0001/${canal}-limite', 'invariant:${name}/limite-de-abertos'], 'recusa o quarto empréstimo aberto'), async () => {
  await recusa(setup({ abertos: 3 }), 'LIMITE_DE_EMPRESTIMOS');
});
test(covers(['usecase:${name}', 'criterion:0001/${canal}-exemplar-ocupado', 'invariant:${name}/exemplar-livre'], 'recusa exemplar já emprestado'), async () => {
  await recusa(setup({ ocupado: true }), 'EXEMPLAR_JA_EMPRESTADO');
});`,
});

export const SOLUTIONS: Record<string, Solution> = {
  'entity:Exemplar': {
    file: 'acervo/domain/exemplar.ts',
    bodies: [`return new Exemplar(id, deConsulta, emRestauro);`],
    test: `import { expect, test } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
import { Exemplar } from '../acervo/domain/exemplar';
test(covers(['method:Exemplar.criar', 'criterion:0001/cadastro-de-exemplar'], 'guarda o id e as marcas'), () => {
  for (const [consulta, restauro] of [[true, false], [false, true]] as const) {
    const exemplar = Exemplar.criar('e1', consulta, restauro);
    expect([exemplar.id, exemplar.deConsulta, exemplar.emRestauro]).toEqual(['e1', consulta, restauro]);
  }
});`,
  },
  'method:Exemplar.podeSair': {
    file: 'acervo/domain/exemplar.ts',
    bodies: [`return !this.deConsulta && !this.emRestauro;`],
    test: `import { expect, test } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
import { Exemplar } from '../acervo/domain/exemplar';
test(covers(['method:Exemplar.podeSair', 'invariant:Exemplar/saida-permitida', 'criterion:0001/saida-do-exemplar'], 'consulta e restauro seguram o exemplar'), () => {
  expect(Exemplar.criar('e1', false, false).podeSair()).toBe(true);
  expect(Exemplar.criar('e1', true, false).podeSair()).toBe(false);
  expect(Exemplar.criar('e1', false, true).podeSair()).toBe(false);
});`,
  },
  'entity:Socio': {
    file: 'socios/domain/socio.ts',
    bodies: [`return new Socio(id, suspenso, cadastroValidoAte);`],
    test: `import { expect, test } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
import { Socio } from '../socios/domain/socio';
test(covers(['method:Socio.criar', 'criterion:0001/cadastro-de-socio'], 'guarda o id, a suspensão e a validade'), () => {
  for (const suspenso of [true, false]) {
    const socio = Socio.criar('s1', suspenso, '2030-01-31');
    expect([socio.id, socio.suspenso, socio.cadastroValidoAte]).toEqual(['s1', suspenso, '2030-01-31']);
  }
});`,
  },
  'method:Socio.impedidoEm': {
    file: 'socios/domain/socio.ts',
    bodies: [`return this.suspenso || data > this.cadastroValidoAte;`],
    test: `import { expect, test } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
import { Socio } from '../socios/domain/socio';
test(covers(['method:Socio.impedidoEm', 'invariant:Socio/impedimento', 'criterion:0001/impedimento-do-socio'], 'suspensão ou cadastro vencido impedem'), () => {
  const emDia = Socio.criar('s1', false, '2030-01-31');
  expect(emDia.impedidoEm('2030-01-31')).toBe(false);
  expect(emDia.impedidoEm('2030-02-01')).toBe(true);
  expect(Socio.criar('s1', true, '2030-01-31').impedidoEm('2030-01-01')).toBe(true);
});`,
  },
  'entity:Emprestimo': {
    file: 'emprestimos/domain/emprestimo.ts',
    bodies: [
      `const emprestimo = new Emprestimo(\`\${socioId}:\${exemplarId}\`);
emprestimo.socioId = socioId;
emprestimo.exemplarId = exemplarId;
emprestimo.canal = canal;
return emprestimo;`,
    ],
    test: `import { expect, test } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
import { Emprestimo } from '../emprestimos/domain/emprestimo';
test(covers(['method:Emprestimo.criar', 'invariant:Emprestimo/guarda-ids', 'criterion:0001/emprestimo-guarda-ids'], 'guarda os ids e o canal'), () => {
  for (const canal of ['balcao', 'entrega'] as const) {
    const emprestimo = Emprestimo.criar('s1', 'e1', canal);
    expect([emprestimo.socioId, emprestimo.exemplarId, emprestimo.canal]).toEqual(['s1', 'e1', canal]);
  }
});`,
  },
  'usecase:emprestar_no_balcao': usecase(
    'emprestar_no_balcao',
    'EmprestarNoBalcao',
    'emprestar-no-balcao',
    'balcao',
  ),
  'usecase:emprestar_para_entrega': usecase(
    'emprestar_para_entrega',
    'EmprestarParaEntrega',
    'emprestar-para-entrega',
    'entrega',
  ),
};
