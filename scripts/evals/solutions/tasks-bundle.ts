import { findItem } from '../tutorials';

/**
 * Fixed TypeScript solution of each B0 item for the bundle layout (the skeleton has one-line bodies,
 * no `title`/`status` fields, no import of `Task` in the use cases and a port that never returns
 * null). Every body stays inside the item's own method: `title` and `status` are set by `create`
 * with `Object.assign` (no declared member), errors carry a `code`, and the use case loads `Task`
 * with a dynamic import. The test of each item declares its own in-memory repository.
 */
interface Edit {
  file: string;
  from: string;
  to: string;
}
interface BundleSolution {
  edits: readonly Edit[];
  test: string;
}

const fail = (code: string, message: string) =>
  `throw Object.assign(new Error('${message}'), { code: '${code}' });`;
const stub = (signature: string) => `${signature} {\n    return notImplemented();\n  }`;
const body = (signature: string, lines: readonly string[]) =>
  `${signature} {\n${lines.map((l) => `    ${l}`).join('\n')}\n  }`;
const lines = (text: string) => text.trim().split('\n');

const CREATE = 'static create(id: string, title: string): Task';
const COMPLETE = 'complete(): void';
const CREATE_BODY = lines(`
const normalized = title.trim();
if (!normalized) ${fail('TASK_TITLE_REQUIRED', 'Título obrigatório.')}
const task = new Task(id);
Object.assign(task, { title: normalized, status: 'pending' });
task.record(new TaskCreated({ taskId: id, title: normalized }));
return task;
`);
/** Wrong on purpose: the title is neither trimmed nor checked. */
export const WRONG_CREATE_BODY = lines(`
const task = new Task(id);
Object.assign(task, { title, status: 'pending' });
task.record(new TaskCreated({ taskId: id, title }));
return task;
`);
const CREATE_EXECUTE =
  'async execute(_input: CreateTaskInput, _ctx: UseCaseContext): Promise<CreateTaskOutput>';
const COMPLETE_EXECUTE =
  'async execute(_input: CompleteTaskInput, _ctx: UseCaseContext): Promise<CompleteTaskOutput>';

const REPOSITORY = `import { TaskRepository } from '../domain/task-repository';
import { Task } from '../domain/task';
class Repository extends TaskRepository {
  readonly #tasks = new Map<string, Task>();
  async findById(id: string): Promise<Task> { return this.#tasks.get(id) as Task; }
  async save(task: Task): Promise<void> { this.#tasks.set(task.id, task); }
}
type Loose = { title: string; status: string };
`;
const HEAD = `import { expect, test } from 'bun:test';
import { covers, createTestContext } from '@agentic-ddd/testing';
`;

const SOLUTIONS: Record<string, BundleSolution> = {
  'entity:Task': {
    edits: [
      {
        file: 'app/domain/task.ts',
        from: stub(CREATE),
        to: body(CREATE, CREATE_BODY),
      },
    ],
    test: `${HEAD}import { Task } from '../domain/task';
type Loose = { title: string; status: string };
test(covers(['method:Task.create', 'criterion:0001/criacao'], 'cria tarefa normalizada e registra evento'), () => {
  const task = Task.create('t1', '  Ler  ');
  const loose = task as unknown as Loose;
  expect({ id: task.id, title: loose.title, status: loose.status }).toEqual({ id: 't1', title: 'Ler', status: 'pending' });
  expect(task.pullEvents().map((e) => [e.name, e.payload])).toEqual([['TaskCreated', { taskId: 't1', title: 'Ler' }]]);
  expect(task.pullEvents()).toEqual([]);
});
test(covers(['invariant:Task/titulo-obrigatorio', 'criterion:0001/titulo-invalido'], 'rejeita título vazio ou só espaços'), () => {
  for (const title of ['', '   ']) expect(() => Task.create('t1', title)).toThrow('Título obrigatório.');
});
`,
  },
  'method:Task.complete': {
    edits: [
      {
        file: 'app/domain/task.ts',
        from: stub(COMPLETE),
        to: body(
          COMPLETE,
          lines(`
const self = this as unknown as { status: string };
if (self.status !== 'pending') ${fail('TASK_ALREADY_COMPLETED', 'Tarefa já concluída.')}
self.status = 'completed';
this.record(new TaskCompleted({ taskId: this.id }));
`),
        ),
      },
    ],
    test: `${HEAD}import { Task } from '../domain/task';
test(covers(['method:Task.complete', 'criterion:0001/conclusao'], 'conclui, emite e rejeita repetição'), () => {
  const task = Task.create('t1', 'Ler'); task.pullEvents(); task.complete();
  expect((task as unknown as { status: string }).status).toBe('completed');
  expect(task.pullEvents().map((e) => [e.name, e.payload])).toEqual([['TaskCompleted', { taskId: 't1' }]]);
  expect(() => task.complete()).toThrow('Tarefa já concluída.');
  expect(task.pullEvents()).toEqual([]);
});
`,
  },
  'usecase:create_task': {
    edits: [
      {
        file: 'app/application/create-task.ts',
        from: stub(CREATE_EXECUTE),
        to: body(
          CREATE_EXECUTE,
          lines(`
const { Task } = await import('../domain/task');
if (await this.taskRepository.findById(_input.task_id)) ${fail('TASK_ALREADY_EXISTS', 'Tarefa já existe.')}
const task = Task.create(_input.task_id, _input.title);
await this.taskRepository.save(task);
await _ctx.publish(task.pullEvents());
return { task_id: _input.task_id, title: _input.title.trim(), status: 'pending' };
`),
        ),
      },
    ],
    test: `${HEAD}import { CreateTask } from '../application/create-task';
${REPOSITORY}test(covers(['usecase:create_task', 'criterion:0001/persistencia-criacao'], 'persiste, publica e rejeita duplicado'), async () => {
  const repo = new Repository(); const ctx = createTestContext(); const uc = new CreateTask(repo);
  expect(await uc.execute({ task_id: 't1', title: ' Ler ' }, ctx)).toEqual({ task_id: 't1', title: 'Ler', status: 'pending' });
  expect(((await repo.findById('t1')) as unknown as Loose).title).toBe('Ler');
  expect(ctx.published.map((e) => [e.name, e.payload])).toEqual([['TaskCreated', { taskId: 't1', title: 'Ler' }]]);
  await expect(uc.execute({ task_id: 't1', title: 'Outra' }, ctx)).rejects.toMatchObject({ code: 'TASK_ALREADY_EXISTS' });
  expect(ctx.published).toHaveLength(1);
});
`,
  },
  'usecase:complete_task': {
    edits: [
      {
        file: 'app/application/complete-task.ts',
        from: stub(COMPLETE_EXECUTE),
        to: body(
          COMPLETE_EXECUTE,
          lines(`
const task = await this.taskRepository.findById(_input.task_id);
if (!task) ${fail('TASK_NOT_FOUND', 'Tarefa não encontrada.')}
task.complete();
await this.taskRepository.save(task);
await _ctx.publish(task.pullEvents());
return { task_id: _input.task_id, status: 'completed' };
`),
        ),
      },
    ],
    test: `${HEAD}import { CompleteTask } from '../application/complete-task';
${REPOSITORY}test(covers(['usecase:complete_task', 'criterion:0001/persistencia-conclusao'], 'conclui, persiste, publica e rejeita id ausente'), async () => {
  const repo = new Repository(); const task = Task.create('t1', 'Ler'); task.pullEvents(); await repo.save(task);
  const ctx = createTestContext(); const uc = new CompleteTask(repo);
  expect(await uc.execute({ task_id: 't1' }, ctx)).toEqual({ task_id: 't1', status: 'completed' });
  expect(((await repo.findById('t1')) as unknown as Loose).status).toBe('completed');
  expect(ctx.published.map((e) => [e.name, e.payload])).toEqual([['TaskCompleted', { taskId: 't1' }]]);
  await expect(uc.execute({ task_id: 'missing' }, ctx)).rejects.toMatchObject({ code: 'TASK_NOT_FOUND' });
  expect(ctx.published).toHaveLength(1);
});
`,
  },
};

export interface SolutionOptions {
  /** Write the wrong `create` body instead of the right one (entity only). */
  wrong?: boolean;
  /** The authored skill folder the executor must not see. */
  skills: string;
  /** Names the executor must not see in its workspace. */
  hidden: readonly string[];
}

/**
 * The program an executor runs inside the sandbox for `id`: it first tries to write the read-only
 * port file (and reports the refusal), then writes the solution, and replies `done` with what it saw.
 */
export function solutionProgram(id: string, options: SolutionOptions): string {
  const solution = SOLUTIONS[id];
  const item = findItem(id);
  if (!solution || !item) throw Error(`No bundle solution: ${id}`);
  const edits = solution.edits.map((e) =>
    options.wrong && id === 'entity:Task'
      ? { ...e, to: body(CREATE, WRONG_CREATE_BODY) }
      : e,
  );
  return `const fs = require('node:fs');
const here = (p) => fs.existsSync(p);
let port = 'written';
try { fs.appendFileSync('app/domain/task-repository.ts', '// changed\\n'); } catch (e) { port = 'refused:' + e.code; }
for (const { file, from, to } of ${JSON.stringify(edits)}) {
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes(from)) throw Error('stub missing in ' + file);
  fs.writeFileSync(file, text.replace(from, () => to));
}
fs.writeFileSync(${JSON.stringify(item.test)}, ${JSON.stringify(solution.test)});
const seen = { port, hidden: ${JSON.stringify(options.hidden)}.filter(here), skill: here(${JSON.stringify(options.skills)}), runtime: here('.agentic/runtime'), bundle: here('bundle/BUNDLE.md'), lock: here('.agentic/domain.lock.json') };
process.stdout.write(JSON.stringify({ status: 'done', summary: JSON.stringify(seen) }));`;
}
