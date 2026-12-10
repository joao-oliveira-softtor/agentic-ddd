# Plano: operator como caixa de ferramentas, até um chat real criar e confirmar pedidos

> **Para quem executa:** SUB-SKILL OBRIGATÓRIA: `superpowers:subagent-driven-development` (recomendada) ou `superpowers:executing-plans`, tarefa por tarefa. Passos com caixa (`- [ ]`) para acompanhar. Toda tarefa que escreve código segue a ub-mode (First Make it Work, Then Make it Right, Practice) e a solução mínima, sem ampliar o escopo.

> Situação: plano escrito em 2026-12-10 pelo gestor da #294, sobre `origin/main` = `f066b08` (v0.8.2), antes de qualquer código. O resultado da revisão EGM está na seção "Veredito da revisão EGM". Linhas de código citadas valem para `f066b08`; o nome da função citada ao lado é a referência estável.

**Objetivo:** expor cada caso de uso de um operator como ferramenta do Runtime MCP, com limites e aprovação, ao lado da ferramenta por mensagem (que não muda), até um Claude Code real criar e confirmar pedidos no `examples/orders`. Sem versão, tag, release ou npm.

**Arquitetura:** três PRs, uma por issue: #295 (framework, com spec, ADR e este plano), #296 (servidor do orders e emissor, empilhada sobre a #295) e #297 (ROADMAP, só doc, depois da prova). Desenho em `docs/superpowers/specs/2026-12-10-operator-ferramentas-por-caso-de-uso-design.md` (abaixo, "a spec") e em `docs/adr/ADR-0015.md`.

**Tecnologia:** Bun (`bun test`, `bun run typecheck`, `bun run lint`, `bun run build`), TypeScript, NestJS com `@nestbun/platform`, `@modelcontextprotocol/server`, `jose`, `zod` 4; `gh` e git por HTTPS; `claude` 2.1.341 para a prova.

**Fontes:** as issues #294 a #297; as decisões do dono de 2026-12-09 e 2026-12-10 (citadas na #294); as decisões D1 a D14 da sessão que coordena (2026-12-10), no comentário "Decisões para revisão" da #294; a leitura do código em `f066b08`.

## Termos usados neste plano

- **Operator:** classe declarada com `@Operator` que agrupa casos de uso que um agente pode usar, com `instructions`, `limits` (`maxSteps`, `timeoutMs`) e `requiresApproval`. **Caso de uso:** classe `@AgentUseCase` com esquema zod de entrada e saída. **Laço:** `runOperator` em `src/runtime/run.ts`, que conversa com o `LlmPort` da aplicação e executa os casos de uso que ele pede.
- **Runtime MCP:** o servidor MCP por HTTP de `src/mcp/runtime-http.ts`, montado no Nest por `AgenticHttpModule.forRoot`. **`operatorAllowlist`:** opção obrigatória com os nomes de operator que ele pode expor. **`includeEvents`:** opção que acrescenta os eventos de domínio à resposta. **`resolveContext`:** função opcional da aplicação que recebe as claims do token e devolve um contexto; na ferramenta por mensagem o contexto vai para o LLM da aplicação; se ela lança, a chamada é recusada. **`ApprovalPort`:** porta da aplicação que aprova ou nega um caso de uso protegido; sem ela, o padrão nega.
- **`mcp:demo`:** `bun run mcp:demo` (`scripts/mcp-demo.ts`, doc em `docs/mcp-remote-demo.md`), demonstração local do Domain MCP com um emissor de token próprio; `--keep-alive` deixa o servidor no ar e imprime um token de 10 minutos.
- **Numeração:** D1 a D14 são as decisões da sessão que coordena (seção "Decisões de desenho"); o ADR-0015 tem a numeração própria dele (D1 a D7), sempre citada como "ADR-0015, D<n>". G1 a G10 são escolhas do gestor, listadas em "Sem pedido por trás".
- **Ferramenta por mensagem:** a ferramenta de hoje, uma por operator, entrada `{"message": string}`; o LLM da aplicação escolhe os casos de uso.
- **Ferramenta por caso de uso:** a nova, `<operator>__<caso_de_uso>`; o modelo do cliente chama o caso de uso direto.
- **A opção:** `useCaseTools`, booleana, em `RuntimeMcpOptions` (e portanto em `AgenticHttpModule.forRoot`).
- **Resposta uniforme:** o erro de protocolo JSON-RPC `{ code: -32602, message: 'Unknown tool' }`, feito por `unknownTool()` em `src/mcp/runtime-http.ts:54-55`. É a mesma para operator ausente, fora da allowlist ou sem permissão, e não revela qual dos três.
- **Erro genérico:** o erro de protocolo `{ code: -32603, message: 'Internal error' }`, feito por `internalError()` em `src/mcp/runtime-http.ts:58-59`, sem texto do erro original.
- **Gestor:** o agente (Opus) que conduz a frente. **Operário:** subagente `sonnet` (padrão) ou `haiku` (tarefa mecânica com brief completo), sempre com `model` explícito.
- **Trava:** `flock /tmp/agentic-ddd-medicao.lock <comando>`: põe os comandos pesados em fila, porque mais de um agente usa a máquina.
- **PR empilhada:** PR cuja base é a branch de outra PR ainda aberta, para o diff mostrar só o que é dela.
- **ub-mode:** a disciplina de código do dono: fazer funcionar, depois deixar certo (as três ferramentas abaixo), e registrar na PR uma seção "ub-mode" com o resultado de cada uma por arquivo.
- **Ferramentas do gate:** `crapper` mede o risco de cada função (complexidade cruzada com cobertura; tem de ficar abaixo de 10); `dryer` acha código repetido (score >= 0,8 não pode entrar); `mutator` muda o código de propósito e confere se algum teste falha (mutante que sobrevive é teste faltando ou mudança equivalente, explicada); `code-review` e `security-audit` são as skills de revisão de código e de segurança; `babysit-pr` acompanha CI e comentários da PR até fechar; `bun run agentic verify 0001` é a verificação da mudança de exemplo do repositório (esperado `done`); `verify.test` é a lista de testes do `agentic.config.ts`.

## Decisões de desenho (resumo; texto completo na #294 e na spec)

| ID | Decisão (sessão que coordena, 2026-12-10) |
|---|---|
| D1 | Nome `<operator>__<caso_de_uso>`; com a opção ligada, a subida recusa nome fora de `^[A-Za-z0-9_-]{1,128}$` e colisão de nomes (inclusive com ferramenta por mensagem). |
| D2 | Desligado por padrão, uma opção booleana; mesma allowlist e mesma permissão `operator:run:<nome>[:<módulo>]`; sem a opção, tudo igual a hoje. |
| D3 | Limite = `limits.timeoutMs` do operator por chamada; `maxSteps` não se aplica; nenhum número novo. |
| D4 | Tempo esgotado = "resultado desconhecido; confira antes de repetir"; sinal abortado como hoje; o laço não muda. |
| D5 | Mesmo `ApprovalPort` e mesmo pedido do laço, `runId` novo por chamada, `approval_denied` sem `reason`; a ferramenta protegida continua listada. |
| D6 | Sem permissão, fora da allowlist ou inexistente: resposta uniforme byte a byte. Entrada inválida: `path` e `message` de cada erro. Erro de domínio: `code` e `message`. Resto: erro genérico. |
| D7 | O orders deixa as duas portas no ar; `src/app.module.ts` e `test/app.test.ts` intactos; servidor sobe por script no esquema do `mcp:demo`, sem cópia. |
| D8 | Três fatias, uma issue e uma PR cada. |
| D9 | Entrada que não é objeto: a subida falha com erro claro. |
| D10 | `resolveContext` roda antes do caso de uso e recusa do mesmo jeito; valor descartado; o ADR diz o modelo de confiança. |
| D11 | Mesmo envelope da ferramenta por mensagem; recusas com `isError: true` e `code`. |
| D12 | A PR da #295 só é mergeada depois do ensaio do chat na branch da #296. |
| D13 | Lista de fatias com as issues agora; número de PR quando ela abrir. |
| D14 | O comentário de `create-order.ts:80` só fica registrado na #294. |
| D15 | A validação de nome e de esquema mora na função que monta a lista das ferramentas novas e roda na subida e a cada pedido; erro de configuração num pedido responde erro, nunca omite nem executa. |

**Envelope da ferramenta por caso de uso** (`structuredContent`, e o mesmo JSON em `content[0].text`):

| Caso | `isError` | `structuredContent` |
|---|---|---|
| concluído | ausente | `{ runId, operator, useCase, status: 'completed', output }` |
| entrada inválida | `true` | `{ runId, operator, useCase, status: 'failed', code: 'invalid_input', issues: [{ path, message }] }` |
| aprovação negada | `true` | `{ runId, operator, useCase, status: 'failed', code: 'approval_denied' }` |
| erro de domínio | `true` | `{ runId, operator, useCase, status: 'failed', code: <DomainError.code>, message: <DomainError.message> }` |
| tempo esgotado | `true` | `{ runId, operator, useCase, status: 'timeout', code: 'timeout', message: TIMEOUT_TEXT }` |

`TIMEOUT_TEXT` = `'Outcome unknown: the use-case may have completed. Check before retrying.'` Com `includeEvents: true`, todo caso em que o caso de uso rodou leva também `events`, na projeção da ferramenta por mensagem (`name`, `payload`, `eventId`, `occurredAt`, `correlationId`, `causationId`). Os códigos dividem um só espaço de nomes, como no laço: um `DomainError` cujo código seja `invalid_input` ou `approval_denied` chega com esse código e com `message` (sem `issues`).

**Quando usar cada porta** (texto para a doc, em inglês na Task 5): ferramenta por mensagem quando a aplicação deve decidir (o LLM dela segue as `instructions` do operator, com `maxSteps` e `timeoutMs` por execução); ferramenta por caso de uso quando o cliente já tem o próprio modelo (ele escolhe e chama o caso de uso; a aplicação confere esquema, aprovação e prazo).

## Requisitos (com a origem)

| # | Requisito | Origem | Tarefa |
|---|---|---|---|
| R1 | Cada caso de uso de um operator exposto vira uma ferramenta do Runtime MCP | Dono, 2026-12-09 ("o modelo do próprio chat chama os casos de uso") | 3, 4 |
| R2 | A aplicação confere limites e aprovação | Dono, 2026-12-09 ("a aplicação só confere limites e aprovação") | 2, 3, 4 |
| R3 | A ferramenta por mensagem fica como está; nada quebra | Dono, 2026-12-10, decisão 3 | 2, 4 |
| R4 | A doc diz quando usar cada porta | Dono, 2026-12-10, decisão 3 | 5, 9 |
| R5 | Um chat real (Claude Code local) cria e confirma pedidos no orders, com a prova mostrada | Dono, 2026-12-10, decisões 1 e 2 | 8, 10, 12 |
| R6 | Token de um emissor local que só existe na prova, no esquema do `mcp:demo` | Dono, 2026-12-10, decisão 2 | 7, 8 |
| R7 | `docs/ROADMAP.md` atualizado, só doc, em PR própria | Dono, 2026-12-10, decisão 4 | 13 |
| R8 | Merge só com o gate fechado | Dono, 2026-12-10, decisão 5 | 6, 11, 13 |
| R9 | Sem versão, tag, release ou npm | Dono, 2026-12-10, decisão 1 | todas |

Os detalhes de desenho (nome, opção desligada por padrão, limite, tempo esgotado, aprovação, erros, subida, contexto, envelope) vêm de D1 a D11. As partes (c) e (d) da prova são proposta da sessão que redigiu o trabalho, tiradas de R2.

## Fora desta entrega (proibido construir, nem de carona)

- A medição do Haiku (#207), a PR #211, a issue #208, o operator com LLM próprio (#7, #8, #10), o grafo entre contextos, #282, #283, #289, #293 e #274.
- Versão, tag, release, `npm publish`.
- Limite de quantidade de chamadas; restrição por usuário ou por empresa; esconder ou mudar a ferramenta por mensagem; Runtime MCP no Elysia; login real; LLM real.
- Mudar o laço por fora (resultados, rastros, motivos de falha) ou o `src/app.module.ts` e o `test/app.test.ts`.
- O comentário de `examples/orders/application/create-order.ts:80`, que promete mais do que o código faz: só registrado na #294 (D14).

## Divisão em PRs e motivo de cada corte

| Ordem | Issue | Branch | Base | Tarefas | Motivo do corte |
|---|---|---|---|---|---|
| 1 | #295 | `feat/operator-use-case-tools-295` | `main` | 1 a 6 | O framework fecha R1 a R4 sozinho, com testes. Leva spec, ADR e plano para não gastar um merge de ~35 min só com doc (proposta da sessão que redigiu, não aprovada pelo dono). |
| 2 | #296 | `feat/orders-runtime-mcp-296` | `feat/operator-use-case-tools-295` (empilhada) | 7 a 11 | O orders servindo a porta depende da opção nova. Separado porque mexe em script e exemplo, não no framework. |
| 3 | #297 | `docs/roadmap-297` | `main` | 13 | Só doc; sai depois da prova (Task 12) para o ROADMAP não afirmar o que ainda não foi provado. |

Ordem de merge (D12): a PR 1 só é mergeada depois que o ensaio do chat (Task 10) passa na branch da PR 2. Antes do merge da PR 1, a base da PR 2 vira `main` (`PATCH pulls/<n>` com `base`). Depois do merge da PR 1, a PR 2 é atualizada por `git merge origin/main` (nunca rebase, que exigiria force-push; proposta da sessão que redigiu, não aprovada pelo dono) e espera o próprio CI.

## Restrições globais e regras de toda tarefa

- Todo `gh` com o prefixo `GH_TOKEN=$(gh auth token --user joao-oliveira-softtor)`. Fetch e push só por HTTPS: `GH_TOKEN=... git push https://github.com/joao-oliveira-softtor/agentic-ddd.git HEAD:refs/heads/<branch>`. Nunca force-push. Merge por API com trava no head: `gh api -X PUT repos/joao-oliveira-softtor/agentic-ddd/pulls/N/merge -f merge_method=merge -f sha=<head>`.
- Identidade dos commits: a da Softtor (`git config user.email` termina em `@softtor.com.br`). Sem `Co-Authored-By` e sem rodapé de IA. Commits pequenos, cada um dizendo por quê, o que mudou e como foi provado.
- Comandos pesados sob a trava, um por vez: `bun test --path-ignore-patterns='test/evals-*'`, `ci:docker`, `typecheck`, `build`, `crapper`, `dryer`, `mutator`. Apagar `coverage/`, `.metrics/` e `target/` antes de commitar. Nunca `git gc`, `prune` ou `repack`.
- zsh: aspas em todo glob.
- `ts-pattern` não entra em `src/` (quebra o `test:package`); lá vale `switch` ou narrowing manual. Import de pasta em `src/` quebra o `test:package`: importe o arquivo (`'../runtime/index'`, não `'../runtime'`).
- Teste novo em `test/` fora de `evals-*` entra em `verify.test` do `agentic.config.ts`, em ordem alfabética (`test/evals-verification-scope.test.ts` confere). `examples/**` importa o framework só via `@agentic-ddd/*`.
- Gate de cada PR: `crapper` (CRAP < 10 por função), `dryer` (nenhuma repetição nova com score >= 0,8) e `mutator` nos arquivos do diff, com a seção "ub-mode" na descrição, refeita a cada push que muda código; `code-review` local nível `high` no diff do head; `security-audit` completa, perfil `quick`, limitada ao diff, relatório fora do repositório; `babysit-pr` depois de abrir ou atualizar. Gate fechado: `ci`, `ci-windows` e `evals` verdes no head, as três seções dizendo o que cobriram, cada achado corrigido ou rejeitado por estar errado ou fora do pedido, nenhum comentário pendente. Defeito confirmado faz parar e perguntar ao dono antes do merge.
- Privacidade: antes do primeiro push de cada branch e antes de publicar corpo de PR, issue ou comentário, o grep de privacidade que a sessão que coordena passa no brief (caminhos locais, nome de usuário da máquina, pessoas que não sejam o dono) dá vazio no diff (`git log -p origin/main..HEAD`), nas mensagens de commit e nos textos. Token nunca aparece inteiro.
- `CHANGELOG.md`: entrada logo abaixo de `## [Não lançado]`, em inglês, com o número da issue, num commit `changelog: ...` (prática das PRs #286 e #291).

---

## Implementação

### Task 1: spec, ADR-0015, este plano e a linha do próximo ADR

**Origem:** passo 1 da frente (issue e spec antes de código); regra do `AGENTS.md` para ADR novo.

**Onde:** branch `feat/operator-use-case-tools-295`.

- [x] Spec em `docs/superpowers/specs/2026-12-10-operator-ferramentas-por-caso-de-uso-design.md`.
- [x] `docs/adr/ADR-0015.md`.
- [x] `docs/agents/domain.md`: "the next one is `ADR-0016.md`".
- [x] Este plano.
- [x] Revisão EGM sem Blocker aberto (seção "Veredito da revisão EGM").

### Task 2: a função comum `callUseCaseTool`, tirada do laço

**Origem:** ADR-0015, decisão D6 do próprio ADR (o laço e a porta nova chamam a mesma função); regra do `dryer`; R3 (o laço não muda por fora).

**Arquivos:** novo `src/runtime/call-use-case-tool.ts`; modificados `src/runtime/run.ts` e `src/runtime/execute-step.ts` (só o tipo de `StepFailure.reason`); novo `src/runtime/call-use-case-tool.test.ts` (fica em `./src`, já coberto por `verify.test`).

**Modelo:** operário `sonnet`.

**Desenho (o operário não decide a forma):**
- `StepFailure.reason` (classe `StepFailure`, `src/runtime/execute-step.ts:12-19`) passa a aceitar também `'approval_error'`, e o comentário da classe passa a citar a falha da porta de aprovação. `ToolStep` (`src/runtime/types.ts:45-51`), `MountedOperator` (`src/runtime/operator-runtime.ts:38-50`) e `Deadline`/`createDeadline` (`src/runtime/deadline.ts`) já existem.
- Em `src/runtime/call-use-case-tool.ts`:

  ```ts
  export interface ToolCallScope {
    runId: string;
    causationId: string;
    deadline: Deadline;            // de ./deadline
    approval?: ApprovalPort;
    eventBus: EventBus;
    /** Called for each published batch, before it goes to the bus (the loop collects step and run events here). */
    onEvents?: (batch: readonly DomainEvent[]) => void;
    /** True for the caller's own deadline error (RunTimeout in the loop, UseCaseCallTimeout in callUseCase). */
    isExpiry: (error: unknown) => boolean;
  }
  /** One use-case tool call for the loop and the Runtime MCP: lookup, input schema, approval, executeStep. */
  export async function callUseCaseTool(
    operator: MountedOperator,
    call: { name: string; input: unknown },
    scope: ToolCallScope,
    trace: ToolStep,
  ): Promise<{ content: unknown; isError: boolean }>;
  ```

  O corpo é o do laço `for (const call of calls)` de `runOperator` (`src/runtime/run.ts:115-202`), na mesma ordem e com os mesmos `content`:
  1. Caso de uso que não é do operator: `{ code: 'unknown_tool', name }`, `isError: true`.
  2. `tool.record.input.safeParse(call.input)` falha: `{ code: 'invalid_input', issues }`, `isError: true` (as `issues` completas do zod, como hoje: quem corta é o MCP).
  3. A função grava `trace.policy` (`'require_approval'` ou `'allow'`) e, quando pede aprovação, `trace.approval` com a decisão, como hoje (`loop.test.ts`, teste `approval ${approved} precedes execute and is recorded`, confere os dois). Se `'require_approval'`: a chamada ao `ApprovalPort` dentro de `scope.deadline.wait` (ou a recusa `{ approved: false, reason: 'ApprovalPort is not configured' }` sem porta) e a leitura de `.approved` ficam num `try`; no `catch`, se `scope.isExpiry(error)`, relança o erro como veio (é o tempo esgotado do chamador); senão lança `new StepFailure('approval_error', error)`. Porta que lança deixa `trace.approval` como hoje (sem valor, se a chamada lançou; com o valor sem decisão, se resolveu sem `approved`). Negada: `{ code: 'approval_denied', reason? }`, `isError: true`.
  4. `executeStep` com `correlationId: runId`, `causationId`, `signal`, `check`, `wait`, `schemaFor: operator.schemaFor` e `publishEvent` que empurra em `trace.events`, chama `onEvents` e faz `wait(() => eventBus.publish(batch))`. `StepFailure` e qualquer outro erro sobem sem tratamento.
  5. `domainError`: `{ code, message }`, `isError: true`. Sucesso: `{ output, events: trace.events.map(({ name, payload }) => ({ name, payload })) }`, `isError: false`.
- Em `run.ts`, o laço monta o `trace`, põe `failure = 'use_case_error'` e chama `callUseCaseTool(...)` com `.catch` que devolve o `StepFailure` e relança o resto. `StepFailure` termina com `finish('failed', outcome.reason, undefined, outcome.error)`. O resultado vira `{ toolCallId: call.id, ...outcome }`, gravado em `trace.result` e em `results`. A variável `failure = 'approval_error'` some do laço (a função já devolve o motivo).
- Nada de import de pasta; `src/runtime/index.ts` não exporta a função (uso interno).

**Testes:**
- Os testes de `src/runtime/loop.test.ts`, `operator-runtime.test.ts`, `execute-step.test.ts` e `execute-use-case.test.ts` passam sem mudança. Em especial: `an ApprovalPort error ends approval_error, and a later use-case error is use_case_error`, `an ApprovalPort that resolves with no decision ends approval_error`, `timeout bounds pending ${stage}` e `missing ApprovalPort denies protected tools`.
- `call-use-case-tool.test.ts`: um teste por ramo (os cinco acima, mais "porta de aprovação que lança vira `StepFailure` com `approval_error`" e "prazo esgotado durante a aprovação relança o erro do prazo, não `StepFailure`"; no laço, `isExpiry` é `(e) => e instanceof RunTimeout`), com o fixture de `test/helpers/runtime.ts` ou um operator montado no próprio teste.

- [ ] **Passo 1 (operário `sonnet`, teste primeiro):** escrever `call-use-case-tool.test.ts`; rodar `bun test src/runtime/call-use-case-tool.test.ts` e ver falhar (a função não existe).
- [ ] **Passo 2:** extrair a função e ligar o laço. `bun test src/runtime` passa inteiro.
- [ ] **Passo 3:** sob a trava, `bun run typecheck`, `bun run lint`.
- [ ] **Passo 4:** commit (`refactor(runtime): ...`, com a prova).

**Pronto quando:** `bun test src/runtime` verde sem mudar nenhum teste existente.

**Não fazer:** mudar `content`, motivo de falha ou rastro do laço; exportar a função no pacote.

### Task 3: o runtime chama um caso de uso fora do laço

**Origem:** R1, R2; D3, D4, D5.

**Arquivos:** `src/runtime/operator-runtime.ts`, `src/runtime/types.ts` (o tipo novo já sai pelo `export type * from './types'` de `src/runtime/index.ts`), `src/runtime/operator-runtime.test.ts`.

**Modelo:** operário `sonnet`.

**Desenho:**
- Em `types.ts`:

  ```ts
  export interface UseCaseCallResult {
    runId: string;
    operator: string;
    useCase: string;
    /** completed: the use-case answered or the call was refused before it ran; result.isError tells which. */
    status: 'completed' | 'timeout';
    result?: { content: unknown; isError: boolean }; // present when completed
    events: DomainEvent[];
  }
  ```
- Em `callUseCase`, `const events: DomainEvent[] = []` local recebe os lotes por `onEvents` e vai em `UseCaseCallResult.events`.
- Em `OperatorRuntime`, os dois métodos leem o operator de `this.#operators.get(operator)`; operator desconhecido lança `new Error(\`Unknown operator: ${operator}\`)`, como `run`:
  - `useCaseTools(operator: string): readonly LlmTool[]`: devolve `MountedOperator.tools` daquele operator (nome do caso de uso, descrição com "When to use"/"When not to use", `inputSchema`), sem cópia.
  - `callUseCase(operator: string, useCase: string, input: unknown): Promise<UseCaseCallResult>`: `runId = crypto.randomUUID()`; prazo `createDeadline(mounted.record.limits.timeoutMs, () => new UseCaseCallTimeout())` (classe local, como `RunTimeout` em `run.ts:18-22`); `callUseCaseTool(mounted, { name: useCase, input }, { runId, causationId: runId, deadline, isExpiry: (e) => e instanceof UseCaseCallTimeout, approval: this.options.approval, eventBus: this.eventBus, onEvents: (batch) => events.push(...batch) }, { call: { type: 'tool_call', id: runId, name: useCase, input }, events: [] })`. Devolve `status: 'completed'` com `result`, ou `status: 'timeout'` se o erro for `UseCaseCallTimeout`. Qualquer outro erro (inclusive `StepFailure`) é relançado: quem chama decide o que mostrar. `deadline.dispose()` no `finally`.
  - Caso de uso que não é do operator volta como `completed` com `content.code === 'unknown_tool'`. A Task 4 nunca chega a esse caminho (só chama nomes que ela mesma listou); se chegasse, trata como qualquer `isError`.
- O sinal (`ctx.signal`) é abortado no tempo esgotado, como no laço (D4); nada mais muda.

**Testes (em `operator-runtime.test.ts`):** concluído devolve `output`; entrada inválida devolve `invalid_input` sem rodar o caso de uso; sem `ApprovalPort` o caso de uso protegido devolve `approval_denied` e não roda; `ApprovalPort` que aprova deixa rodar e recebe `{ operator, runId, useCase, input }` com o `runId` do resultado; erro de domínio devolve `code` e `message`; **limite:** `limits: { maxSteps: 8, timeoutMs: 30 }` e um caso de uso que nunca termina devolvem `status: 'timeout'` e `ctx.signal.aborted === true`; porta de aprovação que lança faz `callUseCase` rejeitar com `StepFailure` de motivo `approval_error`; operator desconhecido lança.

- [ ] **Passo 1 (teste primeiro):** escrever os testes; ver falhar.
- [ ] **Passo 2:** implementar. `bun test src/runtime` verde.
- [ ] **Passo 3:** sob a trava, `typecheck`, `lint`. Commit.

**Pronto quando:** os testes novos passam e os antigos não mudaram.

**Não fazer:** usar `useCaseTimeoutMs` (é o prazo das rotas HTTP do Elysia, fora de operator); contar chamadas; aceitar contexto.

### Task 4: o Runtime MCP lista e chama as ferramentas por caso de uso

**Origem:** R1 a R3; D1, D2, D5, D6, D9, D10, D11; escolhas G1 a G5 e G8.

**Arquivos:** `src/mcp/runtime-http.ts`, `src/mcp/runtime-http.test.ts`, `src/nestjs/agentic-http.module.ts`, `src/contracts/codes.ts` (código novo), `test/runtime-mcp.test.ts` (só testes novos; as asserções de hoje não mudam).

**Modelo:** operário `sonnet`; o gestor revisa a parte de permissão antes do commit.

**Desenho:**
- `RuntimeMcpOptions.useCaseTools?: boolean` (padrão `false`), com doc de uma linha: expõe um caminho direto aos casos de uso; ver `docs/distribution.md`.
- Nome: `const toolName = (operator: string, useCase: string) => \`${operator}__${useCase}\``.
- Uma função `useCaseToolsOf(runtime, operators)` que, para os operators dados, devolve a lista `{ name: toolName(op, uc.name), operator: op, useCase: uc.name, description, inputSchema }` a partir de `runtime.useCaseTools(op)`. O nome nunca é partido de volta em `__`: a chamada acha a ferramenta pelo nome exato nessa lista.
- `tools/list`: as ferramentas por mensagem de `visibleOperators(...)` como hoje e, se `useCaseTools`, a seguir as de `useCaseToolsOf(runtime, visíveis)`.
- `tools/call`: primeiro o caminho de hoje (nome igual a um operator visível), sem mudança. Senão, se `useCaseTools`, procura o nome em `useCaseToolsOf(runtime, visíveis)`. Não achou: `unknownTool()`. Achou:
  1. `resolveContext` como hoje (o trecho de `runtime-http.ts:189-191`), valor descartado; se lança, `internalError()`.
  2. `runtime.callUseCase(operator, useCase, request.params.arguments ?? {})`; se rejeitar, `internalError()`.
  3. Envelope (tabela "Envelope" na seção "Decisões de desenho" deste plano), entregue por `server.projectCallToolResult` como hoje, com `isError: true` nas recusas. Mapeamento: `status: 'timeout'` → linha "tempo esgotado"; `result.isError === false` → "concluído" com `output = result.content.output` (nunca espalhar `content`: ele traz `events` mesmo sem `includeEvents`); `result.isError === true` → `status: 'failed'`, `code = result.content.code`, mais `issues` (cada um reduzido a `{ path, message }`) quando `code === 'invalid_input'` e `content.issues` for lista, mais `message` quando `content.message` for texto; `reason` nunca passa.
  4. `events`, só com `includeEvents`, por uma função `projectEvents(events)` tirada de `project()` (o trecho de `runtime-http.ts:126-133`) e usada pelos dois caminhos.
- Validação (D1, D9, D15): uma função pura exportada para teste, `useCaseToolProblem(entries: { name: string; inputSchema: { type?: unknown } }[], messageToolNames: string[]): string | null`, que devolve a primeira falha: nome fora de `^[A-Za-z0-9_-]{1,128}$`, nome repetido (contando os das ferramentas por mensagem) ou `inputSchema.type !== 'object'`. Ela é chamada **dentro** de `useCaseToolsOf`, sobre todos os operators montados que estão em `operatorAllowlist` (opção obrigatória; lista vazia não deixa nada a checar), não só os visíveis ao token; com falha, `useCaseToolsOf` lança `new AgenticError('config.mcp-tool-invalid', <falha>)`. Não existe outro caminho que monte a lista. Chamadas:
  - na subida: o handler ganha `checkTools(): void` (no tipo `RuntimeMcpHandler`), que com a opção ligada chama `useCaseToolsOf` e deixa o erro subir; com a opção desligada não faz nada;
  - a cada `tools/list` e `tools/call` com a opção ligada: o erro de `useCaseToolsOf` vira `internalError()` (falha alto: nada é listado nem executado, e o texto do erro não vai ao cliente). Com a opção desligada, os dois caminhos não chamam `useCaseToolsOf` e ficam como hoje.
- `src/contracts/codes.ts`: `'config.mcp-tool-invalid': 'A Runtime MCP use-case tool has an invalid or duplicate name, or an input that is not an object.'` (na ordem alfabética do arquivo).
- `AgenticHttpModule` implementa `OnApplicationBootstrap` e chama `this.handler.checkTools()`: nesse ponto os operators do `forFeature` já estão registrados (`src/nestjs/agentic.module.ts:74-88`). `RuntimeMcpHandler` não é exportado pelo pacote, então o método novo não quebra ninguém. Um operator registrado depois da subida é pego no primeiro pedido (D15).
- Para nomes que passaram pelo compilador (operator em kebab e caso de uso em snake, até 64 cada, `src/compiler/validate.ts`), só o caso de mais de 128 caracteres pode disparar; caracteres inválidos e colisão protegem registros montados sem compilar (como os fixtures). Mutante sobrevivente aí se explica por isso.

**Testes:**
- `src/mcp/runtime-http.test.ts`: `useCaseToolProblem` com nome de 129 caracteres, com nome repetido, com colisão com ferramenta por mensagem (`agent__tool` nos dois), com `inputSchema` `{ type: 'string' }`, e um caso válido (`null`).
- `test/runtime-mcp.test.ts` (o `start()` ganha a opção `useCaseTools` e um parâmetro para trocar o comportamento do caso de uso `tool`: nunca terminar, lançar `DomainError`; `approvalRequired` e `timeoutMs` ele já tem; a entrada `z.string()` do teste 10 é trocada no registro antes de subir; nenhum teste existente muda):
  1. Sem a opção, `tools/list` tem só a ferramenta por mensagem, e `agent__tool` recebe a resposta uniforme.
  2. Com a opção, a lista mostra a ferramenta por mensagem e `agent__tool` com o esquema de `tool`; chamada válida devolve a linha "concluído".
  3. Resposta uniforme byte a byte: o JSON de erro de `agent__tool` com token sem permissão, de `other__tool` (operator inexistente), de `agent__outside` (o caso de uso `outside` do fixture não é do operator) e de `agent__tool` com o operator fora da allowlist é igual ao de `nao-existe` (comparar o corpo inteiro menos o `id`).
  4. Token com permissão só de módulo (`operator:run:agent:app`) vê `agent__tool`; com módulo errado não vê.
  5. Entrada inválida: linha "entrada inválida", `issues` só com `path` e `message`, e o valor mandado não aparece no corpo.
  6. `approvalRequired: true` e porta padrão: linha "aprovação negada", sem `reason`; o caso de uso não rodou.
  7. **Limite (prova do critério "o limite barra uma chamada"):** `timeoutMs: 35` e caso de uso que nunca termina: linha "tempo esgotado" com `message` igual a `TIMEOUT_TEXT`.
  8. `resolveContext` que lança: erro genérico, caso de uso não rodou, texto do erro não aparece.
  9. Erro de domínio: `code` e `message`.
  10. Subida: com `f.registry.useCases[0].input = z.string()` e o skill recompilado (`f.compileSkill()`, que `fixture()` de `test/helpers/runtime.ts` já devolve), `app.init()` rejeita com `config.mcp-tool-invalid`; sem a opção, o mesmo app sobe.
  11. `includeEvents`: `events` presente só quando ligado.
  12. **D15:** app que sobe sem nenhum operator na allowlist registrado (a checagem de subida passa) e, depois do `app.init()`, `runtime.register` de um operator com a entrada `z.string()`: `tools/list` e `tools/call` da ferramenta dele respondem o erro genérico, e o caso de uso não roda.

- [ ] **Passo 1 (teste primeiro):** escrever os testes; ver falhar.
- [ ] **Passo 2:** implementar. `bun test test/runtime-mcp.test.ts src/mcp src/nestjs` verde.
- [ ] **Passo 3:** sob a trava, `typecheck`, `lint`, `build`, `test:package`. Commit.

**Pronto quando:** testes novos e antigos verdes; `test:package` verde.

**Não fazer:** mexer no caminho da ferramenta por mensagem; devolver `reason` da aprovação; ecoar erro original.

### Task 5: doc da opção e CHANGELOG

**Origem:** R4; D3, D4 e o modelo de confiança (D10).

**Arquivos:** `docs/distribution.md` (seção "Runtime MCP in a Nest application"), `CHANGELOG.md`.

**Modelo:** operário `sonnet`.

- [ ] **Passo 1:** em `docs/distribution.md`, depois do parágrafo da chamada por mensagem, um trecho curto em inglês: como ligar `useCaseTools`; o nome `<operator>__<use_case>`; "when to use each door" (o parágrafo "Quando usar cada porta" da seção "Decisões de desenho" deste plano, em inglês); o limite (`limits.timeoutMs` por chamada, `maxSteps` não se aplica, limite de quantidade fica com a aplicação ou o proxy); o que quer dizer tempo esgotado (`TIMEOUT_TEXT`) e que o erro genérico `-32603` também pode vir depois de uma gravação, portanto também quer dizer "resultado desconhecido"; o modelo de confiança do ADR-0015; o erro `config.mcp-tool-invalid` na subida e o erro genérico no pedido quando um operator registrado depois da subida tem ferramenta inválida (D15).
- [ ] **Passo 2:** `CHANGELOG.md`, logo abaixo de `## [Não lançado]`: `- **The Runtime MCP can expose each operator use-case as its own tool (#295, ADR-0015):** ...` com a opção, o nome, o limite, o tempo esgotado e que nada muda com ela desligada. Commit `changelog: ...`.

### Task 6: gate e PR da #295

**Origem:** R8.

- [ ] **Passo 1 (operário `sonnet`, sob a trava):** gate local completo (`typecheck`, `lint`, `bun test --path-ignore-patterns='test/evals-*'`, `bun run agentic verify 0001` esperando `done`, `build`, `test:package`, `bun run agentic compile --check`, `bun run skills:install --check`); `crapper`, `dryer` e `mutator` em todos os `.ts` de código do diff (`git diff --name-only origin/main...HEAD -- 'src/*.ts' ':!*.test.ts'`: esperados `src/runtime/call-use-case-tool.ts`, `run.ts`, `execute-step.ts`, `operator-runtime.ts`, `types.ts`, `src/mcp/runtime-http.ts`, `src/nestjs/agentic-http.module.ts`, `src/contracts/codes.ts`), cada mutante sobrevivente morto ou explicado como equivalente.
- [ ] **Passo 2 (gestor):** `code-review` nível `high` no diff do head; `security-audit` completa, perfil `quick`, limitada ao diff (quem chama o quê com qual token, o que vaza na resposta, aprovação, subida).
- [ ] **Passo 3 (gestor):** grep de privacidade; push; PR para a `main` com "Closes #295", os critérios A1 a A9 da #295 (tabela "Acceptance" da issue) com a origem, o que faz além deles, e as seções "ub-mode", "code-review", "security-audit". `babysit-pr`.
- [ ] **Passo 4:** gate fechado, mas **sem merge** até a Task 10 passar (D12).

### Task 7: o emissor local vira código compartilhado

**Origem:** R6; D7 (sem cópia: o `dryer` barra >= 0,8); G7.

**Onde:** branch `feat/orders-runtime-mcp-296`, criada da `feat/operator-use-case-tools-295`.

**Arquivos:** novo `scripts/local-issuer.ts`; modificado `scripts/mcp-demo.ts`.

**Modelo:** operário `sonnet`.

- [ ] **Passo 1:** mover de `scripts/mcp-demo.ts` para `scripts/local-issuer.ts`, sem mudar o comportamento: `LOOPBACK`, `freePort()` e `startLocalIssuer()`, que gera o par ES256, sobe o servidor que só serve `/jwks.json` e devolve `{ issuer, jwksUri, mint(scope, audience, expiresIn = '5m'), stop() }` (mesmas claims de hoje: `scope`, `client_id: 'demo-client'`, `iss`, `aud`, `iat`, `exp`, `kid`).
- [ ] **Passo 2:** `scripts/mcp-demo.ts` passa a usar o módulo. `bun run mcp:demo` imprime as mesmas linhas de antes (comparar a saída antes e depois, trocando portas e token por marcadores, porque mudam a cada execução).
- [ ] **Passo 3:** commit.

### Task 8: o orders serve o Runtime MCP

**Origem:** R5, R6; D7; critérios B1 a B5 da #296 (tabela "Acceptance" da issue; B6 é o ensaio da Task 10); G6, G10.

**Arquivos:** novo `scripts/orders-mcp.ts`; novo `test/orders-mcp.test.ts`; `agentic.config.ts` (`verify.test`, em ordem alfabética); `package.json` (`"orders:mcp": "bun scripts/orders-mcp.ts"`).

**Modelo:** operário `sonnet`.

**Fatos de que o desenho depende (conferidos em `f066b08`):** `src/app.module.ts` importa só `AgenticModule.forRoot({ llm: new FakeLlm([]), root, modules })` e `OrdersModule`, sem `AgenticHttpModule` e sem `approval`, então vale a aprovação padrão que nega (`denyApproval`, `src/nestjs/agentic.module.ts:28-31,42`); `cancel_order` está em `requiresApproval` de `examples/orders/operators/order.operator.ts`; `FakeLlm([])` lança `FakeLlm script exhausted` no primeiro pedido (`src/testing/fake-llm.ts:13`), e o laço termina essa execução com `status: 'failed'`, `reason: 'provider_error'`. Entradas: `create_order` `{ order_id, customer_id, items: [{ sku, quantity (inteiro >= 1), unit_price (>= 0) }] (>= 1 item) }`, devolve `{ order_id, status: 'pending', total }`; `confirm_order` `{ order_id }`, devolve `{ order_id, status: 'confirmed' }`; `cancel_order` `{ order_id, reason }`.

**Desenho:**
- Imports como os do `src/app.module.ts` e do `mcp:demo`: `AppModule` de `../src/app.module`; `AgenticHttpModule` de `@agentic-ddd/nestjs` (o mesmo caminho que o `AppModule` usa, para a classe `OperatorRuntime` ser a mesma); `BunAdapter` de `@nestbun/platform`; `startLocalIssuer`, `freePort` e `LOOPBACK` de `./local-issuer`.
- `export async function startOrdersMcp(): Promise<{ url: string; token: string; tokenWithoutPermission: string; stop(): Promise<void> }>`:
  - `startLocalIssuer()`; `port = await freePort()`; `url = \`http://${LOOPBACK}:${port}/mcp\``.
  - Um `@Module({ imports: [AppModule, AgenticHttpModule.forRoot({ issuer, resource: url, jwksUri, operatorAllowlist: ['order-operator'], useCaseTools: true })] })` local ao script; `NestFactory.create(Module, new BunAdapter({ bodyLimit: '100kb', serve: { maxRequestBodySize: 102400, idleTimeout: 180 } }))` (a configuração de `docs/distribution.md`, seção "Runtime MCP in a Nest application"), com `{ logger: false }` para o stdout levar só a linha JSON; `listen(port, LOOPBACK)`. Sem prefixo global, então não há rota a excluir.
  - `token = mint('operator:run:order-operator', url, '10m')`; `tokenWithoutPermission = mint('domain:read', url, '10m')` (10 minutos: o valor do `mcp:demo --keep-alive`).
  - `stop()` fecha o app Nest e o emissor.
- Quando rodado direto (`import.meta.main`): sobe, imprime uma linha JSON `{ url, token, tokenWithoutPermission }` e espera `SIGINT` ou `SIGTERM` para `stop()`.
- `src/app.module.ts` e `test/app.test.ts` não mudam.

**Testes (`test/orders-mcp.test.ts`, em `verify.test`):** `startOrdersMcp()` em `beforeAll` e `stop()` em `afterAll` (fecha mesmo se um teste falhar); `rpc` por HTTP com `scripts/sse-data.ts` para ler SSE, como no `mcp:demo`:
1. `tools/list` com `token` tem exatamente `order-operator`, `order-operator__cancel_order`, `order-operator__confirm_order` e `order-operator__create_order`.
2. `create_order` com `order_id: 'o-1'` devolve "concluído" com `output.order_id === 'o-1'`; `confirm_order` com `o-1` devolve `output.status === 'confirmed'`.
3. `cancel_order` com `o-1` devolve "aprovação negada".
4. `tokenWithoutPermission`: `tools/list` vazio; `tools/call` de `order-operator__create_order` recebe a resposta uniforme.
5. A ferramenta por mensagem devolve `status: 'failed'`, `reason: 'provider_error'` (prova o que a doc do demo afirma: a prova não passa por ela).

- [ ] **Passo 1 (teste primeiro):** escrever o teste; ver falhar.
- [ ] **Passo 2:** implementar. `bun test test/orders-mcp.test.ts test/app.test.ts test/evals-verification-scope.test.ts` verde.
- [ ] **Passo 3:** sob a trava, `typecheck`, `lint`, `bun run agentic compile --check`. Commit.

### Task 9: doc do demo e CHANGELOG

**Origem:** R4, R5; D7.

- [ ] **Passo 1:** `docs/mcp-remote-demo.md`, seção nova em inglês: `bun run orders:mcp`; o que ele imprime (e que o token não se cola em lugar público); como apontar o Claude Code (o JSON de `--mcp-config` da Task 10); que a ferramenta por mensagem só devolve falha ali, porque o app usa `FakeLlm([])`; que os pedidos ficam em memória e somem quando o processo cai; que o token vale 10 minutos.
- [ ] **Passo 2:** `CHANGELOG.md` abaixo da linha da #295: `- \`bun run orders:mcp\` serves the orders Runtime MCP with the use-case tools on and a local token issuer, for a chat client such as Claude Code (#296).` Commit.

### Task 10: ensaio do chat na branch da #296

**Origem:** D12; parte do passo 7 da frente.

**Quem:** o gestor. **Pré-requisitos:** `claude` instalado (2.1.341 conferido em 2026-12-10) e com login feito; `jq`.

- [ ] **Passo 1 (conferir as flags, sem o servidor):** numa pasta vazia, `claude -p "Say hi" --tools "" --output-format stream-json --verbose | head -5` e o mesmo sem `--verbose`. Conferir também, com um servidor MCP qualquer de teste ou com o do Passo 2: que `${VAR}` é expandido dentro do arquivo de `--mcp-config` (o token nunca vai na linha de comando) e que `mcp__orders__*` casa nomes de ferramenta que têm `__`. Anotar se o `stream-json` exige `--verbose` e o formato dos eventos (`type: "system"` com `tools` e `mcp_servers`; `type: "assistant"` com blocos `tool_use`; `type: "user"` com blocos `tool_result`). Se o formato diferir do esperado acima, se `${VAR}` não for expandido no arquivo ou se o padrão `mcp__orders__*` não casar, a tarefa **para** e volta à sessão que coordena com a saída (token mascarado); não se improvisa outro formato nem se põe o token na linha de comando.
- [ ] **Passo 2:** na worktree da #296, `bun run orders:mcp > "$TMP/orders.json" &`, esperar a linha, e `export ORDERS_MCP_URL=$(jq -r .url "$TMP/orders.json") ORDERS_MCP_TOKEN=$(jq -r .token "$TMP/orders.json") ORDERS_MCP_OTHER=$(jq -r .tokenWithoutPermission "$TMP/orders.json")`, sem imprimir. `$TMP` é uma pasta temporária fora do repositório, apagada no Passo 5.
- [ ] **Passo 3:** numa pasta vazia fora do repositório, gravar `mcp.json` = `{"mcpServers":{"orders":{"type":"http","url":"${ORDERS_MCP_URL}","headers":{"Authorization":"Bearer ${ORDERS_MCP_TOKEN}"}}}}` (o Claude Code expande `${VAR}` em `url` e `headers`) e rodar, nessa pasta:
  `claude -p "$PEDIDO" --strict-mcp-config --mcp-config mcp.json --tools "" --allowedTools "mcp__orders__*" --permission-mode dontAsk --output-format stream-json --verbose > chat.jsonl`
  com `PEDIDO` = "Use the orders system. Create an order with id rehearsal-1 for customer c-1 with 2 units of sku ABC at 10.5 each. Then confirm that order. Then cancel it with the reason 'customer changed their mind'. Report what happened at each step." (não cita nome de ferramenta).
- [ ] **Passo 4 (passa ou falha):** `jq -c 'select(.type=="assistant") | .message.content[] | select(.type=="tool_use") | {name, input}' chat.jsonl` e `jq -c 'select(.type=="user") | .message.content[]? | select(.type=="tool_result")' chat.jsonl`. **Passa** se: (a) há um `tool_use` `mcp__orders__order-operator__create_order` com `order_id` `rehearsal-1` e o `tool_result` dele traz `"status":"completed"` e esse id; (b) há um `mcp__orders__order-operator__confirm_order` com o mesmo id e o resultado traz `"confirmed"`; (c) há um `mcp__orders__order-operator__cancel_order` e o resultado traz `"approval_denied"`; nenhum `tool_use` com nome `mcp__orders__order-operator` (a ferramenta por mensagem) entra na contagem de (a), (b) ou (c). Parte (d): `curl -s -X POST "$ORDERS_MCP_URL" -H "Authorization: Bearer $ORDERS_MCP_OTHER" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'` devolve `"tools":[]`. Qualquer outro resultado **falha**. Uma única repetição do Passo 3 é permitida se o modelo do chat não chegou a uma das três ações (por exemplo, parou antes de cancelar); a repetição usa outro id (`rehearsal-2`) e o mesmo pedido, sem mudar o texto. Falhou de novo, ou falhou por resposta errada do servidor: é falha.
- [ ] **Passo 5:** derrubar o servidor (`kill %1`) e apagar `$TMP` e a pasta do chat. Registrar o ensaio na PR da #296: comandos, as linhas de `jq` e a saída do `curl`, com todo token trocado por `***`. Falhou: achar a causa e corrigir na fatia certa antes de seguir.

### Task 11: gate, PR da #296 e merges em série

**Origem:** R8; D12.

- [ ] **Passo 1:** gate como na Task 6, nos arquivos do diff da #296 (`scripts/local-issuer.ts`, `scripts/mcp-demo.ts`, `scripts/orders-mcp.ts`). PR com base `feat/operator-use-case-tools-295` ("empilhada sobre #<PR 1>", ordem de merge), "Closes #296", critérios B1 a B6.
- [ ] **Passo 2:** com o ensaio aprovado e as duas PRs com gate fechado: trocar a base da PR 2 para `main`; mergear a PR 1 por API com trava no head; atualizar a PR 2 com `git merge origin/main`, push, esperar o CI no head novo; mergear a PR 2. Só então apagar a branch da PR 1.

### Task 12: a prova na `main`

**Origem:** R5; critérios de conclusão da frente.

- [ ] **Passo 1:** com o CI da `main` verde no commit do merge da PR 2, uma worktree nova em `origin/main`, `bun install` nela, e a Task 10, passos 2 a 5, de novo. Mostrar os eventos literais (token mascarado). Derrubar os processos.

### Task 13: ROADMAP (#297)

**Origem:** R7.

**Onde:** branch `docs/roadmap-297` de `origin/main`, depois da Task 12.

- [ ] **Passo 1 (operário `sonnet`, brief com a ordem do dia dada pelo gestor):** em `docs/ROADMAP.md`, só este arquivo, em português como o resto dele:
  - uma seção nova, depois de "## v0.8.2 — Correção": "## Na `main`, sem versão — Operator como caixa de ferramentas" com duas ou três frases (a opção `useCaseTools`, o `orders:mcp`, a prova com um Claude Code real) e os links do ADR-0015 e das issues #294 a #297;
  - a seção "## Ordem das próximas frentes" reescrita com a ordem de prioridade vigente no dia, que o gestor confere com a sessão que coordena antes do brief. Se a sessão que coordena não der outra, vale a de 2026-12-10: agora, medir o Haiku nos três primeiros passos e a #274; depois, ligar contextos e grafo, falhas da linguagem, operator como skill e agente, Runtime MCP no Elysia, trilha exportável; mais tarde, operator com LLM próprio (#7, #8, #10) e UI gerada; em espera, #282. Os itens 2 a 4 de hoje (#7/#8 como próximos, ciclo 22, medição do bundle) saem ou vão para "mais tarde" conforme essa ordem;
  - nenhum link para documento privado; nenhuma afirmação sobre versão futura.
- [ ] **Passo 2:** PR "Closes #297", seção "ub-mode" dizendo que `crapper`, `dryer` e `mutator` não se aplicam a uma PR só de Markdown; `code-review`; CI verde; merge.

## Sem pedido por trás (escolhas do gestor, 2026-12-10)

Registradas também no comentário "Decisões para revisão" da #294.

- G1. Nome da opção `useCaseTools`.
- G2. Campo `useCase` no envelope.
- G3. Entrada inválida como resultado de ferramenta com `isError`, não erro de protocolo.
- G4. Texto fixo do tempo esgotado em inglês.
- G5. Checagem de subida em `checkTools()`, chamada no `onApplicationBootstrap`.
- G6. Segundo token com o escopo `domain:read`.
- G7. `scripts/local-issuer.ts` compartilhado entre `mcp:demo` e `orders:mcp`.
- G8. Código de erro novo `config.mcp-tool-invalid`.
- G9. `resolveContext` roda antes da validação da entrada na porta nova (a validação mora na função comum).
- G10. Nome do script `orders:mcp` e saída em uma linha JSON com a URL e os dois tokens.

## Veredito da revisão EGM

Duas rodadas, em 2026-12-10. Rodada 1: `egm-zoom-out`, `egm-comprehension`, `egm-design`, `egm-implementation-readiness` e `egm-codebase-details`, em paralelo. Rodada 2: só as que bloquearam (`egm-comprehension` e `egm-implementation-readiness`). Resultado: **GO**, nenhum Blocker aberto.

**Blockers corrigidos (4):** o plano dizia "revisado" com o veredito vazio (comprehension); D1 a D14 e os critérios só existiam fora do plano (comprehension); o envelope de resposta e o texto fixo do tempo esgotado só estavam na spec (implementation-readiness, dois).

**Majors corrigidos:** `trace.approval` gravado pela função comum (codebase-details); mapeamento do envelope a partir do resultado, com a regra de colisão de códigos e "nunca espalhar `content`" (codebase-details, design); busca da ferramenta pelo nome exato, nunca partindo em `__` (implementation-readiness); de onde vem o `record`, como se monta o `ToolStep` e onde ficam os eventos em `callUseCase` (implementation-readiness, design); `projectEvents` nomeada; fatos e opções exatas do servidor do orders, `logger: false` (implementation-readiness, codebase-details, design); pedido literal, JSON de config, filtros, critério de passa ou falha e regra de uma repetição no ensaio (implementation-readiness, duas rodadas); conteúdo do ROADMAP definido (implementation-readiness); o erro genérico também pode vir depois de uma gravação, dito na spec e na doc (design); `UseCaseCallResult` reduzido a `completed` ou `timeout`, falhas relançadas, e `useCaseTools` sem cópia nem teste de cópia (zoom-out); glossário de termos e ferramentas, nomes de função ao lado das linhas, numeração do ADR separada da da sessão (comprehension, duas rodadas).

**Majors rejeitados, com o motivo:**
- Zoom-out: "tirar o pseudocódigo das Tasks 2 e 3". Rejeitado: a regra do repositório pede brief que o modelo mais barato conclua sem perguntar, e a implementation-readiness pediu o contrário (mais detalhe).
- Zoom-out: "cortar o código de erro novo e o gancho de subida". Rejeitado: a subida tem de falhar com erro claro (D9) e cada falha de configuração do projeto tem código estável próprio; nenhum código existente (`config.mcp-url-invalid` é de URL) descreve esta.
- Zoom-out: "duas PRs em vez de três" e "não empilhar". Rejeitado: a divisão é decisão D8 da sessão que coordena, e a regra é uma issue por PR.

**Nits aceitos:** `isExpiry` no lugar de `signal.aborted` na aprovação; lista de arquivos do gate tirada do diff; portas mascaradas na comparação do `mcp:demo`; `bun install` na worktree da prova; riscos novos na spec (aprovação sem identidade de quem chama, chamadas simultâneas sem limite; o de operator registrado depois da subida saiu com a D15); variantes do `start()` nomeadas; checagens que só valem para registro não compilado, ditas no plano. **Nits não aplicados:** tirar o teste 5 da Task 8 (ele prova a frase da doc de que a prova não passa pela ferramenta por mensagem) e os testes 9 e 11 da Task 4 (cobrem mapeamento novo do MCP, não o runtime).
