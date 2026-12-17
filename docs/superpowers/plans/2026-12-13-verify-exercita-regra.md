# Plano: `verify` confere que o teste exercita a regra (#274)

> **Revisão de 14/12/2026 (decisão do dono):** a conferência virou **aviso** no `verify <NNNN>` (ADR-0016 revisada); a Task 5 (I4 do `verify --item`) saiu da 0.9.0 e está descrita na #317. As tarefas abaixo são o histórico do que foi feito.

> **Para quem executa:** SUB-SKILL OBRIGATÓRIA: `superpowers:subagent-driven-development`, tarefa por tarefa, com TDD (`superpowers:test-driven-development`). Quem mexe em código segue antes a skill `ub-mode` e o Ponytail (menor mudança que resolve; proibido ampliar o escopo).

> Situação: plano escrito em 2026-12-13 pelo gestor da #274, sobre `origin/main` = `b151e49`, depois da medição (resumo na spec). Revisado pela EGM antes de qualquer código (veredito na #274).

**Objetivo:** fazer `verify <NNNN>` (G4) e `verify --item` (I4) falharem quando nenhum teste que cobre uma regra falha com o corpo da regra esvaziado, como decide a [ADR-0016](../../adr/ADR-0016.md) e descreve a [spec](../specs/2026-12-13-verify-exercita-regra-design.md).

**Arquitetura:** um módulo novo `src/compiler/verify/exercise.ts` acha o alvo de cada id e roda o mutante; um preload `src/compiler/verify/mutant-preload.ts` aplica a troca em memória; `verify/index.ts` + `gates.ts` (G4) e `verify/item.ts` (I4) chamam o módulo e transformam o resultado em finding.

**Tecnologia:** Bun 1.4.5 (`bun test`, `Bun.plugin`, `Bun.spawn`), TypeScript (`typescript` já é dependência; `src/compiler` pode importá-lo), sem `ts-pattern` em `src/`.

## Termos

- **Mutante:** a versão do projeto, só em memória, com o corpo do alvo trocado por `{}`.
- **Morto / sobreviveu / não aplicado:** como na tabela "Resultado de cada mutante" da spec.
- **Casos que cobrem o id:** casos do JUnit da rodada base cujo `covers` inclui o id.
- **Rodada base:** a execução de testes que o `verify` já faz hoje (`runTests` em `verify/index.ts`; `scopedStatus` em `verify/item.ts`).

## Requisitos (com a origem)

| # | Requisito | Origem | Tarefa |
|---|---|---|---|
| R1 | `done` deixa de aceitar teste com `covers` certo que não depende do código da regra | #274, "The limit": "A test with the right `covers` and a weak or empty assertion passes G3 and G4. So `done` certifies declared coverage, not behaviour." | 2, 3, 4, 5 |
| R2 | Escolha registrada com justificativa medida | #274, "Not decided" | 1 |
| R3 | Só Bun, sem ferramenta externa | coordenador da #307 | 3 |
| R4 | Custo medido na spec e na ADR | coordenador da #307 | 1 |
| R5 | "Breaking" no CHANGELOG | plano de versões da 0.9.0 | 4, 5 |

## Fatias e PRs

| PR | Sub-issue | Tarefas | Base | Por que este corte |
|---|---|---|---|---|
| A | "verify <NNNN>: G4 fails when no covering test fails with the rule's body removed" | 1 a 4 | `main` | Fecha R2 a R4 e, para `verify <NNNN>` (o que o CI roda), R1 e R5; spec, plano e ADR entram aqui (regra do coordenador: na primeira PR) |
| B | "verify --item: I4 fails when no covering test fails with the obligation's body removed" | 5 | branch da PR A (empilhada: usa o módulo da A) | Fecha R1 para o caminho do executor; separa a mudança da saída de `--item` |

## Regras para todas as tarefas

- PR A na branch `feat/verify-exercises-rule-274`; PR B na branch `feat/verify-item-exercises-rule-274`, criada da A. Cada uma numa worktree própria.
- Comandos pesados sob uma trava de arquivo quando a máquina é compartilhada. Linha de base local: os comandos do job `ci` do `AGENTS.md` (`typecheck`, `lint`, `bun test --path-ignore-patterns='test/evals-*'`, `bun run agentic verify 0001` = `done`, `build`, `test:package`, `compile --check`, `skills:install --check`).
- Teste que chama processo (`bun test` aninhado, CLI) leva prazo explícito `CLI_TEST_TIMEOUT_MS` (ver #289), importado de onde os testes de CLI já importam.
- `src/` sem `ts-pattern` e sem import de pasta (importe `.../index`). Códigos de erro novos entram em `src/contracts/codes.ts` com descrição, em ordem alfabética.
- Commits pequenos, cada um dizendo por quê, o que mudou e como foi provado; identidade `@softtor.com.br`; sem coautoria. Apagar `coverage/`, `.metrics/` e `target/` antes de cada commit.

### Task 1: Spec, ADR e plano

**Arquivos:** criar `docs/superpowers/specs/2026-12-13-verify-exercita-regra-design.md`, `docs/adr/ADR-0016.md` e este plano; modificar `docs/agents/domain.md`.

- [ ] Em `docs/agents/domain.md`, trocar "the next one is `ADR-0016.md`" por "the next one is `ADR-0017.md`".
- [ ] Commit só de docs, já escritos pelo gestor, depois do veredito EGM.

### Task 2: Achar o alvo da mutação de cada id

**Arquivos:** criar `src/compiler/verify/exercise.ts` e `src/compiler/verify/exercise.test.ts`; modificar `src/compiler/ast.ts` (helper de método).

**Interface:** `mutationTargets(ir: IR, root: string, id: string): MutationRange[] | null`, com `MutationRange = { file: string /* absoluto */; start: number; end: number }` (offsets do corpo, chaves incluídas). `null` = sem alvo.

Regras (tabela "O que é mutado, por id" da spec):
- Dono: `method:E.m` em `ir.entities[].methods` (campo `id`); `usecase:n` em `ir.useCases` (campo `id`); `invariant:` procurado em `ir.entities[].invariants`, depois `ir.valueObjects[].invariants`, depois `ir.useCases[].invariants` (campo `id`). O `on` de um invariante é o id do método (`method:E.m`) ou `null` (veja `src/compiler/graph.ts`).
- Classe: `findDecoratedClass(sf, linha, nome)` com a linha e o arquivo do `source` do dono-classe (a entidade ou o use-case). Arquivo relativo ao `root` → absoluto com `resolve(root, arquivo)`.
- Método: novo `findMethod(cls: ts.ClassDeclaration, name: string): ts.MethodDeclaration | null` em `ast.ts`, pelo **nome** (a linha do `@Invariant` de um método não é a do `@AgentMethod`). Use-case: `execute`. Sem `body` → sem alvo.
- Invariante da entidade (`on === null`): um intervalo por método de `ir.entities[E].methods`. Entidade sem métodos → `null`.
- `operator:`, `valueobject:`, invariante de value object, id desconhecido: `null`.
- Intervalo = `body.getStart(sf)` até `body.getEnd()`.

- [ ] Teste falhando primeiro (`ast.ts` ganha o caso de `findMethod` no teste que já o cobre, se houver; senão no próprio `exercise.test.ts`), sobre o IR real do `examples/orders` (carregue como os testes de `src/compiler` já carregam; veja `state.test.ts` ou `implementation.test.ts`): `method:Order.cancel` devolve 1 intervalo cujo texto começa com `{` e contém `CANCELLATION_REASON_REQUIRED`; `invariant:Order/ao-menos-um-item` devolve 3 intervalos (create, confirm, cancel); `invariant:Order/cancelamento-exige-motivo` devolve o mesmo intervalo de `method:Order.cancel`; `usecase:cancel_order` devolve o corpo de `execute`; `operator:order-operator` e `valueobject:OrderItem` devolvem `null`.
- [ ] Implementação mínima; `bun test src/compiler/verify/exercise.test.ts` verde; `typecheck` e `lint`.
- [ ] Commit.

### Task 3: Rodar o mutante em memória

**Arquivos:** criar `src/compiler/verify/mutant-preload.ts` e `src/compiler/verify/test-scope.ts`; modificar `exercise.ts`, `exercise.test.ts`, `src/compiler/verify/item.ts` e `src/compiler/verify/item.test.ts` (só o import).

**Mover, sem mudar o comportamento:** `scopedTestCommand` e seus auxiliares (`PATH_ARGUMENT`, `isPath`, `mayBeFlagValue`, `underAny`, `posix` se só eles usam) saem de `verify/item.ts` para `verify/test-scope.ts`; `item.ts` e `exercise.ts` importam de lá (sem ciclo: `exercise.ts` nunca importa `item.ts`); o teste de `scopedTestCommand` em `item.test.ts` passa a importar de `./test-scope`.

**Interface:** `runMutant(input: { command: readonly string[]; root: string; covering: readonly TestCaseResult[]; ranges: readonly MutationRange[] }): Promise<'killed' | 'survived' | 'not-applied'>`.

- O preload lê `process.env.AGENTIC_DDD_MUTANT` = `{"ranges":[{"file":"<absoluto>","start":n,"end":n}],"marker":"<absoluto>"}` (constante do nome exportada de `exercise.ts` só se o preload não precisar importá-la; o preload não importa nada do pacote além de `node:fs`/`node:path`), registra `Bun.plugin` com `onLoad` filtrado pelo nome dos arquivos-alvo e, dentro do callback, compara caminhos normalizados (`\` → `/`; no Windows, letra do drive em minúscula). Arquivo que não é alvo volta sem mudança, com o `loader` pela extensão (o `onLoad` do Bun 1.4.5 exige objeto de retorno). Troca os intervalos de trás para frente por `{}` e grava o marcador.
- O caminho do preload sai de `fileURLToPath(new URL('./mutant-preload.<ext>', import.meta.url))`, com a extensão do próprio módulo (`.ts` no repo; `.js` no pacote, onde o `tsc` de `scripts/build-package.ts` emite `src/compiler/**` em `dist/compiler/**`). Confirme com `bun run build` que `dist/compiler/verify/mutant-preload.js` existe e com `bun run test:package` que o pacote passa.
- Comando: `scopedTestCommand(command, root, arquivos)` de `test-scope.ts`, com `arquivos` = os `file` dos casos de `covering` (relativos à raiz, como o JUnit do Bun grava), em forma posix e sem repetição; acrescente `--preload=<caminho>` logo depois de `bun test` (forma com `=`); se `scopedTestCommand` devolver `null`, o mutante não roda (não acontece quando há casos de covering). roda com `runTests` de `test-run.ts` (que já põe o JUnit e `AGENTIC_DDD_VERIFY=1`). Marcador num diretório temporário do próprio `runMutant`, apagado no `finally`.
- Resultado: sem marcador → `not-applied`; erro de coleta, ou algum caso de `covering` (chave `file:line:name`) que não está como `passed` no JUnit do mutante → `killed`; senão `survived`.
- [ ] Testes falhando primeiro, num projeto mínimo criado num diretório temporário (um `rule.ts` com uma função que devolve valor e um método `void`, e testes com `covers`): mutante da função conferida → `killed`; mutante do método `void` cujo teste só o chama → `survived`; dois intervalos no mesmo arquivo (os dois corpos) → `killed`, provando a troca de trás para frente; intervalo num arquivo que nenhum teste importa → `not-applied`; caso de covering que some do JUnit do mutante (teste com `test.skipIf(process.env.AGENTIC_DDD_MUTANT)`) → `killed`. Prazo `CLI_TEST_TIMEOUT_MS` (de `test/helpers/timeouts.ts`) em cada teste que roda processo.
- [ ] Implementação mínima; testes, `typecheck`, `lint`, `build`, `test:package`.
- [ ] Commit.

### Task 4: G4 em `verify <NNNN>`, doc e CHANGELOG

> Revisto depois das revisões da PR (2026-12-13 e 2026-12-14): `not-applied` continua reprovando, e um `verify.test` que não é `bun test` direto dá só o aviso `verify.rule-exercise-unsupported` (ADR-0016, D4). Onde esta tarefa diverge, vale a ADR.

**Arquivos:** `src/compiler/verify/index.ts`, `src/compiler/verify/gates.ts`, `src/compiler/verify/gates.test.ts`, `src/contracts/codes.ts`, `docs/superpowers/specs/2026-10-06-agentic-ddd-v0-design.md` (linha do G4 na tabela de §8.2), `CHANGELOG.md` (seção "Não lançado").

- Fluxo de mão única: `verify/index.ts` calcula os resultados; `gates.ts` só os transforma em finding. `gates.ts` exporta `ruleIds(proposal: Proposal): string[]` (a lista que o G4 já monta, agora numa função) e `index.ts` a usa. `GateInput` ganha `exercise?: ReadonlyMap<string, MutantOutcome>` (`MutantOutcome = 'killed' | 'survived' | 'not-applied'`, exportado de `exercise.ts`). `evaluateGates` continua pura: para cada regra do G4 com resultado `survived`, finding `verify.rule-not-exercised` (mensagem com o id e "every covering test still passes with its body removed"; `fix`: "make a test that covers it fail when the rule is not applied"; `source`: o primeiro caso que cobre o id, `arquivo:linha`, ou `null` se não houver); com `not-applied`, finding `verify.rule-mutant-not-applied` (`fix`: "run verify with `bun test` as verify.test; the mutant could not be loaded").
- `verify/index.ts`: depois de `runTests`, se não houve erro de coleta, para cada regra do G4 (mesma lista que `gates.ts` monta; exporte a função que monta a lista em vez de repetir) com casos que a cobrem e todos `passed`, chama `mutationTargets` e, com alvo, `runMutant`, um por vez.
- Códigos em `src/contracts/codes.ts`, entre `verify.rule-modified-review` e `verify.rule-untested`: `'verify.rule-mutant-not-applied': 'The mutant of a rule could not be loaded, so verify could not check that a test exercises the rule.'` e `'verify.rule-not-exercised': 'Every test that covers a rule still passes with the rule body removed.'`.
- [ ] Testes de `gates.test.ts` primeiro: `survived` → G4 `failed` com o código novo; `not-applied` → idem com o outro código; `killed` e sem entrada → G4 como hoje. O snapshot de saída existente, se mudar, é revisado como código.
- [ ] Teste de ponta a ponta mínimo do caminho de `verify` (reaproveite o projeto mínimo da Task 3 ou o arranjo que `src/cli/verify.test.ts` já usa): uma proposta cuja regra tem só um teste sem asserção de método `void` sai `failed` com `verify.rule-not-exercised`; com uma asserção, `done`.
- [ ] Doc: na linha do G4 de §8.2 acrescente "e, para cada regra com corpo, ao menos um desses testes falha com o corpo esvaziado (ADR-0016)". CHANGELOG: uma linha **Breaking** dizendo o que muda, para quem e o que fazer, citando #274 e ADR-0016.
- [ ] Linha de base local inteira (comandos do job `ci`), com `verify 0001` = `done`.
- [ ] Commit(s). Abrir a PR A.

### Task 5: I4 em `verify --item` (PR B, empilhada na A)

**Arquivos:** `src/compiler/verify/item.ts`, `src/compiler/verify/item.test.ts`, `docs/superpowers/specs/2026-10-06-agentic-ddd-v0-design.md` (parágrafo de `verify --item`, item 4), `CHANGELOG.md`.

- `scopedStatus` passa a devolver `{ report: ProjectStatus; evidence: TestRun }` (a rodada que ele já faz). Depois dela, para cada obrigação do item com prefixo de regra (os mesmos prefixos do G4) cujos casos passaram, `mutationTargets` + `runMutant`; `survived` e `not-applied` viram findings do I4 com os mesmos dois códigos e textos da Task 4 e `source` = `item.source` (`arquivo:linha`), como as outras findings do item.
- [ ] Testes primeiro em `item.test.ts` (o arranjo que ele já usa): obrigação com teste sem asserção de método `void` → I4 `failed` com `verify.rule-not-exercised`; com asserção → `done`.
- [ ] Doc do item 4 de `verify --item` e uma linha no CHANGELOG (completa a linha Breaking da PR A).
- [ ] Linha de base local; `src/cli/declaration-first.test.ts` verde e com o tempo anotado.
- [ ] Commit(s). Abrir a PR B com base na branch da PR A.

### Task 6: Gate de cada PR (agentes separados de quem escreveu)

- [ ] `crapper` (CRAP < 10 ou igual/menor que a base), `dryer` (nada >= 0,8), `mutator` nos arquivos de código do diff (sobrevivente em linha mudada morto ou explicado como equivalente; mutante de arquivo testado só por `test/*.test.ts` conferido mutando o arquivo real), comandos do `CLAUDE.local.md`.
- [ ] `code-review` nível high sobre o diff.
- [ ] `security-audit`: workflow completo, perfil `quick`, limitado ao diff (a PR executa processo e carrega código do projeto com um plugin).
- [ ] `bun test test/evals-` uma vez no head da PR B, para saber se o `done` dos testes de evals mudou.
- [ ] Corpo da PR em inglês: requisito atendido (citação), o que muda, `## ub-mode`, `## code-review`, `## security-audit`, `Closes #<sub-issue>`.

## Veredito da revisão EGM (2026-12-13)

Uma rodada, cinco personas em paralelo (`zoom-out`, `comprehension`, `design`, `implementation-readiness`, `codebase-details`), `Mode: REVIEW`. Nenhum Blocker: GO.

Majors corrigidos: medição com comandos e números brutos na spec, e a base `b151e49` explicada; tabela de riscos; abordagens 5 (mutação por linha) e 6 (desligável) acrescentadas e rejeitadas com motivo; gatilho de volta na ADR; glossário e origem do `covers` no JUnit; PR A só fecha o caminho de `verify <NNNN>`, I4 marcado como da PR B e "sem versão entre A e B"; prefixos listados; `scopedTestCommand` movido para `test-scope.ts` (evita o ciclo); dono do invariante e método achado pelo nome; nome e forma de `AGENTIC_DDD_MUTANT`; `ruleIds`, `MutantOutcome` e textos dos códigos fixados; `scopedStatus` com forma nova; caminhos de covering relativos e sem repetição; testes de vários intervalos e de caso sumido; ordem de avaliação do resultado; erro de coleta listado nos limites; R1 reescrito ("nenhum teste depende").

Majors rejeitados, com motivo:
- Tratar invariante da entidade como "sem alvo" (zoom-out, design): o mutante ainda pega o teste que nem toca a entidade, que é o caso do teste vazio citado na #274; o custo é um laço de intervalos.
- Opção de desligar o gate (design, zoom-out): quem o gate vigia é o executor sob pressão; a opção seria o primeiro atalho dele. Em troca, a ADR diz o gatilho de volta (falha sem conserto no `ci-windows`).
- Tirar detalhe das Tasks 2 e 3 (zoom-out): as personas de prontidão pediram o oposto (regra de nenhuma decisão para quem executa); o detalhe fica.
