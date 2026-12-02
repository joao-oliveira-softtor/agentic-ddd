> Situação: plano proposto em 2026-12-01, em escrita (blocos commitados um a um). Nenhum código desta etapa foi escrito. A execução começa depois que a fatia G da etapa 4 (#243) tiver PR aberta e o Fable fechar as decisões abertas.

# Plano: linguagem de negócio, etapa 5 (a diferença entre duas versões do texto vira proposta)

## Contexto

Até a etapa 4, num módulo que declara `text` no `agentic.config.ts`, o `.agentic` é a fonte: `agentic-ddd generate` escreve decorators e esqueletos a partir dele, e o `compile` falha com `lang.drift` quando o código diverge do texto ([ADR-0012](../../adr/ADR-0012.md)). A proposta de mudança (`changes/NNNN-<slug>/proposal.md`) continua nascendo do código: `compile --draft-change <slug>` compara o lock com a IR dos decorators. A etapa 6 fez o Domain MCP aceitar um trecho de texto em `propose_change` ([ADR-0013](../../adr/ADR-0013.md)), mas esse trecho vira um Delta e escreve código, nunca o `.agentic`.

A etapa 5 fecha as duas pontas: a mudança no texto vira a proposta (delta e itens de trabalho afetados), e a proposta que chega pelo MCP ou por bundle passa a caber num módulo cuja fonte é o texto.

**Base.** Esta pilha nasce da última fatia da etapa 4 (fatia G, sub-issue #243) com a última fatia da etapa 6 (`feat/lang-mcp-text-247`, sub-issue #247) trazida por merge, por decisão do Fable ([comentário na #217](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/217#issuecomment-7319569131)). Planos anteriores: [etapa 4](2026-12-01-business-language-phase-4.md) (PR #251, molde deste) e [etapa 6](2026-12-01-business-language-phase-6.md) (PR #248).

## Termos usados neste plano

- **Fable**: o agente que decide; fecha as decisões abertas antes da execução. **Gestor**: quem escreveu este plano e coordena a execução. **Operário**: o subagente que implementa uma tarefa. **Scout**: subagente de busca, só leitura.
- **IR**: a representação do domínio (`src/contracts/ir.ts`), montada dos decorators (`analyzeProject`) ou do texto (`checkLang` → `ir`). **Lock**: `.agentic/domain.lock.json`, a IR da última compilação aplicada mais a lista de propostas aplicadas.
- **Proposta**: `changes/NNNN-<slug>/proposal.md`, com o bloco `delta:` (listas de ids `added`, `modified`, `removed`), `acceptance:` (critérios `given`/`when`/`then` com `covers`) e a seção `## Motivo`. **Não confundir** com o **Delta JSON** (`src/compiler/delta/schema.ts`), o contrato do `propose_change` do MCP, que só acrescenta.
- **Itens afetados**: os itens de trabalho que a proposta obriga, `[...added, ...modified]` (`removed` não obriga).
- **`semanticDiff(antes, depois)`** (`src/compiler/diff.ts:332`): a diferença entre duas IRs por elemento, com `added`, `modified` ou `removed`; ignora `source`.
- **Módulo em texto**: módulo com `text` no config. **Módulo em decorators**: os outros.
- **Trecho** (fragment): o `text` do `propose_change`, que só acrescenta (ADR-0013 D1). **Bundle**: o pacote compilado que o MCP devolve e que `agentic apply` grava no projeto (ADR-0007 D10).
- **Base**: o commit em que o servidor compila a proposta (`HEAD`), numa worktree temporária.
- **Fatia**: uma PR com a própria sub-issue, filha da #217. **ub-mode** e **Ponytail**: as regras de trabalho do usuário (testes primeiro, medição com `crapper`, `dryer`, `mutator`; a menor mudança que resolve tudo). **EGM**: os cinco revisores do plano.

## Requisitos (com a origem)

| # | Requisito | Origem (citação literal) |
|---|---|---|
| R1 | A diferença entre duas versões do arquivo da linguagem vira uma proposta de mudança | #217: "The difference between two versions of the business language file becomes a change proposal" |
| R2 | A proposta traz o delta e os itens de trabalho afetados | #217: "(delta and affected work items)" |
| R3 | Uma mudança no texto produz uma spec viva | #217: "so a change in the text produces a living spec" |
| R4 | Encaixe entre proposta (MCP ou bundle) e módulo em texto, numa fatia, com as opções | comentário do Fable na #217: "O encaixe entre proposta (MCP ou bundle) e módulo em texto é da **etapa 5**: o plano dela traz uma fatia para isso, com as opções (a proposta também escreve o trecho no `.agentic`; ou é recusada com mensagem que manda editar o texto; ou o `text` do MCP passa a ser a versão nova do módulo e a diferença vira a proposta)." |
| R5 | A pilha nasce da última fatia da etapa 4 com a última da etapa 6 por merge, que resolve os conflitos uma vez só | mesmo comentário: "A pilha da etapa 5 nasce da última fatia da etapa 4 com a última fatia da etapa 6 trazida por merge (ou da `main`, se as duas já tiverem entrado). Esse merge resolve os conflitos dos arquivos comuns da linguagem uma vez só." |
| R6 | Decidir se remover e renomear entram no Delta para propostas vindas do texto | plano da etapa 4, decisão C-a: "a etapa 5 decide se propostas vindas do texto precisam disso no Delta" |
| R7 | ADR-0014; plano em `docs/superpowers/plans/`; a última fatia diz em `docs/ROADMAP.md`, `README.md` e `CHANGELOG.md` que as etapas 1 a 6 estão entregues | goal desta etapa (Fable, 2026-12-01): "ADR desta etapa: `ADR-0014.md`"; "A última fatia atualiza `docs/ROADMAP.md`, `README.md` e `CHANGELOG.md` dizendo que as etapas 1 a 6 estão entregues." |

Pendências que outras etapas deixaram com a 5 (consideradas na decisão I, não são requisitos da #217): comentário de execução da etapa 6 na #218, "**Fica para a etapa 5 (e para a 4):** acrescentar a um item que já existe (método ou regra numa entidade, `uses`/`emits` num caso de uso); mandar o módulo inteiro e o servidor calcular a diferença; remover e renomear; operators e relações pelo `propose_change`."

A #217 diz "Direction only" e não lista exclusões. As exclusões abaixo são minhas, cada uma com o motivo.

## Não objetivos

- **Mudança que a IR não vê.** Os exemplos das regras (`example given … when … then …`), os parâmetros dos métodos e os campos de `<Nome>Props` não estão na IR (`IRInvariant` e `IRMethod`, `src/contracts/ir.ts:33-48`). Um texto que muda só isso não gera proposta (`proposal.draft-no-change`, `src/compiler/changes/draft.ts:37-41`), como hoje com os decorators; o `generate` reescreve parâmetros e o brief do texto leva os exemplos (ADR-0012 D4 e D8). Pôr exemplos ou parâmetros na IR muda o lock e o `specHash` de todo projeto.
- **O Delta JSON não muda** (decisão C): remover e renomear continuam fora dele.
- **Módulo inteiro pelo MCP** (um parâmetro novo além de `delta` e `text`): ver decisão E; fora na recomendação.
- Suporte de editor (ADR-0013 D8); medição com modelo menor (nenhuma pedida nesta etapa).
- As fatias F e G da etapa 4 (instruções dos agentes e migração do `orders`): são de outro gestor; este plano só as supõe (seção "Suposições").

## Levantamento

Lido em 2026-12-01 por dois scouts (sonnet) e conferido por mim por amostragem, em duas árvores: **S4** = `feat/lang-remove-rename-241` em `bed94a0` (etapa 4 até a fatia E) e **S6** = `feat/lang-mcp-text-247` em `e7653b9` (etapa 6 completa). Nenhuma das duas tem o código da outra: o que junta as duas está marcado "pela leitura". Citações sem prefixo valem para as duas.

### Como uma proposta nasce hoje

| Passo | Onde | O que faz |
|---|---|---|
| Opção `--draft-change <slug>` | S4:`src/cli/commands/compile.ts:11`, `:23`; S4:`src/compiler/compile.ts:166-181` | chama `writeDraft` dentro de `compile()`, só no modo de escrita (`compile.draft-with-check` com `--check`) |
| Diferença | S4:`src/compiler/changes/draft.ts:34` | `semanticDiff(lock?.ir ?? EMPTY_IR, ir)` sem os itens `docs`, com `ir` = IR **do código** |
| Recusas | `draft.ts:23-41` | slug fora de kebab-case, proposta aberta (`proposal.open-exists`), diferença vazia (`proposal.draft-no-change`) |
| Arquivo | `draft.ts:54-59`; `src/compiler/changes/proposal.ts:358-376` (`renderDraft`) | `changes/NNNN-<slug>/proposal.md` com `origin: code-first`, `delta:` (`added`, `modified`, `removed`, listas de ids), `acceptance: []` e `## Motivo` vazio |
| Número | `proposal.ts:348-356` (`nextChangeId`) | o maior número existente mais 1, quatro dígitos |
| Conferência no `compile` | S4:`src/compiler/changes/reconcile.ts:248-253` (`compile.change-without-proposal`), `:256-261` (`proposal.delta-mismatch`, a partir de `deltaProblems`, `:95-112`), `:172-190` (`proposal.covers-unknown`), `:236-240` (`proposal.open-without-change`: proposta aberta antes do código, o caminho "proposal-first") | a proposta aberta tem de dizer exatamente o que `semanticDiff(lock, IR do código)` diz |
| Aplicação | `reconcile.ts:276-284`; `src/compiler/lock.ts:14-16` | o lock ganha um `LockChange` com `items` (a diferença) e `additions` |
| Itens afetados | S4:`src/compiler/verify/work-items.ts:13`, `src/compiler/state.ts:161`, `src/compiler/verify/gates.ts:199` | `[...delta.added, ...delta.modified]`; `verify` junta as obrigações de `additionObligations` (`src/compiler/verify/index.ts:83-90`) |
| Critérios | `gates.ts:182-193` (`verify.criterion-untested`), `:261-268` (manual) | cada critério não manual de `acceptance` exige um teste `covers(['criterion:NNNN/<id>'])` |

Exemplo do formato aplicado: `changes/archive/0002-cancelamento-exige-motivo/proposal.md` (`origin: proposal-first`, três critérios em `acceptance`).

### O que o Delta JSON diz e não diz

- Só declara itens novos e adições a item existente (`additionTarget`, S4:`src/compiler/delta/schema.ts:649`, `:894`, `:926`; "each existing item takes one addition entry", `:391`).
- Recusa redeclarar: "already exists in the base; removing or redeclaring existing items is not supported" (`schema.ts:490`) e "removing or renaming existing items is not supported" (`:506`).
- Remover e renomear ficaram fora dele por decisão C-a da etapa 4 (ADR-0012 D5): moram no gerador do texto. **O bloco `delta:` da proposta é outra coisa** e já diz `removed`; renomear aparece nele como `removed` mais `added`.
- Os exemplos das regras estão no Delta (`invariants[].examples`, `schema.ts:63-67`, até 20 por regra, `:35`), não na IR.

### O que a etapa 4 já entrega para "texto vira proposta"

- `generate` compara `semanticDiff(IR do código, IR do texto)` do módulo, sem adapters (S4:`src/compiler/lang/generate.ts:703-719`), escreve o código e imprime `next: bun run agentic compile --draft-change <módulo>-from-text` (S4:`src/cli/commands/generate.ts:119`). `--rename` e `--allow-remove`: `generate.ts` do comando, `:342-365`; renomear em S4:`src/compiler/lang/rename.ts:318`.
- A trava `lang.drift`: `langErrors` (S4:`src/compiler/lang/drift.ts:18-50`, `textDrift` em `:11-15`) roda **dentro de `compile()`** (S4:`compile.ts:137-138`), antes das regras, do lock e do `--draft-change` (`:140-181`), para todo chamador, não só o CLI.
- Logo: editar o texto, rodar `generate` e depois `compile --draft-change <slug>` já produz uma proposta com `added`/`modified`/`removed`. **O que falta**: (1) a proposta só existe depois de o código ser gerado: com o texto à frente do código, `compile --draft-change` para em `lang.drift` (`compile.ts:137`); (2) ela sai com `acceptance: []`, mesmo quando o texto traz os exemplos das regras; (3) nada liga o `propose_change` e o bundle a um módulo em texto.
- `checkLang(source, { file? })` devolve `{ ok: true, delta, ir, extras }` ou `{ ok: false, errors }` (S4:`src/compiler/lang/check.ts:16-18`, `:96`).

### De onde podem vir as duas versões do texto

- **O lock**: a IR da última compilação aplicada, lida do disco (`readLock`, S4:`compile.ts:156`). Num módulo em texto, a trava garante que, a cada `compile` que passa, IR do código = IR do texto; então a IR do lock é a do texto naquela compilação.
- **O git**: nada em `src/` lê um `.agentic` ou um lock de commit anterior. O git só aparece no bundle: `rev-parse` e `git show` do `apply` para conferir a base (S6:`src/compiler/bundle/apply.ts:277-317`), `resolveBase` (`src/compiler/bundle/candidate.ts:109`, `:128`) e `baseRef: 'HEAD'` do MCP (S6:`src/mcp/index.ts:155`).
- **Um segundo arquivo**: nenhum comando recebe dois `.agentic`; `spec` lê um só.
- **O MCP**: manda só o trecho (`text`) e o markdown da proposta; o servidor lê config e lock da base dentro da worktree temporária (filho `bundle-base`, S6:`src/compiler/bundle/index.ts:282-298`).

### O que acontece hoje com `propose_change` em módulo em texto (pela leitura das duas árvores)

1. S6:`src/mcp/index.ts:141-180`: tamanho (256 KiB), exatamente um de `delta`/`text`, escopo, base `HEAD`; no slot único: `parseProposal(text)` (S6:`src/compiler/lang/check.ts:229`), `coversModule`, `compileBundle`.
2. `compileBundle` (S6:`bundle/index.ts:681`) cria uma worktree temporária da base (`withWorktree`), `renderOnBase` (`:356`) passa o texto por `checkProposal(text, base.lock.ir)` (S6:`check.ts:238-252`), que devolve **só o Delta** (os `extras` ficam para trás); `renderChecked` (`:381`) e `writeRendered` (`:415`) escrevem o código; `writeProposal` (`:458-475`) grava o markdown do cliente em `changes/NNNN-<slug>/`.
3. Ainda na worktree, o filho roda `compile --config` (S6:`bundle/index.ts:489-496`). Com o código da etapa 4, esse `compile` passa por `langErrors` (S4:`compile.ts:137`): o item novo está no código e não no `.agentic` da base, então **`lang.drift`**, e `compileBundle` falha com `bundle.compile-failed`. Nenhum arquivo do projeto é tocado; o cliente recebe o erro.
4. O mesmo vale para `delta` JSON e para o `text` (os dois passam por `renderChecked`).
5. Um bundle antigo (feito antes de o módulo declarar `text`) aplicado com `agentic apply`: o `apply` move os arquivos com backup e roda `compile` (S6:`apply.ts:519-532`); `lang.drift` faz o `compile` falhar, `tx.rollback()` desfaz tudo, inclusive `changes/NNNN-<slug>/`, e o erro é `apply.compile-failed` (`:533-536`, `:502`).
6. Se o código do bundle chegasse ao disco por outro caminho, `generate` apagaria os itens que ainda são esqueleto (estão no código e não no texto, S4:`generate.ts:717-719`, `:738`) e recusaria os já implementados (`lang.remove-implemented`, `:536-558`).

**Diferença em relação ao comentário do Fable.** O comentário supõe "a proposta aplicada deixa o código à frente do texto, a trava falha, e um `generate` apagaria o que a proposta escreveu". Pela leitura, a falha vem antes: no servidor (passo 3) ou no `apply` (passo 5), sem nada escrito. Nada é corrompido; a porta só fica fechada. A Task 6 prova isso no código juntado antes de qualquer mudança.

### O que o merge das etapas 4 e 6 encontra

Ensaio com `git merge-tree --write-tree` (só leitura), em 2026-12-01:

| Contra | Conflitos de conteúdo | Juntados sem conflito |
|---|---|---|
| fatia E (`bed94a0`) × `e7653b9` | `src/compiler/lang/check.ts`, `check.test.ts`, `parse.test.ts`, `tokens.ts`, `wording.ts`, `src/contracts/codes.ts` | `parse.ts`, `src/compiler/delta/schema.ts`, `src/compiler/bundle/index.ts`, `tokens.test.ts`, `wording.test.ts` |
| fatia F (`7641108`, PR #260, em andamento) × `e7653b9` | os mesmos seis | os mesmos |

A fatia G ainda não tem branch; pelo plano da etapa 4 ela mexe em `README.md`, `docs/ROADMAP.md`, `CHANGELOG.md`, `examples/orders/**`, `agentic.config.ts` e no lock, e a etapa 6 já mexeu nos três documentos: **suposição** de conflito nos três documentos (as linhas "etapas entregues" e o topo de `## [Não lançado]`).

Achados que o merge não mostra como conflito:

- **Restrições de campo somem num trecho.** Depois do merge, `parse.ts` (etapa 4) lê `min`, `integer`, `values` e a descrição em `extras.fieldRules`, mas `checkProposal` (etapa 6) devolve só o Delta (S6:`check.ts:238-252`). Um trecho com `quantity: number integer min 1` seria aceito e o código gerado sairia sem a restrição, em silêncio. Decisão G.
- **Testes do MCP não usam o `orders`.** `test/mcp.test.ts` e `test/mcp-http.test.ts` usam `shopRepo` (projeto temporário, `test/helpers/shop-repo.ts`); a migração do `orders` para texto (fatia G) não os quebra (pela leitura). Os `evals` não foram conferidos.
- **O `apply` já pode gravar o `.agentic`.** O `apply` só escreve sob as pastas dos módulos e a pasta da proposta (S6:`apply.ts:76-96`), e o `text` de um módulo fica preso à pasta dele (`lang.text-outside-module`, etapa 4); o arquivo de texto já está dentro do que o `apply` aceita.
- **Não existe impressor de Delta para texto.** Nada em `src/compiler/lang/` ou `src/compiler/delta/` escreve `.agentic` a partir de um Delta; a etapa 4 só lê texto.
