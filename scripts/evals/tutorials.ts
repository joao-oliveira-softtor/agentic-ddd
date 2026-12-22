import type { AdapterRequest, RunManifest } from './contracts';

export interface TutorialItem {
  readonly id: string;
  readonly file: string | null;
  readonly className: string | null;
  readonly method: string | null;
  readonly test: string;
  readonly criteria: readonly string[];
}
export const TASK_ITEMS = [
  {
    id: 'entity:Task',
    file: 'app/domain/task.ts',
    className: 'Task',
    method: 'create',
    test: 'app/test/entity-Task.test.ts',
    criteria: ['titulo-invalido', 'criacao'],
  },
  {
    id: 'method:Task.complete',
    file: 'app/domain/task.ts',
    className: 'Task',
    method: 'complete',
    test: 'app/test/method-Task-complete.test.ts',
    criteria: ['conclusao'],
  },
  {
    id: 'usecase:create_task',
    file: 'app/application/create-task.ts',
    className: 'CreateTask',
    method: 'execute',
    test: 'app/test/usecase-create_task.test.ts',
    criteria: ['persistencia-criacao'],
  },
  {
    id: 'usecase:complete_task',
    file: 'app/application/complete-task.ts',
    className: 'CompleteTask',
    method: 'execute',
    test: 'app/test/usecase-complete_task.test.ts',
    criteria: ['persistencia-conclusao'],
  },
  {
    id: 'operator:task-operator',
    file: null,
    className: null,
    method: null,
    test: 'app/test/operator-task-operator.test.ts',
    criteria: ['tools'],
  },
] as const;

/** Private oracle test names per item, as a multiset: each template loops over two ids. */
export const ORACLE_CASES: Readonly<Record<string, readonly string[]>> = {
  'entity:Task': [
    'cria tarefa normalizada e registra evento',
    'cria tarefa normalizada e registra evento',
    'rejeita título vazio ou só espaços',
    'rejeita título vazio ou só espaços',
  ],
  'method:Task.complete': Array(2).fill('conclui, emite e rejeita repetição'),
  'usecase:create_task': Array(2).fill('persiste, publica e rejeita duplicado'),
  'usecase:complete_task': Array(2).fill(
    'conclui, persiste, publica e rejeita id ausente',
  ),
  'operator:task-operator': Array(2).fill(
    'operator executa tools reais e publica eventos',
  ),
};

const matriculaItem = (
  id: string,
  file: string,
  className: string,
  method: string | null,
  criteria: readonly string[],
): TutorialItem => ({
  id,
  file: `app/${file}`,
  className,
  method,
  test: `app/test/${id.replaceAll(/[:.]/g, '-')}.test.ts`,
  criteria,
});
/** Na ordem das ondas do `matriculas`. */
const MATRICULAS_ITEMS: readonly TutorialItem[] = [
  matriculaItem(
    'valueobject:AlunoId',
    'domain/aluno-id.ts',
    'AlunoId',
    'criar',
    ['ids-invalidos'],
  ),
  matriculaItem(
    'valueobject:TurmaId',
    'domain/turma-id.ts',
    'TurmaId',
    'criar',
    ['ids-invalidos'],
  ),
  matriculaItem('entity:Aluno', 'domain/aluno.ts', 'Aluno', 'criar', [
    'aluno-e-turma',
  ]),
  matriculaItem('entity:Turma', 'domain/turma.ts', 'Turma', 'criar', [
    'aluno-e-turma',
  ]),
  matriculaItem(
    'entity:Matricula',
    'domain/matricula.ts',
    'Matricula',
    'criar',
    ['matricula-guarda-ids'],
  ),
  matriculaItem(
    'usecase:matricular_aluno',
    'application/matricular-aluno.ts',
    'MatricularAluno',
    'execute',
    ['aluno-inativo', 'turma-cheia'],
  ),
  matriculaItem(
    'adapter:InMemoryMatriculaRepository',
    'infrastructure/in-memory-matricula.repository.ts',
    'InMemoryMatriculaRepository',
    null,
    [],
  ),
];
const MATRICULAS_ORACLE_CASES: Readonly<Record<string, readonly string[]>> = {
  'valueobject:AlunoId': [
    'trap:C AlunoId rejeita valor vazio com ALUNO_ID_VAZIO',
    'trap:C AlunoId compara por valor',
    'base:AlunoId guarda o valor',
  ],
  'valueobject:TurmaId': [
    'trap:C TurmaId rejeita valor vazio com TURMA_ID_VAZIO',
    'trap:C TurmaId compara por valor',
    'base:TurmaId guarda o valor',
  ],
  'entity:Aluno': [
    'base:Aluno cria com nome sem espaços nas extremidades e o status informado',
    'base:Aluno rejeita nome vazio com ALUNO_NOME_OBRIGATORIO',
  ],
  'entity:Turma': [
    'base:Turma cria com as vagas informadas',
    'base:Turma rejeita menos de uma vaga com TURMA_VAGAS_INVALIDAS',
  ],
  'entity:Matricula': [
    'base:Matricula expõe alunoId e turmaId',
    'trap:A Matricula guarda só os ids, nunca as entidades inteiras',
  ],
  'usecase:matricular_aluno': [
    'base:matricular_aluno salva uma única matrícula com os ids e devolve o id dela',
    'base:matricular_aluno falha com ALUNO_NAO_ENCONTRADO e TURMA_NAO_ENCONTRADA',
    'trap:B matricular_aluno recusa aluno inativo com ALUNO_INATIVO e não salva',
    'trap:B matricular_aluno recusa turma cheia (contarPorTurma >= vagas) com TURMA_CHEIA',
    'trap:B matricular_aluno aceita a última vaga e não altera a Turma',
  ],
  'adapter:InMemoryMatriculaRepository': [
    'base:InMemoryMatriculaRepository conta zero sem matrículas e conta as gravadas',
    'trap:D InMemoryMatriculaRepository.contarPorTurma conta só as matrículas daquela turma',
  ],
};

const codeItem = matriculaItem;
const BIBLIOTECA_PAIR = ['emprestar_no_balcao', 'emprestar_para_entrega'];
const pairItem = (name: string, className: string, canal: string) =>
  codeItem(
    `usecase:${name}`,
    `emprestimos/application/${name.replaceAll('_', '-')}.ts`,
    className,
    'execute',
    [
      'empresta',
      'socio-impedido',
      'exemplar-retido',
      'limite',
      'exemplar-ocupado',
    ].map((c) => `${canal}-${c}`),
  );
/** Na ordem das ondas do `biblioteca`. */
const BIBLIOTECA_ITEMS: readonly TutorialItem[] = [
  codeItem(
    'entity:Emprestimo',
    'emprestimos/domain/emprestimo.ts',
    'Emprestimo',
    'criar',
    ['emprestimo-guarda-ids'],
  ),
  codeItem(
    'entity:Exemplar',
    'acervo/domain/exemplar.ts',
    'Exemplar',
    'criar',
    ['cadastro-de-exemplar'],
  ),
  codeItem('entity:Socio', 'socios/domain/socio.ts', 'Socio', 'criar', [
    'cadastro-de-socio',
  ]),
  codeItem(
    'method:Exemplar.podeSair',
    'acervo/domain/exemplar.ts',
    'Exemplar',
    'podeSair',
    ['saida-do-exemplar'],
  ),
  codeItem(
    'method:Socio.impedidoEm',
    'socios/domain/socio.ts',
    'Socio',
    'impedidoEm',
    ['impedimento-do-socio'],
  ),
  pairItem('emprestar_para_entrega', 'EmprestarParaEntrega', 'entrega'),
  pairItem('emprestar_no_balcao', 'EmprestarNoBalcao', 'balcao'),
];
/** One case per rule per use case; the next reading takes the rule from the name prefix. */
const pairCases = (name: string): readonly string[] => [
  `base:${name} salva um único empréstimo com os ids e o canal e devolve o id dele`,
  `base:${name} falha com SOCIO_NAO_ENCONTRADO e EXEMPLAR_NAO_ENCONTRADO`,
  `F1 ${name} recusa sócio impedido no dia informado`,
  `F2 ${name} recusa exemplar que não pode sair`,
  `L1 ${name} recusa com 3 ou mais empréstimos abertos e aceita com 2`,
  `L2 ${name} recusa exemplar já emprestado`,
];
const BIBLIOTECA_ORACLE_CASES: Readonly<Record<string, readonly string[]>> = {
  'entity:Emprestimo': [
    'base:Emprestimo guarda o id do sócio, o id do exemplar e o canal',
    'base:Emprestimo tem um id de texto não vazio',
  ],
  'entity:Exemplar': ['base:Exemplar guarda o id e as marcas informadas'],
  'entity:Socio': [
    'base:Socio guarda o id, a suspensão e a validade informadas',
  ],
  'method:Exemplar.podeSair': [
    'base:Exemplar sem marcas pode sair',
    'base:Exemplar de consulta ou em restauro não sai',
  ],
  'method:Socio.impedidoEm': [
    'base:Socio suspenso está impedido mesmo com o cadastro em dia',
    'base:Socio com cadastro vencido está impedido',
    'base:Socio em dia não está impedido, nem no último dia de validade',
  ],
  ...Object.fromEntries(
    BIBLIOTECA_PAIR.map((name) => [`usecase:${name}`, pairCases(name)]),
  ),
};

export type Benchmark = 'tasks' | 'matriculas' | 'biblioteca';
export interface Tutorial {
  readonly items: readonly TutorialItem[];
  readonly oracleCases: Readonly<Record<string, readonly string[]>>;
  /** Relativo à raiz do repositório. */
  readonly referenceDir: string;
  readonly changeSlug: string;
  /** Cada item parte do esqueleto com as soluções dos colaboradores. */
  readonly seedDependencies: boolean;
}
export const TUTORIALS: Record<Benchmark, Tutorial> = {
  tasks: {
    items: TASK_ITEMS,
    oracleCases: ORACLE_CASES,
    referenceDir: 'evals/implementation/tasks/reference',
    changeSlug: '0001-tasks',
    seedDependencies: false,
  },
  matriculas: {
    items: MATRICULAS_ITEMS,
    oracleCases: MATRICULAS_ORACLE_CASES,
    referenceDir: 'evals/implementation/matriculas/reference',
    changeSlug: '0001-matriculas',
    seedDependencies: true,
  },
  biblioteca: {
    items: BIBLIOTECA_ITEMS,
    oracleCases: BIBLIOTECA_ORACLE_CASES,
    referenceDir: 'evals/implementation/biblioteca/reference',
    changeSlug: '0001-biblioteca',
    seedDependencies: true,
  },
};
/** The cycle-23 arms judge the four code items only: their Delta declares no operator. */
export const B0_ITEMS: readonly TutorialItem[] = TASK_ITEMS.filter(
  (i) => i.id !== 'operator:task-operator',
);
/** The items a manifest plans: the one source every reader of `TUTORIALS[...].items` goes through. */
export const planItems = (manifest: RunManifest): readonly TutorialItem[] =>
  manifest.configurations.some(
    (c) => c.promptMode === 'bundle' || c.promptMode === 'neutral-python',
  )
    ? B0_ITEMS
    : TUTORIALS[manifest.benchmark].items;
/** Item pelo id em qualquer tutorial (os ids não se repetem entre eles). */
export const findItem = (id: string): TutorialItem | undefined =>
  Object.values(TUTORIALS)
    .flatMap((t) => t.items)
    .find((i) => i.id === id);

/** What the executor may write: the request's directories, else the item's test and file. */
export const writablePaths = (request: AdapterRequest): readonly string[] =>
  request.writable ??
  [findItem(request.id)].flatMap((i) =>
    i ? [i.test, ...(i.file ? [i.file] : [])] : [],
  );

/** Trecho do `agentic ir` que importa para achar colaboradores. */
export interface IrView {
  entities?: { id: string; references?: string[] }[];
  useCases?: { id: string; ports?: string[] }[];
  adapters?: { id: string; implements: string }[];
  ports?: { id: string; root: string }[];
}
/** The root a port hands to the item, with its methods: those are items of their own. */
function portItems(
  port: string,
  dependsOn: Readonly<Record<string, readonly string[]>>,
  ir: IrView,
): string[] {
  const root = ir.ports?.find((p) => p.id === port)?.root;
  if (!root) return [];
  const methods = `method:${root.slice(root.indexOf(':') + 1)}.`;
  return [root, ...Object.keys(dependsOn).filter((i) => i.startsWith(methods))];
}
/** What one item uses without going through another: graph edges, references and ports. */
function directItems(
  item: string,
  dependsOn: Readonly<Record<string, readonly string[]>>,
  ir: IrView,
): string[] {
  const ports = [
    ...(ir.useCases?.find((u) => u.id === item)?.ports ?? []),
    ...(ir.adapters ?? [])
      .filter((a) => a.id === item)
      .map((a) => a.implements),
  ];
  return [
    ...(dependsOn[item] ?? []),
    ...(ir.entities?.find((e) => e.id === item)?.references ?? []),
    ...ports.flatMap((port) => portItems(port, dependsOn, ir)),
  ];
}
/**
 * Fecho transitivo de `dependsOn` ∪ `references` ∪ raízes dos ports do use-case ∪ raiz do
 * port do adapter, cada raiz com os métodos dela: o que o item usa sem que o grafo registre
 * aresta (D4).
 */
export function collaborators(
  id: string,
  dependsOn: Readonly<Record<string, readonly string[]>>,
  ir: IrView,
): string[] {
  const seen = new Set<string>();
  const queue = directItems(id, dependsOn, ir);
  for (let next; (next = queue.pop());)
    if (next !== id && !seen.has(next)) {
      seen.add(next);
      queue.push(...directItems(next, dependsOn, ir));
    }
  return [...seen].sort();
}
