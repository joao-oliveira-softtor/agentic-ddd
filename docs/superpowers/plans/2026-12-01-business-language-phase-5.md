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

## Decisões abertas (o Fable fecha antes da execução)

Resposta esperada, por extenso: **"A0 B1 C1 C-ac1 D1 E1 G1 H1 I1"** (as recomendações), ou essa linha com as trocas. Para cada uma: as opções, o que muda para (a) quem escreve o domínio em texto e (b) um modelo menor ou agente que implementa ou propõe a partir disso, o custo de desfazer e a minha recomendação. As tarefas seguem as recomendações; cada decisão diz o que muda se a escolha for outra. Correspondência com as linhas do ADR-0014 (Apêndice A): A→D1, B→D2, C→D3, D→D4, E→D5, G→D6, H e I ficam só no plano.

### A. De onde vêm as duas versões (R1)

| Opção | (a) Quem escreve o texto | (b) Modelo menor ou agente | Desfazer |
|---|---|---|---|
| **A0. O lock (IR da última compilação) contra o texto da árvore de trabalho** | edita o `.agentic` e pede a proposta; não diz nada sobre versões | recebe a proposta que o `compile` vai aceitar | baixo |
| A1. O `.agentic` commitado (`git show HEAD:<arquivo>`) contra o da árvore de trabalho | idem, mas precisa ter commitado a versão anterior | idem | baixo |
| A2. Dois arquivos (`<antigo>.agentic <novo>.agentic`) | escolhe os dois arquivos | recebe uma proposta sem número nem conferência contra o lock | baixo |
| A3. Duas revisões do git (`--from <rev> --to <rev>`) | escolhe as revisões | idem A1 | médio (opções novas de CLI) |

Por que A0: o `compile` aceita a proposta só se o `delta:` dela for exatamente `semanticDiff(lock, IR do código)` (`reconcile.ts:256-261`). Depois do `generate`, a trava garante IR do código = IR do texto; então a única "versão antiga" que dá uma proposta que passa é a do lock. A1 e A3 divergem do lock quando a última compilação não foi commitada (a proposta cai em `proposal.delta-mismatch`) e trazem o git para o compilador, que hoje não o usa fora do bundle. A2 é uma comparação para leitura, sem número nem conferência; ninguém pediu. Limite de A0: a "versão antiga" é uma IR, não um texto, então exemplos e parâmetros não contam (Não objetivos). Se A1: a Task 4 lê o arquivo por `git show` (ajudante novo, com `execFile` e sem shell) e a proposta é conferida contra o lock como hoje. Se A2: a Task 4 vira uma opção de `spec` que imprime o `delta:` sem gravar.

### B. A superfície (R1)

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| B0. Nada novo: o caminho é `generate` e depois `compile --draft-change` (já funciona) | dois comandos, nessa ordem; a proposta só depois do código | — | nenhum |
| **B1. `compile --draft-change <slug>` lê o texto nos módulos em texto** | um comando antes ou depois do `generate`; a proposta pode ser revista antes de o código mudar | o fluxo e as instruções da etapa 4 continuam valendo | baixo |
| B2. `generate --draft-change <slug>` | o `generate` escreve código e proposta juntos | idem | médio (opção nova) |
| B3. Comando novo (`agentic-ddd propose <slug>`) | um comando a mais para lembrar | idem | médio (comando novo) |

Por que B1: é o comando que a skill, o bloco do `AGENTS.md` e a saída do `generate` já mandam rodar (S4:`commands/generate.ts:119`); nada novo para lembrar. Comportamento (Task 4): erros do texto continuam fatais; a divergência código × texto não impede o rascunho; se o código está atrás do texto, o `compile` grava só a proposta, sai 0 e diz `next: bun run agentic generate`, sem gravar lock nem skills; senão segue como hoje. Se B0: some a Task 4; ficam a Task 5 (critérios, então no `draft.ts` sobre a IR do código) e a fatia C. Se B2 ou B3: a função da Task 4 é a mesma, chamada de outro comando.

### C. O que a proposta contém e como diz remover e renomear (R2, R6)

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **C1. O formato de hoje**: `delta:` com ids em `added`, `modified`, `removed`; itens afetados como hoje (`[...added, ...modified]`, `work-items.ts:13`); o Delta JSON não muda | lê a mesma proposta de sempre | recebe os itens por `next` e `packet`, como hoje | nenhum |
| C2. Formato próprio para proposta vinda do texto (por exemplo, com o trecho do texto que mudou) | lê o texto que mudou dentro da proposta | dois formatos de proposta para entender | médio (formato novo, `parseProposal` e `reconcile` mudam) |
| C3. O Delta JSON ganha `removals` e `renames` (a C-b da etapa 4) | — | agentes do MCP passam a poder apagar código de quem aplica o bundle | alto (contrato do MCP); ADR-0010 D1 e ADR-0012 D5 recusaram |

Resposta a R6: **não**. O bloco `delta:` da proposta já diz `removed`; o Delta JSON é o contrato do MCP e continua só acrescentando.

Critérios de aceite:

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **C-ac1. Os exemplos das regras viram critérios**: para cada regra em `added` ou `modified`, cada `example given … when … then …` vira um critério `{ id: <slug da regra>-<n>, covers: [<id da regra>], given, when, then }` | escreve o exemplo uma vez, no texto; ele vira critério que o `verify` cobra | recebe na proposta o que testar, com um id para o `covers` | baixo (a proposta é um rascunho que a pessoa pode editar) |
| C-ac2. `acceptance: []`, como hoje | escreve os critérios à mão na proposta, repetindo os exemplos | igual a hoje | nenhum |

Por que C-ac1: é a leitura que faço de "a change in the text produces a living spec" (R3): o que o texto diz como exemplo passa a ser cobrado pelo `verify` (`verify.criterion-untested`, `gates.ts:182-193`). É interpretação minha, por isso também está em "Decisões que tomei sem pedido por trás". Custo: um teste a mais por exemplo, além da regra coberta (gate G4). Se C-ac2: some a Task 5.

### D. Como um renomear aparece na diferença

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **D1. Não é reconhecido**: sai `removed` do velho e `added` do novo; quando os dois são do mesmo tipo, o rascunho imprime a dica da etapa 4 (`hint: if this is a rename, run generate --rename <velho>=<novo> to keep the body`) | troca o nome no texto e, para guardar o corpo, usa `--rename` no `generate`, como na etapa 4 | o item novo é obrigação; testes com o id velho falham em `verify.covers-unknown`, como na etapa 4 | nenhum |
| D2. `compile --draft-change --rename a=b` grava um `renamed:` na proposta | passa a opção em dois comandos | vê o renomear na proposta | médio: chave nova no formato e no `reconcile` |
| D3. Adivinhar pela forma | nada | pode receber o corpo no item errado | — (recusada na etapa 4, ADR-0012 D5) |

Por que D1: a diferença entre duas IRs não sabe de renomear, e o `reconcile` também verá `removed` mais `added` depois de `generate --rename` (a IR do código perde o id velho e ganha o novo); a proposta bate com ele sem mudar nada. Se D2: entra uma tarefa em `proposal.ts` e `reconcile.ts`.

### E. Encaixe do MCP e do bundle com módulo em texto (R4)

Hoje (Levantamento, pela leitura): tudo falha alto no servidor com `bundle.compile-failed` por `lang.drift`; nada é escrito; a porta está fechada para módulos em texto.

| Opção | (a) Quem escreve o texto | (b) Agente pelo MCP | Desfazer |
|---|---|---|---|
| **E1. O trecho entra no `.agentic`**: num módulo em texto, o servidor acrescenta o trecho (sem a linha `module`) ao fim do `.agentic` da base, confere o texto inteiro, roda `generate` na worktree temporária no lugar de `renderChecked`, e o bundle leva o `.agentic` novo junto com o código; `apply` grava os dois. O `delta` JSON num módulo em texto é recusado (`bundle.text-module`) com a frase "send the change as `text`" | recebe o próprio arquivo com o trecho do agente no fim, e o código gerado dele; o texto continua a fonte | manda o mesmo trecho que hoje; num módulo em texto o JSON deixa de servir | médio: o bundle passa a carregar o `.agentic` |
| E2. Recusar os dois com orientação (`bundle.text-module`: "edit `<arquivo>` and run `generate`") | edita o texto à mão | não consegue propor nada num módulo em texto (depois da fatia G, nem no `orders`) | baixo |
| E3. Parâmetro novo com a versão nova do módulo inteiro (`module_text`); a diferença contra a base vira a proposta (o núcleo da fatia B) | idem E1, e o agente pode mudar e remover | precisa ler o texto atual antes (não conferi se `domain_source`, S6:`src/mcp/index.ts:423`, serve o `.agentic`); pode alterar e remover itens; remover código já escrito continua recusado (sem `--allow-remove` remoto) | alto depois de publicado (superfície do MCP) |
| E1 com o JSON também (imprimir o Delta como texto) | igual E1 | o JSON continua servindo | médio; exige um impressor de Delta para texto, que não existe |

Por que E1: fecha a porta sem superfície nova no MCP, mantém `text` como "trecho que só acrescenta" (ADR-0013 D1), e o trecho chega ao `.agentic`, que é a fonte (ADR-0012 D1). Acrescentar ao fim basta porque o trecho só traz itens novos; o `apply` já aceita gravar o `.agentic` (está na pasta do módulo). O servidor continua só compilando código que ele mesmo gera a partir de nomes validados (ADR-0007 D9): o `generate` usa o mesmo `literal` do render. Se E2: a fatia C vira uma recusa e um teste. Se E3: entra um parâmetro em `propose_change` e uma tarefa de leitura do texto, com revisão de segurança completa; ADR-0013 D1 já reserva "outro parâmetro" para isso.

### F. Os fluxos completos (para as recomendações)

Quem escreve o texto, num módulo em texto:

1. Edita `examples/orders/orders.agentic` (por exemplo, acrescenta `reopen()` a `Order` com a regra `reabre-so-cancelado` e um exemplo).
2. `bun run agentic compile --draft-change reabrir-pedido`: grava `changes/0004-reabrir-pedido/proposal.md` com `added: ["method:Order.reopen", "invariant:Order/reabre-so-cancelado"]`, o critério `reabre-so-cancelado-1` vindo do exemplo, e diz `next: bun run agentic generate` (o código está atrás do texto).
3. Preenche `## Motivo` (e ajusta os critérios, se quiser).
4. `bun run agentic generate`: escreve o esqueleto de `reopen`.
5. `bun run agentic compile`: passa (a proposta diz o que o código mudou).
6. O executor pega `bun run agentic next` e `bun run agentic packet method:Order.reopen`, implementa o corpo e os testes (`covers(['method:Order.reopen'])`, `covers(['criterion:0004/reabre-so-cancelado-1'])`).
7. `bun run agentic verify 0004` dá `done`; o `compile` seguinte arquiva a proposta.

A ordem 4 antes de 2 também funciona (é a da etapa 4).

O agente pelo MCP, num módulo em texto:

1. Lê o domínio (`domain_overview`, `domain_element`) e a sintaxe (`authoring_guide`, `references/business-language.md`).
2. Chama `propose_change` com `text` (só itens novos; pode citar `Order.cancel`) e o markdown da proposta.
3. O servidor confere tamanho e escopo, acrescenta o trecho ao `.agentic` da base numa worktree temporária, roda `generate` e `compile` ali e devolve o bundle (código, `.agentic` novo, proposta, briefs).
4. Quem tem o repositório roda `agentic apply <bundle>`: grava código, `.agentic` e `changes/NNNN-<slug>/`, e o `compile` passa.
5. Daí em diante, os passos 6 e 7 acima.

### G. Restrições de campo num trecho (revelada pelo levantamento)

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **G1. Num módulo em decorators, um trecho com restrição ou descrição de campo é recusado (`lang.not-proposable`, frase nova "field constraints …"); num módulo em texto (E1) elas vão no `.agentic` e o `generate` as escreve** | — | sabe na hora que a restrição não cabe ali | baixo |
| G2. Aceitar e descartar com aviso na resposta | — | o código sai sem a validação pedida | baixo, mas perde intenção |
| G3. Levar as restrições ao Delta JSON | — | o JSON também as aceita | alto; ADR-0012 D2 recusou |

Por que G1: hoje elas somem em silêncio depois do merge; a recusa segue a regra da etapa 6 para operators e relações ("nunca descartar a intenção", ADR-0013 D2). Fica na fatia A porque nasce do merge.

### H. A integração por merge: fatia própria ou passo da primeira

| Opção | Revisão | Desfazer |
|---|---|---|
| **H1. Fatia própria (A)**: o merge de `feat/lang-mcp-text-247`, a resolução dos conflitos e a recusa da G1 | a PR mostra a etapa 6 inteira (já revisada nas #253 a #255); quem revisa lê só o commit de merge (`git show --remerge-diff <merge>`) e o commit da G1; as fatias seguintes mostram só o que é delas | baixo |
| H2. Passo da fatia B | a PR da B mostraria a etapa 6 inteira junto com o núcleo desta etapa | baixo |

Por que H1: diff limpo nas fatias B a D; o merge traz comportamento novo para revisar (a junção de `check.ts` e a G1), então não é uma PR vazia.

### I. Pendências que a etapa 6 deixou com a 5

Acrescentar a item existente por texto, módulo inteiro pelo MCP, remover e renomear pelo MCP, operators e relações pelo `propose_change`.

| Opção | Desfazer |
|---|---|
| **I1. Fora desta etapa**, com uma issue nova cada uma se o Fable quiser; a #217 não as pede, e E1 já abre as adições em módulo em texto | nenhum |
| I2. Entram (E3 e mais) | alto: superfície do MCP e apagar código remoto |

## Decisões que tomei sem pedido por trás (para vetar)

1. C-ac1 é a minha leitura de "living spec" (R3).
2. Id do critério vindo de exemplo: `<slug da regra>-<n>`, `n` a partir de 1 na ordem do texto; o `id` passa pela regra de kebab-case de `proposal.ts` (`proposal.criterion-id-invalid`); se o slug da regra não passar, o critério sai `regra-<n>` com o `covers` certo.
3. `origin` do rascunho continua `code-first` (nenhum código lê o campo além do parser, `proposal.ts:160-164`).
4. No B1, com o código atrás do texto, o `compile --draft-change` sai 0 e não grava lock nem skills; a trava continua no `compile` seguinte.
5. No E1, os erros do texto inteiro voltam com a linha do trecho (linha menos as linhas da base e da junção); a língua das mensagens é a do arquivo da base (primeira palavra dele), não a do trecho: ADR-0013 D7 passa a valer, num módulo em texto, pela língua do arquivo.
6. Códigos novos: `bundle.text-module` (E1, JSON em módulo em texto). `lang.not-proposable` ganha uma frase (G1), sem código novo.
7. A dica de renomear (D1) só aparece no rascunho, como texto; nada muda no formato.

## Suposições sobre as fatias F e G da etapa 4 (conferir no passo 2 da Execução)

As duas estão sendo executadas por outro gestor; este plano não mexe nas branches delas e supõe o que o plano da etapa 4 diz que entregam:

| Fatia | Supõe | Onde o plano depende disso | Se não for assim |
|---|---|---|---|
| F (#242, PR #260, `feat/lang-agent-instructions-242`) | os textos do Apêndice D do plano da etapa 4 na skill, nas referências, no bloco do `AGENTS.md` (`fillMarkers` com `textModules`) e nos núcleos de papel | Task 9 acrescenta uma linha ao lado deles | a Task 9 relê os arquivos e ajusta onde a linha entra |
| G (#243, sem branch em 2026-12-01) | `orders` declara `text: 'orders.agentic'`; a proposta `0003-orders-from-text` aplicada e arquivada; `README.md` com "(etapas 1 a 4 entregues; …)", `docs/ROADMAP.md` com "As etapas 1 a 4 estão entregues (…, a 4 no [ADR-0012](adr/ADR-0012.md)). As etapas 5 e 6 são direção"; sete itens no topo de `## [Não lançado]` | Task 1 (resolução dos documentos), Task 10, exemplo da seção F (próxima proposta `0004`) | a Task 1 resolve pelo texto real; a Task 10 para e avisa o gestor |
| G | a fatia G passa no CI com o `orders` em texto | base da fatia A | a fatia A espera a PR da G ficar verde |

## Fatias (uma PR e uma sub-issue cada)

| Fatia | Entrega | Requisitos | Tarefas | Depende de | Sub-issue |
|---|---|---|---|---|---|
| A | Etapas 4 e 6 juntas por merge; restrição de campo recusada num trecho | R5, decisões G e H | 1, 2 | fatia G da etapa 4 (#243) | a criar |
| B | Proposta a partir do texto, com os exemplos das regras como critérios; ADR-0014 | R1, R2, R3, R6, R7 (ADR) | 3, 4, 5 | A | a criar |
| C | `propose_change` e bundle num módulo em texto | R4 | 6, 7, 8 | A | a criar |
| D | Instruções dos agentes e documentos da etapa (etapas 1 a 6 entregues) | R7 | 9, 10 | B e C | a criar |

Motivo dos cortes: regra de PR pequena com um assunto e uma sub-issue (CLAUDE.md global, "Trabalho em stack"). A é a integração que o Fable pediu (R5) e fica sozinha para que as PRs seguintes mostrem só o que é delas (decisão H). B (o núcleo: compilador e proposta) e C (o servidor MCP e o `apply`, alto risco, revisão de segurança completa) não dependem uma da outra e saem **em paralelo**, cada uma da A (regra "fatias sem dependência entre si saem em paralelo"); mexem em arquivos diferentes (B: `compile.ts`, `changes/`; C: `bundle/`, `mcp/`, `lang/check.ts`). D nasce da C e recebe a B por merge, como esta etapa faz com a 6; os documentos só mudam nela (regra do gestor). Cada fatia passa o CI sozinha.

## Plano técnico

### O que já existe e é reaproveitado

- `semanticDiff` (`src/compiler/diff.ts:332`) e o filtro de `textDrift` (módulo, sem adapters, S4:`drift.ts:11-15`).
- `writeDraft` e `renderDraft` (S4:`draft.ts:16`, `proposal.ts:358`); `parseProposal` (`proposal.ts`) para conferir o rascunho; a regra de kebab-case dos critérios.
- `loadModuleText` (S4:`generate.ts:49`), `checkLang` (`check.ts:96`), o id das regras do texto (`invariant:<Entidade>/<id>`, S4:`src/compiler/lang/build-ir.ts:60`) e os exemplos no Delta (`invariants[].examples`).
- A dica de renomear da etapa 4 (decisão 15 da execução D–E na #216).
- No servidor: `compileBundle`, `withWorktree`, `runCandidateCli` (filho que roda o CLI dentro da worktree, S6:`bundle/index.ts:489-496`), `checkProposal`, `skeletonFiles` (`:535-554`), `assemble` (`:626`); o comando `generate` como filho.
- Ajudantes de teste: `shopRepo` (`test/helpers/shop-repo.ts`), o padrão de projeto temporário de `src/compiler/compile.test.ts`, `startStdioMcp`.

### Desenho

```
.agentic (árvore)  ── checkLang ──► IR do texto ─┐
lock (IR antiga) ─────────────────────────────────┼─► semanticDiff, módulo, sem adapters ─► delta: added/modified/removed
IR do código (módulos sem text) ──────────────────┘                                        + acceptance (exemplos das regras)
                                                                                            ─► changes/NNNN-<slug>/proposal.md

propose_change { text } num módulo com text (servidor, worktree da base):
  parseProposal ─► escopo ─► checkProposal(text, lock da base)   (valida e dá o Delta da camada neutra)
                          ─► .agentic da base + trecho (sem a linha module) ─► checkLang(texto inteiro)
                          ─► grava o .agentic ─► filho: generate ─► filho: compile ─► bundle (código + .agentic + proposta)
propose_change { delta } num módulo com text ─► bundle.text-module
```

### Tipos novos

```ts
// src/compiler/changes/draft.ts (Task 4)
export interface TextVersion { readonly module: string; readonly ir: IR; readonly delta: Delta }
/** O que o rascunho declara: semanticDiff(lock, código) nos módulos sem texto; semanticDiff(lock, texto) nos com texto, sem adapters. */
export function draftItems(lock: IR, code: IR, texts: readonly TextVersion[]): DiffItem[];

// src/compiler/changes/draft.ts (Task 5)
/** Um critério por exemplo de cada regra em added ou modified que veio de um texto. */
export function criteriaFromExamples(items: readonly DiffItem[], texts: readonly TextVersion[]): AcceptanceCriterion[];
```

`renderDraft` ganha `acceptance?: readonly AcceptanceCriterion[]` (vazio dá `acceptance: []`, como hoje).

## Riscos

| Risco | Tratamento |
|---|---|
| O rascunho do texto não bate com o que o `reconcile` vê depois do `generate` (adapters, ordem, `docs`) | Mesmo filtro da trava; teste da Task 4 roda rascunho, `generate`, `compile` e exige sucesso; e rascunho antes e depois do `generate` dão o mesmo `delta:` |
| O `compile --draft-change` deixa o projeto num estado em que nada passa | Sai 0 com `next: bun run agentic generate`; o `compile` seguinte diz `lang.drift` e manda rodar `generate` (o que a etapa 4 já faz) |
| Critério vindo de exemplo com id inválido ou repetido | Regra de kebab-case e de duplicata do `parseProposal`; o teste faz o rascunho passar pelo parser |
| O merge junta mal `check.ts` (operators só com Delta válido × restrições) | Tabela de resolução na Task 1; `bun test src/compiler/lang` e a suíte; revisão só do commit de merge |
| Restrição perdida num trecho | G1 na fatia A |
| Servidor roda o `generate` sobre texto de fora | O texto só vira nomes e strings validados; o código sai do render com `literal`; `generate` roda num filho, na worktree temporária, como o `compile` já roda (ADR-0007 D9); revisão de segurança completa na fatia C |
| `generate` remoto apaga código | O trecho só acrescenta; a Task 7 recusa o bundle se o `generate` relatar arquivo removido |
| Os erros do texto inteiro apontam linhas que o cliente não mandou | Linha recalculada para o trecho (decisão minha 5); erro que cai na parte da base vira `bundle.compile-failed` (a base deveria passar) |
| Fatias F e G mudam depois deste plano | Seção "Suposições"; passo 2 da Execução |
| `evals` | Não conferidos; ficam para o CI de cada PR |
