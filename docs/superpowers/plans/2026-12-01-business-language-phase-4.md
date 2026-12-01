> Situação: plano proposto em 2026-12-01, revisado pela EGM (seção "Revisão do plano", no fim), à espera de o Fable fechar as decisões abertas. Nenhum código desta etapa foi escrito. A execução começa depois que a etapa 3 (#215) tiver as três PRs abertas.

# Plano: linguagem de negócio, etapa 4 (decorators e esqueletos gerados a partir do texto)

## Contexto

Até a etapa 3, o texto `.agentic` de um módulo é lido, validado e vira IR, grafo, ondas, pacotes e briefs, mas não escreve código. Os decorators continuam a fonte da verdade: [ADR-0007](../../adr/ADR-0007.md) D11, até o que [ADR-0009](../../adr/ADR-0009.md) D1 chama de "the delivery that generates the decorators".

A etapa 4 é essa entrega. A partir dela, num módulo que declara o seu texto, o texto é a fonte: os decorators e os esqueletos (corpos `notImplemented()`) saem dele, e o CI falha quando alguém edita um decorator à mão e ele deixa de dizer o que o texto diz.

Três coisas impedem isso hoje (detalhe em "Levantamento"):

1. **O gerador só cria.** `renderDelta` escreve arquivos novos e `splice` só insere. Nenhum dos dois troca um decorator que já existe, apaga uma declaração ou muda um nome. O Delta recusa nome que já existe ("removing or renaming existing items is not supported").
2. **O texto não diz tudo o que o código diz.** Faltam as restrições de entrada dos casos de uso (`min(1)`, inteiro positivo, valores fixos de `status`, descrição por campo), e a ordem dos campos difere entre a IR do texto e o código gerado.
3. **Nada compara o texto com o código no CI.** `compile --check` compara arquivos gerados (skills, bloco do `AGENTS.md`, lock), não o texto. A única guarda é o teste `test/lang-orders.test.ts`, que compara só nome, tipo e obrigatoriedade de cada campo.

**Como a etapa 3 entrega o terreno.** Esta pilha nasce da branch da fatia C da etapa 3 (sub-issue #234). Dela vêm `src/compiler/lang/work.ts` (`textStatus`, `textWaves`, `textPacket`, `textBrief`), as opções `spec --graph | --next | --packet <item> | --brief <item>`, a expansão dos objetos de valor no esquema dos campos (em `build-ir.ts`, com corte em ciclo, 5 objetos de valor abertos e 100 campos expandidos) e o [ADR-0011](../../adr/ADR-0011.md). Planos anteriores: [etapa 2](2026-11-30-business-language-phase-2.md); etapa 3 em `docs/superpowers/plans/2026-12-01-business-language-phase-3.md` (PR #235). O nome da branch da fatia C estará na PR aberta dela quando a execução começar (Execução, passo 2).

## Termos usados neste plano

- **Fable**: o agente que decide (o orquestrador que lançou o gestor). Fecha as decisões abertas antes da execução. **Gestor**: o agente que escreveu este plano e coordena a execução. **Operário**: o subagente que implementa uma tarefa. **Scout**: subagente de busca, só leitura.
- **IR**: a representação intermediária do domínio (`src/contracts/ir.ts`). Nasce dos decorators (`buildIR`) e do texto (`langIR`, `src/compiler/lang/build-ir.ts`). **`irHash`**: sha256 da IR inteira, `source` incluído.
- **Item de trabalho**: uma unidade que um executor implementa (entidade, método, objeto de valor, caso de uso, operator); sai de `workItems(ir)` (`src/compiler/graph.ts:31`). **Onda**: um grupo de itens que podem ser feitos juntos, na ordem das dependências.
- **Pacote** (`packet`): o texto que o executor recebe para um item, com o comando `verify` e o **`specHash`** (sha256 da especificação do item, sem `source`; `src/compiler/item-spec.ts`). **Brief**: o pacote embrulhado nas instruções do papel do executor (`renderBrief`, `src/compiler/briefs.ts`). **Núcleos de papel** (`ROLE_CORES`): essas instruções.
- **Delta**: o JSON de uma adição ao domínio (`src/compiler/delta/schema.ts`). É também o contrato da ferramenta `propose_change` do servidor MCP. O texto passa por ele para ser validado (`checkLang` devolve `{ ok: true, delta, ir }`; a Task 4 acrescenta `extras` a esse resultado, e esse resultado ok é o que "Tipos novos" chama de `CheckOk`). **`extras`**: o que o texto declara e o Delta não tem (operators e relações, `src/compiler/lang/parse.ts:16-18`, e, desde a Task 4, `fieldRules`); vai só para a IR e para o render do texto.
- **`Fragment`**: uma adição a um arquivo existente que o `splice` aplica (`src/compiler/delta/splice.ts:17`). **`RenderedFile`**: um arquivo novo do render (`render.ts:21`), com caminho relativo à pasta do módulo.
- **Proposta**: uma mudança de regra em `changes/NNNN-<slug>/proposal.md`; tem o próprio bloco `delta` (`added`, `modified`, `removed`), que não é o Delta acima. **Lock**: `.agentic/domain.lock.json`, a IR da última compilação aplicada. **`covers([...ids])`**: como um teste declara os itens que prova.
- **`semanticDiff(antes, depois)`** (`src/compiler/diff.ts:332`): a diferença entre duas IRs por elemento (entidade, regra, método, evento, porta, adapter, caso de uso, operator, objeto de valor), com `added`, `modified` ou `removed` e o módulo; ignora `source`. O `compile` já a usa (`reconcile.ts:205`).
- **Região gerada**: a parte de um arquivo `.ts` que o gerador escreve e reescreve (decisão D, tabela de regiões). **Corpo**: o que o operário escreve dentro de um método ou de `execute`. **Esqueleto**: a declaração exatamente como o gerador a escreve, com o corpo `return notImplemented();`.
- **Volta completa** (round trip): gerar o código a partir do texto numa pasta temporária, ler esse código com `analyzeProject` e conferir que `semanticDiff` entre a IR dos decorators gerados e a IR do texto é vazia. É a prova central desta etapa.
- **Módulo em texto**: um módulo do `agentic.config.ts` que declara o seu `.agentic` (decisão E). Os outros são **módulos em decorators**. **Spec repository** (ADR-0007 D11): um repositório só de declarações, com corpos implementados em outra linguagem.
- **Fatia**: uma PR pequena com a própria sub-issue, filha da #216. **ub-mode** (regra de trabalho do usuário): testes primeiro, depois `crapper` (risco por função abaixo de 10), `dryer` (duplicação de 0,8 ou mais sai) e `mutator`, com o resultado na seção "ub-mode" da PR. **Ponytail** (idem): a menor mudança que resolve tudo. **SDD**: `superpowers:subagent-driven-development`. **EGM**: os cinco revisores do plano.

## Requisitos (com a origem)

| # | Requisito | Origem (citação literal) |
|---|---|---|
| R1 | Decorators gerados a partir do texto | #216: "Decorators and skeletons generated from the text" |
| R2 | Esqueletos gerados a partir do texto | a mesma frase |
| R3 | Trava no CI que falha quando decorator editado à mão diverge do texto | #216: "with a CI gate that fails when hand-edited decorators drift from it" |
| R4 | O texto passa a ser a fonte da verdade; ADR-0007 D11 deixa de valer | #216: "From this phase on ADR-0007 D11 stops holding and the business language is the source of truth (ADR-0009 D1)." |
| R5 | Remover e renomear | #216: "Needs remove and rename, which the Delta does not support today." |
| R6 | Decidir as restrições de entrada | comentário 1 da #216: "Once the decorators and schemas are generated from the text, these validations would disappear from `orders` unless (a) the language gains a way to write them, or (b) the generator keeps hand-written schemas outside the generated part. This needs a decision in the plan of this phase." |
| R7 | Mesma ordem de campos e de `required` nas duas IRs | comentário 2 da #216: "Sort the fields (in `fieldsSchema` or in the generator) when this phase starts." |
| R8 | Pendências que a etapa 3 empurrou para cá | decisões E1 e H1 da etapa 3 (comentário na #215): "a etapa 4 pode acrescentar os campos dos dois lados"; "fica para a etapa 4, quando o brief do texto vira a entrada do executor"; plano da etapa 3, "Não objetivos": a skill "Volta a ser assunto na etapa 4"; Riscos: os núcleos de papel "falam de 'body' e de '`source` coordinates'", "Limite conhecido até a etapa 4" |
| R9 | Plano, ADR-0012, documentos na última fatia | goal desta etapa (Fable, 2026-12-01): ADR "`ADR-0012.md` (reservado)"; "A última fatia atualiza `docs/ROADMAP.md`, `README.md` e `CHANGELOG.md`." |

A #216 diz "Direction only" e não lista exclusões. As exclusões abaixo são minhas, cada uma com o motivo.

## Não objetivos

- Diferença entre duas versões do texto virar proposta de mudança: é a etapa 5 (#217). Aqui, depois de gerar, a proposta continua saindo de `compile --draft-change <slug>`, que já existe.
- Texto no servidor MCP e limites contra entrada de fora (etapa 6, #218). Suporte de editor. O Delta e o `propose_change` do MCP não mudam nesta etapa (decisões A e C). Num módulo em texto, um bundle (`apply`) ou um `propose_change` continuam escrevendo decorators pelo `renderDelta`; o `compile` seguinte falha com `lang.drift`, e o caminho é escrever a mudança no `.agentic` e rodar `generate` (que apaga o que o bundle escreveu se ainda for esqueleto). O encaixe entre proposta (MCP ou bundle) e módulo em texto fica para a etapa 5 (#217), por decisão do Fable em 2026-12-01 ([registro](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/217#issuecomment-7319569131)).
- Gerar corpos, testes, infraestrutura (repositório, `orders.module.ts`, `elysia.ts`) ou adapters: o texto não os descreve.
- Restrições além de descrição, mínimo, inteiro e valores fixos (máximo, expressão regular, formato, regra entre campos): ficam no corpo ou numa regra (`rule`), como a "ao menos um item" já fica.
- O que o texto não sabe dizer e o código sabe: regra de caso de uso (o Delta não tem, `schema.ts:147-160`), regra de objeto de valor (`langIR` as deixa vazias), `limits` e `model` do operator (o texto usa os padrões). Um módulo que usa algum deles não migra nesta etapa: `generate` recusa com `lang.not-expressible` (Task 9).
- Campos no item do objeto de valor (a "E2" da etapa 3): ver decisão F.
- Tornar o texto obrigatório para todo módulo: ver decisão E.

## Levantamento

Lido em `cc7fecd` (`origin/main` de 2026-12-01) por quatro scouts (sonnet) e conferido por mim e pelo revisor codebase-details; as medições foram feitas por mim, em memória, com um script fora do repositório (`renderDelta` e `analyzeProject` sobre `examples/orders`). A fatia C da etapa 3 reescreve partes de `build-ir.ts`: as citações desse arquivo serão conferidas de novo antes da Task 1 (Execução, passo 3).

### O que o gerador atual já gera

| Peça | Onde | O que faz |
|---|---|---|
| Entrada | `src/compiler/delta/render.ts:731` (`renderDelta`) | valida o Delta (`validateDelta`) e chama o `Renderer` |
| Entidade | `render.ts:492` | `@AgentEntity({ description, states })`, `@Invariant`, `extends AggregateRoot<string>`; métodos com `@AgentMethod({ description, transition, emits })` e corpo `return notImplemented();` (`:585`) |
| Objeto de valor | `render.ts:589` | interface `<Nome>Props` e classe `@AgentValueObject` que estende `ValueObject` com construtor público |
| Porta | `render.ts:607` | `@AgentPort({ description, root, methods })` em classe abstrata |
| Eventos | `render.ts:641` | um arquivo por entidade dona, `@AgentEvent` com `z.object(...)` |
| Caso de uso | `render.ts:677` | constantes `<nome>Input`/`<nome>Output` em zod, `@AgentUseCase({ name, description, whenToUse, whenNotToUse, input, output, uses, emits, ports })`, `execute` com `notImplemented()` |
| Adições a arquivo existente | `render.ts:521` (entidade), `:704` (caso de uso) | viram `Fragment` para o `splice` |
| Esquema dos campos | `render.ts:163-178` (`zodOf`, `zodObject`) | só primitivos, `z.array`, `.optional()`, `z.unknown()` para tipo nomeado, `z.iso.datetime()`; **ordena os campos pelo `name` cru, com o `?`** (`:176`) |
| Inserção | `src/compiler/delta/splice.ts:71` | AST do `typescript`, edições por posição; **só insere**: imports (`:316`), decorators (`:478`, recusa duplicado comparando o texto sem espaços, `:488`), membros (`:521`), elementos de `uses`/`emits` (`:539`), blocos no fim do arquivo (`:119`) |
| Caminho até o disco | `src/compiler/bundle/index.ts:337` (`renderOnBase`), `:380` (`writeRendered`), `:360` (`extendFile` chama `splice`), chamados por `compileBundle` (`:646`, `:672`) | `apply` (`bundle/apply.ts:628`) e o MCP (`src/mcp/index.ts:151`) chegam lá por `compileBundle`; `checkLang` só é chamado por `src/cli/commands/spec.ts:32` |

Medido: `renderDelta(checkLang(orders.agentic).delta)` sem base gera 8 arquivos (`application/{cancel,confirm,create}-order.ts`, `domain/{create-order-props,order-item-input,order-item,order.events,order}.ts`). Não gera o operator. O esquema de `items` sai `z.array(z.unknown())`.

### O que falta para gerar decorators e esqueletos a partir do texto

1. **Operator e relações.** O Delta não tem `@Operator` nem `contains`/`references`; o texto os guarda em `extras` (`parse.ts:16-18`), que só vão para a IR (`build-ir.ts:144`, `:239-254`). `@Operator` recebe classes (`useCases`, `requiresApproval`; `src/decorators/application.ts:41-49`); as relações são `contains: () => [X]` em `@AgentEntity` (`src/decorators/domain.ts:8-9`).
2. **Objeto de valor no esquema.** O render escreve `z.unknown()` (`render.ts:165`); a IR do texto, desde a etapa 3, expande o objeto de valor por extenso com tetos.
3. **Restrições e descrição por campo.** O Delta tem só `{ name, type }` por campo (`schema.ts:50`, o mesmo `field` usado por parâmetros de método, payloads e campos de objeto de valor); o render não escreve `min`, `int` nem `describe`.
4. **Ordem.** `fieldsSchema` (`build-ir.ts:67-82`) segue a ordem do texto; `zodObject` ordena. `stableStringify` ordena chaves, nunca listas (`src/contracts/canonical.ts:4`, `:8`), então `required` em ordem diferente muda o `irHash`. Medido em `orders`: hoje o `required` dos decorators escritos à mão segue a ordem do texto (`["order_id","customer_id","items"]` nos dois lados); o código gerado pelo render sairia `["customer_id","items","order_id"]`.
5. **Módulo que já tem código.** Medido: com a IR dos decorators como base, `renderDelta` recusa 7 nomes (`delta.name-collision` em `Order`, nos três eventos e nos três casos de uso); sem base, recusa 5 caminhos (`delta.path-collision`).
6. **Configuração.** `ModuleConfig` é `{ name, path }` (`src/compiler/config.ts:27-30`) e `resolveConfig` remonta os módulos só com esses dois campos (`config.ts:410-413`); a recusa de pasta fora da raiz é `config.module-outside` (`:365`). Os comandos são registrados em `src/cli/main.ts:21-23`.

### O que impede remover e renomear

| Camada | Onde |
|---|---|
| Esquema do Delta | `schema.ts:85`: "Removing or renaming is not supported."; nenhuma operação para isso em `deltaSchema` (`:83-161`) |
| Validação | `claimClass` (`schema.ts:493-505`), `claim` (`:476-489`), `additionTarget` (`:924`), `alreadyListed` (`:938`) |
| Inserção | `splice.ts` só insere e recusa duplicado (`:137`, `:278`, `:488`, `:502`) |

Onde os ids moram (o alcance de remover ou renomear): o lock guarda a IR inteira e `changes[].items`; `additions` do lock (`src/compiler/lock.ts:16`) guarda ids de método e evento; `uses: ['method:…']` é texto (`examples/orders/application/cancel-order.ts:30`); `useCases`/`requiresApproval` do operator são classes; `covers([...])` nos testes; propostas arquivadas (`changes/archive/0001-estado-inicial`, `0002-cancelamento-exige-motivo`), imutáveis pelo hash (`src/compiler/changes/reconcile.ts:129`); imports e chamadas nos corpos (`order.ts:3`, `create-order.ts:8-9`).

O que já falha alto quando um id some: teste que cobre id inexistente (`verify.covers-unknown`, `src/compiler/verify/gates.ts:225-231`); proposta aberta que cita id inexistente (`proposal.covers-unknown`, `reconcile.ts:184`); mudança no código sem proposta (`compile.change-without-proposal`, `reconcile.ts:250`) ou proposta que não casa (`proposal.delta-mismatch`, `:258`); import ou chamada de nome que sumiu (`typecheck`). O que ignora em silêncio: `additions` do lock (`stillInIr`, `item-spec.ts:89`) e propostas arquivadas.

`implementation(ir, registry)` (`src/compiler/implementation.ts:9`) não serve para decidir se dá para apagar: junta os métodos estáticos na chave da entidade, não tem chave para evento nem porta, marca todo operator como implementado e não olha construtor, getters nem membros `#privados`. Por isso a decisão C usa a comparação com o esqueleto.

Consequência: **todo uso do gerador que muda a IR do código pede uma proposta**, como qualquer mudança à mão hoje. O fluxo continua o mesmo: gerar, `compile --draft-change <slug>`, preencher o motivo, implementar, `verify`.

### Onde `compile --check` e o CI travam divergência hoje

- `compile --check` (`src/cli/commands/compile.ts:18-24`, `src/compiler/compile.ts:214-244`) compara cada arquivo gerado com o disco (`checkOutputs`, `src/compiler/write.ts:364`), o texto do lock, o lint e as propostas pendentes. Saída 1 com `formatCoded(driftProblem(item))` e "run `bun run agentic compile` and commit the generated files" (`commands/compile.ts:41-52`). **O `.agentic` não é entrada do `compile`.**
- `.github/workflows/ci.yml`: o job `ci` (Ubuntu e `ci-windows`) roda `typecheck`, `lint`, `bun test --path-ignore-patterns='test/evals-*'` (`:43`), `verify 0001` (`:46-51`), `build`, `test:package`, `compile --check` (`:55`), `skills:install --check` (`:56`); o job `evals` (`:58-76`) roda `bun test test/evals-`.
- `test/lang-orders.test.ts:42-59` compara a IR do texto com a dos decorators depois de `normalize` (`:27`): tira `source` e `valueObjects` e reduz cada esquema a `[nome, tipo]` ordenado (`schemaShape`, `:16`). Restrição nenhuma é comparada.

### O que em `examples/orders` é escrito à mão

| Parte | Onde | Com o texto como fonte |
|---|---|---|
| Decorators de entidade, método, regra, evento, caso de uso, operator | `domain/order.ts:19-108`, `domain/order.events.ts:11-27`, `application/*-order.ts`, `operators/order.operator.ts:6` | gerados |
| Esquemas zod dos casos de uso, com restrições | `create-order.ts:13-31` (`min(1)` em `order_id`, `customer_id`, `sku`, `items`; `int().positive()` em `quantity`; `nonnegative()` em `unit_price`; `z.literal('pending')`; `describe` em cada campo), `cancel-order.ts:9-17`, `confirm-order.ts:9-13` | gerados; **somem** sem a decisão A |
| Interfaces `OrderItem`, `CreateOrderProps` | `domain/order.ts:7-17` | viram objetos de valor gerados (decisão H) |
| `OrderItemInput` | não existe como tipo; é o `z.object` dentro de `items` (`create-order.ts:17`) | vira objeto de valor gerado |
| Interfaces de payload dos eventos | `order.events.ts:5` (`OrderCreatedPayload`) | geradas |
| Corpos, getters, `#ensureStatus`, construtor privado | `order.ts:33-127` | à mão, preservados |
| `execute` e construtor com o repositório | `application/*-order.ts` | à mão, preservados |
| `load-order.ts`, `domain/order.repository.ts` (só `type`, sem `@AgentPort`), `infrastructure/`, `orders.module.ts`, `elysia.ts`, testes | — | à mão, fora do gerador |
| Exemplos das regras (`given`/`when`/`then`) | só no texto (`orders.agentic:19`, `:22`, `:37`) | sem decorator; vão ao brief (decisão F) |

Quem mais lê o código do `orders`: `test/helpers/order-skeleton.ts` (usado por `src/cli/declaration-first.test.ts`) troca corpos de `domain/order.ts` e dos três casos de uso; os testes de `evals` usam `evals/skills/orders.yaml`.

Textos que dizem que os decorators são a fonte e precisam mudar: `skills/agentic-ddd/SKILL.md:6`, `:19`, `:21`; `references/executor.md:7-10`; `references/executor-domain.md:7-8`; `references/authoring.md:5`, `:11-16`, `:41`; `references/manager.md:9`, `:14`; `references/reviewer.md:10`; o núcleo `generated` do bloco do `AGENTS.md` em `src/compiler/rules.ts:71-74` ("Change the decorated code and run …", preenchido por `fillMarkers`, `rules.ts:77`, chamado em `compile.ts:277` e `src/compiler/render/agents-md.ts:54`); `ROLE_CORES` em `src/compiler/briefs.ts:58` (o núcleo `domain` lê `executor-domain.md`, `:42`; `reviewer.md`, `:50`; o `application` é texto no próprio arquivo, `:62`).

Snapshots: **mudam** na fatia F o de `test/agent-briefs.test.ts:78` (núcleos de papel) e os que copiam o texto das referências da skill; **não mudam** os que têm o bloco do `AGENTS.md` de um projeto sem módulo em texto (`src/compiler/rules.test.ts:65`, `src/compiler/__snapshots__/render-all.test.ts.snap:28`, `:56`, `output-unchanged.test.ts.snap:30`, `:1131`), porque a frase nova só sai com módulo em texto (Task 12). O bloco do `AGENTS.md` deste repositório muda na fatia G, quando o `orders` declara `text`.

## Decisões abertas (o Fable fecha antes da execução)

Resposta esperada, por extenso: **"A1-extras B1 C1 C-a D1 E1 F-campos-1 F-exemplos-1 F-skill-1 G1 H1"** (as recomendações), ou essa linha com as trocas. Para cada uma: as opções, o que muda para (a) quem escreve o domínio em texto e (b) um modelo menor que implementa a partir do pacote, o custo de desfazer e a minha recomendação. As tarefas seguem as recomendações; cada decisão diz o que muda se a escolha for outra. O texto do ADR está no Apêndice A; a correspondência entre as letras daqui e as linhas do ADR é: E→D1, A→D2, B→D3, D→D4, C→D5, G→D6, H→D7, F→D8.

### A. Restrições de entrada (R6)

| Opção | (a) Quem escreve o texto | (b) Modelo menor | Trava do CI | Desfazer |
|---|---|---|---|---|
| **A1. A linguagem ganha um conjunto pequeno**: descrição do campo, `min`, `integer`, `values` (valores fixos) | escreve `quantity: number integer min 1 "Quantidade"` | vê as restrições no pacote do texto; o `specHash` do texto pode igualar o do código também nos casos de uso e no operator (a promessa da etapa 3, decisão G1 de lá) | compara a IR inteira: restrição editada à mão é pega | médio: as palavras novas viram parte da linguagem; tirar depois quebra textos escritos |
| A2. O gerador escreve só nome, tipo e opcional; restrições ficam à mão, fora da região gerada | não escreve restrição | o pacote do texto nunca tem as restrições; o `specHash` dos casos de uso nunca coincide; o `verify` impresso no pacote do texto recusa esses itens | precisa comparar só a forma (como `schemaShape`), então restrição mudada à mão passa sem aviso; e a região gerada precisa saber onde termina a parte "à mão" dentro de uma cadeia zod | baixo agora, alto depois: cada esquema ganha duas partes |
| A3. Só a descrição do campo entra na linguagem | escreve a descrição | vê a descrição, não as restrições | como A2 para as restrições | como A1, menor |

Onde as restrições moram, se A1:

| Sub-opção | O que muda |
|---|---|
| **A1-extras.** Em `extras.fieldRules` (como operators e relações), validadas em `checkExtras` | o Delta e o MCP não mudam (coerente com ADR-0010 D1 e com a recusa de C-b); `renderDelta` (MCP, bundle) não escreve restrições; o render do texto (`renderText`, Task 5) escreve |
| A1-delta. Chaves opcionais do campo do Delta, num `schemaField` só de entrada, saída e payload (o `field` dos parâmetros não muda) | agentes do MCP passam a poder propor restrições e o bundle as escreve; é uma exceção declarada ao ADR-0010 D1 |

Forma de A1 (o operário não inventa nada além disto):

```
order_id: string min 1 "Id do novo pedido"
quantity: number integer min 1 "Quantidade"
unit_price: number min 0 "Preço unitário em reais"
items: OrderItemInput[] min 1 "Itens do pedido"
status: string values "pending" "Situação"
status: string values "pending" | "confirmed"
```

- Ordem fixa depois do tipo: `integer`, `min N`, `values "a" | "b"`, descrição entre aspas; cada um opcional. Palavras em português: `inteiro`, `mín`/`min`, `valores`. `N` é inteiro não negativo.
- Combinações aceitas (o resto é recusado com `lang.constraint-invalid`):

| Tipo do campo | descrição | `integer` | `min N` | `values` |
|---|---|---|---|---|
| `string` | sim | não | tamanho mínimo, `.min(N)` | sim, `z.enum([...])` (um valor também) |
| `number` | sim | sim, `.int()` | valor mínimo, `.min(N)` | não |
| `boolean`, `timestamp` | sim | não | não | não |
| lista (`T[]`, qualquer `T`, inclusive tipo nomeado) | sim | não | número de itens, `z.array(…).min(N)` | não |
| tipo nomeado sem lista (`OrderItem`) | não | não | não | não |

- Ordem da cadeia zod: tipo, `.int()`, `.min(N)`, `z.enum` no lugar de `z.string()`, `.describe("…")`, `.optional()`. Valores repetidos em `values` são recusados.
- Valem para campos de entrada e saída de caso de uso, payload de evento e campos de objeto de valor; não para parâmetros de método (o texto não os põe em esquema).
- O `orders` muda de `int().positive()` para `integer min 1` e de `z.literal('pending')` para `values "pending"`: o significado é o mesmo, o JSON Schema muda (`minimum: 1` mais os limites de inteiro seguro ±9007199254740991 em vez de `exclusiveMinimum: 0`; `enum` em vez de `const`). Como o código passa a ser gerado, os dois lados saem iguais.

**Recomendo A1 com A1-extras.** A1 é a única opção em que a trava pega restrição editada à mão e em que o pacote do texto leva ao modelo menor tudo o que o código valida; A1-extras não mexe no contrato do MCP, como a etapa 2 decidiu. A1-delta: a Task 3 e a Task 4 mudam `schema.ts` (com `schemaField`) e o `renderDelta`. A2: somem as Tasks 3 e 4 e a trava compara só a forma. A3: a Task 4 só aceita a descrição.

### B. Ordem dos campos e do `required` (R7)

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **B1. A IR do texto ordena os campos pelo `name` cru (com o `?`, a mesma chave de `render.ts:176`)**, em todo nível (antes de montar cada `z.object`) | nada muda no texto; o código gerado lista os campos em ordem alfabética, como o render já faz | o pacote mostra os campos em ordem alfabética | baixo antes da fatia G (muda só a IR do texto); depois dela, médio: o código gerado do `orders` e o lock ficam na ordem alfabética, e voltar pede outra proposta |
| B2. O render deixa de ordenar e segue a ordem do texto | o código gerado segue a ordem em que ele escreveu | o pacote segue a ordem do texto | médio: muda a saída do render para todo Delta do MCP e dos bundles e os snapshots de `render.test.ts` |
| B3. Ordenar só na comparação da trava | — | o `specHash` do texto e o do código diferem sempre que a ordem difere | baixo, mas a promessa da etapa 3 de `specHash` igual quebra |

**Recomendo B1**, como o comentário 2 sugere ("Sort the fields (in `fieldsSchema` …)"). B2: a Task 2 passa para `render.ts` e atualiza os snapshots do render.

### C. Remover e renomear (R5)

Como o texto expressa:

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **C1. Remover é inferido**: item que está no código e não está no texto sai. **Renomear é uma opção de um uso só** do comando: `generate --rename method:Order.cancel=method:Order.void` | apaga do texto o que não quer mais; para renomear, troca o nome no texto e passa a opção uma vez | recebe código já renomeado, com o corpo guardado | baixo: opção de CLI |
| C2. Renomear marcado no texto (`entity Pedido was Order`, `era`) | escreve e depois apaga a marca (ou ela fica sem efeito) | igual | médio: palavra nova da linguagem, que fica velha depois de usada |
| C3. Inferir renomear pela forma (um item sumiu e outro igual apareceu) | nada a fazer | pode receber um corpo no item errado | — (descartada: adivinha) |

Rede de segurança de C1: quando um `generate` sem `--rename` remove um item e cria outro do mesmo tipo, a saída termina com `hint: to keep the body, run generate --rename <velho>=<novo>` (só um aviso; o que já foi feito segue as regras abaixo).

Onde mora:

| Opção | O que muda |
|---|---|
| **C-a. No gerador do texto**, fora do Delta | o Delta e o MCP não mudam; o `splice` ganha trocar e apagar; a etapa 5 decide se propostas vindas do texto precisam disso no Delta |
| C-b. No Delta (`removals`, `renames`) | o MCP passa a aceitar remover e renomear em `propose_change`, e o bundle passa a apagar código de quem o aplica; ADR-0010 D1 recusou ampliar esse contrato sem pedido |

Corpos e testes:

- **Pode apagar sem pergunta** só a declaração que ainda é **esqueleto**, decidido pela forma da AST, ignorando decorators, assinaturas e regiões geradas (a IR do código não guarda parâmetros nem campos de `<Nome>Props`, então não dá para reconstruir o texto exato):

| Item | É esqueleto quando |
|---|---|
| Método | o corpo é exatamente uma instrução, `return notImplemented();` |
| Entidade | a classe só tem métodos com `@AgentMethod` (os que a IR do código lista para ela), e todos são esqueleto; nenhum construtor, getter, setter, propriedade ou membro `#privado` |
| Caso de uso | a classe só tem `execute`, esqueleto, e no máximo o construtor que o render escreve quando o caso de uso tem portas (corpo vazio, um parâmetro `private readonly` por porta, `render.ts:693-698`); nenhum outro membro |
| Objeto de valor | a classe só tem o construtor `constructor(props) { super(props); }` que o render escreve |
| Evento, porta, operator | a classe não tem membro além do que o render escreve (evento e operator: corpo vazio; porta: só as assinaturas abstratas) |

- Declaração que não é esqueleto (corpo escrito, membro a mais, getter): o gerador **recusa** (código novo `lang.remove-implemented`, saída 1, com os ids) e não escreve nada, a menos que o comando receba `--allow-remove`. Com a opção, a declaração sai inteira.
- Regra (`@Invariant`) removida do texto não é "remover item": é uma mudança da entidade ou do método, e o bloco de decorators é regenerado inteiro (decisão D).
- Arquivo que ficou só com imports depois de remover é apagado.
- Renomear usa o serviço de renomeação do TypeScript (`ts.LanguageService.findRenameLocations`) sobre os `.ts` da pasta do módulo: troca a declaração, os imports e as referências nos corpos e nos testes dentro da pasta. Depois, os decorators são regenerados (o `uses` e o operator saem do texto). O nome do arquivo não muda. Textos com o id (`covers`, propostas) não mudam: falham alto em `verify.covers-unknown` e `proposal.covers-unknown`.
- Em toda mudança da IR do código, o comando termina com `next: bun run agentic compile --draft-change <slug>`, e, se removeu ou renomeou, `then: bun run typecheck and bun run agentic verify <NNNN>; old ids fail there`.

**Recomendo C1 + C-a**, com a recusa por esqueleto e `--allow-remove`. C2: a Task 4 ganha a palavra e a Task 11 lê a marca do texto em vez da opção. C-b: as Tasks 10 e 11 passam pelo `schema.ts`, e entra uma tarefa de segurança para o MCP e o `apply`.

### D. Fronteira entre gerado e escrito à mão num `.ts`, e como a trava detecta divergência

| Opção | (a) | (b) | Falso alarme | Desfazer |
|---|---|---|---|---|
| **D1. Regiões por estrutura, trava pela IR.** O gerador é dono das regiões da tabela abaixo; o resto é à mão. A trava é `semanticDiff` entre a IR do código do módulo e a IR do texto | nada a marcar | o brief diz o que pode mudar (Task 12) | nenhum por formatação, corpo ou import: a comparação é semântica | baixo: o código continua TypeScript comum |
| D2. Marcas de comentário (`// agentic:generated begin/end`) e comparação byte a byte | vê as marcas | idem | formatador mexendo dentro da marca dispara; decorator e corpo se misturam na mesma classe, então as marcas ficam dentro da classe | médio |
| D3. Arquivo separado: `*.generated.ts` com classes base decoradas que o código à mão estende | abre dois arquivos por item | idem | nenhum | alto: registro dos decorators, runtime e `implementation()` leem a classe decorada; muda o framework |
| D4. D1 mais a comparação das regiões geradas (as da tabela, normalizadas pelo impressor do TypeScript) com o que o render escreveria | nada a marcar | idem | baixo, mas existe: o impressor guarda o tipo de aspas e a forma das expressões, então `z.string()` escrito de outro jeito com o mesmo efeito dispara | médio: a trava passa a renderizar o módulo inteiro a cada `compile` |

Tabela de regiões (D1). Âncora é como o gerador acha a região no arquivo; o texto novo sai do arquivo que `renderText` escreveria para o mesmo item, pela mesma função de busca (`regionsOf`, Task 8) aplicada aos dois arquivos:

| Região | Âncora |
|---|---|
| Bloco de decorators do framework de uma classe (`@AgentEntity`, `@Invariant`, `@AgentValueObject`, `@AgentEvent`, `@AgentPort`, `@AgentUseCase`, `@Operator`), do primeiro ao último, regenerado inteiro; decorators que não são do framework antes ou depois do bloco ficam; um que esteja entre dois do framework faz o `splice` recusar (`delta.splice-unexpected-shape`) | a classe pelo nome |
| Bloco de decorators do framework de um método (`@AgentMethod`, `@Invariant`) | a classe e o método pelo nome |
| Assinatura de um método declarado no texto (`static`, nome, parâmetros, tipo de retorno), sem o corpo | a classe e o método pelo nome |
| Constantes de esquema `export const <nome>Input` e `<nome>Output` do caso de uso, e a constante do payload do evento (`const <evento em lcFirst>Payload`, sem `export`, `render.ts:649-650`), criada se faltar, como instrução de topo logo antes da classe do evento (e dos comentários dela), porque o `@AgentEvent` a lê na definição da classe | o nome da constante, só em `VariableStatement` de topo com um declarador; a região é a instrução inteira, `export` incluído (um `export` acrescentado à mão sai no próximo `generate`) |
| `export interface <Nome>Props` de objeto de valor | o nome da interface |
| Cláusula `extends` da classe gerada (`AggregateRoot<string>`, `ValueObject<…>`, `DomainEvent<…>`) | a classe pelo nome |
| Imports de nomes citados por regiões geradas | o `splice` acrescenta os que faltam (`:316`); nunca apaga import |
| Classe do operator: além do bloco `@Operator`, a classe é vazia; um membro escrito à mão nela é mantido, mas o arquivo não tem corpo a preservar | a classe pelo nome |

Na D1, a trava (`compile` e `compile --check`) roda só em módulo em texto (decisão E): monta a IR do texto com `checkLang(texto, { file: '<module.path>/<text>' })`; confere que o `module X` do texto é o `name` do config (senão `lang.module-mismatch`); faz `semanticDiff(IR do código, IR do texto)`, filtra os itens com `module === name` e tira os de `kind` `adapter` (o texto não declara adapters). Resultado não vazio: código novo `lang.drift`, saída 1, com os ids e o tipo de diferença (`added`, `modified`, `removed`) e a frase "run `bun run agentic generate`". O `compile` normal também falha (não escreve skills de um domínio divergente). `semanticDiff` cobre todo campo da IR de cada elemento (entidade com estados e relações, regra, método com transição e eventos, evento com payload, porta, caso de uso com esquemas, `uses`, `emits` e portas, operator com instruções, casos de uso, aprovação, `limits` e `model`, objeto de valor); a Task 7 prova isso com um teste por campo.

Limite da D1 (dito no ADR e no brief): o que a IR não guarda não é travado. A IR não guarda os parâmetros dos métodos nem os campos de `<Nome>Props` (o payload do evento é uma constante zod, e o esquema dele é travado). Uma edição à mão nessas regiões passa pela trava e é desfeita no próximo `generate`. O `typecheck` pega o uso errado de uma assinatura.

**Recomendo D1.** D4 fecha o limite acima ao custo de falso alarme por estilo e de renderizar a cada `compile`; vale considerar se a regra "não edite região gerada" se mostrar fraca. D2: a Task 8 troca a busca por estrutura por marcas e a Task 7 compara bytes. D3: replanejar.

### E. Migração de `examples/orders` e ADR-0007 D11 (R4)

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **E1. Por módulo.** O módulo declara o texto no `agentic.config.ts` (`modules: [{ name, path, text: 'orders.agentic' }]`, caminho relativo à pasta do módulo e preso a ela). Módulo com `text`: o texto é a fonte, a trava vale. Módulo sem `text`: os decorators continuam a fonte. `orders` migra nesta etapa | escolhe, por módulo, quando migrar | nada muda entre os dois tipos de módulo | baixo: tirar `text` volta o módulo aos decorators (e desliga a trava; o revisor aponta, Apêndice D) |
| E2. Todo módulo precisa de texto | todo projeto escreve `.agentic` antes de atualizar | — | alto: quebra todo projeto em decorators, inclusive os spec repositories de D11 |
| E3. Achar o texto por convenção (o `.agentic` na pasta do módulo), sem chave no config | não declara nada | — | médio: um rascunho de texto na pasta liga a trava sem querer |

A frase da #216, "ADR-0007 D11 stops holding", se cumpre nas três: D11 diz "Decorated TypeScript stays the **only** source of truth"; em E1 isso deixa de ser verdade para todo projeto, porque um módulo pode ter o texto como fonte. A parte "módulo sem texto continua em decorators" é escolha minha, para não quebrar quem não migrou. Custo a mais de E1: um módulo que usa o que o texto não sabe dizer (Não objetivos) não pode migrar; `generate` recusa com `lang.not-expressible`.

**Recomendo E1.** E2: a Task 7 recusa módulo sem `text`, e o ADR muda. E3: a Task 6 troca a chave pela busca.

### F. Pendências da etapa 3 (R8)

| Pendência | Opções | Recomendação |
|---|---|---|
| F-campos. Campos no item do objeto de valor (E2 da etapa 3) | **F-campos-1. Fora.** O objeto de valor da IR continua sem campos; os campos aparecem por extenso em quem o usa. F-campos-2. `IRValueObject` ganha `schema` dos dois lados | **F-campos-1.** F-campos-2 muda a IR dos decorators, o lock de todo projeto e o `specHash` de todo item que cita um objeto de valor (`item-spec.ts:146-153`); o modelo menor já vê os campos onde são usados. Custo: os campos de `<Nome>Props` ficam fora da trava (Limite da D1) |
| F-exemplos. Exemplos das regras no brief (H2 da etapa 3) | **F-exemplos-1. Sim**, no brief do texto, fora do `specHash` (`BriefInput.extras`, que já existe). F-exemplos-2. Não (fica para a etapa 5) | **F-exemplos-1**: agora o brief do texto é a entrada do executor; o custo é uma seção de texto |
| F-skill. Skill `skills/agentic-ddd`, bloco do `AGENTS.md` e núcleos de papel | **F-skill-1. Atualizar** para dizer: num módulo em texto, a regra muda no `.agentic` e no `generate`; o executor muda só corpos e testes. F-skill-2. Deixar | **F-skill-1** (fatia F): sem isso, as instruções mandam o executor editar decorators que agora são gerados. Texto no Apêndice D |

### G. O comando que gera

| Opção | (a) | (b) |
|---|---|---|
| **G1. Comando novo `agentic-ddd generate [--module <nome>] [--rename <id>=<id>]… [--allow-remove] [--config <arquivo>]`**: lê o config e, para cada módulo em texto, escreve o código | um comando para lembrar | — |
| G2. O `compile` gera o código antes de compilar | nada novo para lembrar | o `compile` passa a reescrever código do domínio; uma edição à mão some sem aviso em vez de falhar na trava |
| G3. `spec <arquivo> --write` | segue a etapa 3 | o `spec` passa a carregar o config e o código, o oposto da decisão D1 da etapa 3 |

**Recomendo G1.** O `generate` precisa do config (convenções de pasta, caminho do módulo) e da IR do código. G2 ou G3: muda o comando nas Tasks 6, 9, 10 e 11; as funções não mudam.

### H. Objeto de valor no código gerado (revelada pelo levantamento)

| Opção | (a) | (b) | Trava | Desfazer |
|---|---|---|---|---|
| **H1. Como o render já faz**: classe `@AgentValueObject` que estende `ValueObject<<Nome>Props>`, com a interface `<Nome>Props` e construtor público. No esquema zod de quem usa o objeto de valor, os campos por extenso, pela mesma árvore de campos da IR do texto (Task 3) | — | corpos e testes que montam o tipo passam a criar a classe (`new OrderItem({…})`) e a ler `.props` | completa: o objeto de valor está na IR dos dois lados | baixo |
| H2. Objeto de valor gerado como `interface` simples, sem decorator | — | corpos e testes não mudam | a IR do código não tem o objeto de valor: a trava ignora `valueobject`, e a mudança de campos de um objeto de valor usado só como parâmetro de método (`CreateOrderProps`, `OrderItem` no `orders`) não é pega | alto depois: textos e código gerado sem a classe |
| H3. Classe decorada vazia com uma interface de mesmo nome (fusão de declarações do TypeScript), para que um objeto literal sirva | — | corpos e testes não mudam | completa | médio: a regra `no-unsafe-declaration-merging` do typescript-eslint provavelmente recusa (não conferido no lint do projeto) |

**Recomendo H1**: é o que o gerador já escreve, e a trava fica completa. O custo cai na migração (Task 14 lista as edições) e em todo projeto que migrar. H2: a Task 7 tira `valueobject` da comparação e a Task 5 escreve interfaces. H3: a Task 5 escreve a classe vazia e a interface, e a Task 14 confere o lint primeiro.

## Decisões que tomei sem pedido por trás (para vetar)

1. Códigos de erro novos: `lang.generate-unsupported` (temporário, só entre as fatias B e E), `lang.drift`, `lang.remove-implemented`, `lang.rename-invalid` (id velho fora do código, novo fora do texto, ou tipos diferentes), `lang.text-outside-module` (o `text` do config sai da pasta do módulo), `lang.module-mismatch` (o `module` do texto não é o `name` do config), `lang.not-expressible` (Não objetivos), `lang.constraint-invalid` (recusas da decisão A). Mensagens de comando em inglês; as da linguagem pela tabela de mensagens da etapa 2 (`wording.ts`).
2. `generate` escreve só dentro da pasta do módulo, nunca em `test/` nem em `changes/`.
3. O nome do arquivo não muda ao renomear; arquivo que ficou só com imports é apagado.
4. Palavras novas: `integer`/`inteiro`, `min`/`mín`, `values`/`valores`.
5. `generate` sem módulo em texto no config: sai 2 com "no module declares `text`".
6. As restrições de A1 são as que o `orders` usa (descrição, mínimo, inteiro, valor fixo) e nada mais; `values` aceita mais de um valor porque o `z.enum` é o mesmo para um ou vários.
7. A trava roda também no `compile` normal (decisão D), não só no `--check`.
8. O `text` do config é relativo à pasta do módulo; o arquivo passado a `checkLang` é `<module.path>/<text>`, então o `modules[].path` da IR do texto é o do config.

## Fatias (uma PR e uma sub-issue cada)

| Fatia | Entrega | Requisitos | Tarefas | Depende de | Sub-issue |
|---|---|---|---|---|---|
| A | Ordem dos campos e restrições de entrada no texto; ADR-0012 | R6, R7, R9 | 1, 2, 3, 4 | a última fatia da etapa 3 (#234) | #237 |
| B | Esqueleto de um módulo novo gerado do texto (`generate`, `text` no config, operator e relações) | R1, R2 | 5, 6 | A | #238 |
| C | Trava de divergência no `compile` | R3, R4 | 7 | B | #239 |
| D | Gerar sobre módulo que já tem código: trocar regiões no lugar e acrescentar, guardando corpos | R1, R2 | 8, 9 | C | #240 |
| E | Remover e renomear | R5 | 10, 11 | D | #241 |
| F | Instruções dos agentes para módulo em texto: skill, bloco do `AGENTS.md`, núcleos de papel, exemplos no brief | R8 | 12, 13 | E | #242 |
| G | `orders` com o texto como fonte; documentos da etapa | R4, R6, R9 | 14, 15 | F | #243 |

Motivo dos cortes: regra de PR pequena com um assunto e uma sub-issue (CLAUDE.md global, "Trabalho em stack"). A ordem segue a dependência: gerar um módulo novo (B) precisa das restrições e da ordem (A) para a volta completa fechar; a trava (C) usa a volta completa de B como prova de que não dá falso alarme; gerar sobre código existente (D) é o que a trava manda rodar; remover e renomear (E) são casos de D; as instruções (F) descrevem o fluxo pronto e vêm antes da G para não mandar o executor editar decorators gerados; a migração do `orders` (G) liga a trava no próprio repositório e só pode vir quando tudo o que o `orders` precisa existe. Os documentos (`docs/ROADMAP.md`, `README.md`, `CHANGELOG.md`) só mudam na G (regra do gestor). A pilha é linear porque cada fatia muda os mesmos arquivos da anterior (`generate`, `splice`); o CI roda em toda PR.

Cada fatia passa o CI sozinha: até a G, nenhum módulo do repositório declara `text`, então a trava não roda no `orders`; as fatias B a E provam tudo em projetos temporários.

## Plano técnico

### O que já existe e é reaproveitado

- `checkLang` (`src/compiler/lang/check.ts:92`) e `checkExtras`, `langIR` e a expansão da etapa 3 (`build-ir.ts`), `textPacket`/`textBrief` (`src/compiler/lang/work.ts`, etapa 3).
- `renderDelta` e o `Renderer` (`render.ts`), `literal` (`:63`, a única porta de texto do cliente para o código), `splice` e as funções de escrita do bundle (`renderOnBase`, `extendFile`, `writeRendered`, `bundle/index.ts:337-386`), que o `generate` usa em vez de um caminho de escrita paralelo.
- `semanticDiff` (`src/compiler/diff.ts:332`) para a trava e para o plano de edições do `generate`.
- `analyzeProject` (`src/compiler/compile.ts:67`), `loadConfig`/`resolveConfig` (`src/compiler/config.ts`), `compile` e `driftProblem`/`formatCoded`, `AgenticError` e `ERROR_CODES` (`src/contracts/codes.ts`).
- `compile --draft-change` para a proposta depois de gerar.
- A biblioteca `typescript` (já dependência): AST, impressor (`createPrinter`) e serviço de renomeação.

### Desenho

```
agentic.config.ts  modules[i] = { name, path, text: 'orders.agentic' }
        │
        ▼
 checkLang(texto, file: '<path>/<text>') ──► { delta, ir: IR do texto, extras }     analyzeProject ──► IR do código
        │                                                                                │
        ├── generate (Tasks 6, 9, 10, 11):                                              │
        │     --rename: renomeia pelo serviço do TypeScript antes de tudo               │
        │     semanticDiff(IR do código, IR do texto), só o módulo:                     │
        │       added    → arquivo novo (renderText) ou Fragment de adição              │
        │       modified → regiões trocadas (regionsOf + replace)                       │
        │       removed  → remove se esqueleto, senão lang.remove-implemented           │
        │                                                                                │
        └── compile / compile --check ── trava (Task 7) ◄──────────────────────────────┘
              semanticDiff(IR do código, IR do texto), módulo, sem adapters, vazio?
```

### Tipos novos

```ts
// src/compiler/lang/fields.ts (Task 3)
export interface FieldRules {
  readonly description?: string;
  readonly min?: number;
  readonly integer?: true;
  readonly values?: readonly string[];
}
/** Chave: `<id do dono>/<input|output|payload|fields>/<nome do campo sem ?>`, por exemplo `usecase:create_order/input/order_id`. */
export type FieldRulesMap = ReadonlyMap<string, FieldRules>;
/** Um passo da cadeia zod, na ordem de aplicação. */
export type Step =
  | { readonly kind: 'base'; readonly name: 'string' | 'number' | 'boolean' | 'datetime' | 'unknown' }
  | { readonly kind: 'array'; readonly of: readonly Step[] }
  | { readonly kind: 'object'; readonly fields: readonly { readonly name: string; readonly steps: readonly Step[] }[] }
  | { readonly kind: 'int' }
  | { readonly kind: 'min'; readonly n: number }
  | { readonly kind: 'enum'; readonly values: readonly string[] }
  | { readonly kind: 'describe'; readonly text: string }
  | { readonly kind: 'optional' };
export function fieldSteps(fields: readonly Field[], owner: string, rules: FieldRulesMap, valueObjects?: ReadonlyMap<string, readonly Field[]>): { readonly name: string; readonly steps: readonly Step[] }[];
// já em ordem de name cru; com valueObjects, expande o objeto de valor com os tetos da etapa 3 (ciclo, 5 abertos, 100 campos); sem, o tipo nomeado vira `unknown`.
// build-ir.ts e renderText passam valueObjects; renderDelta não passa e continua escrevendo z.unknown().
export function toZod(steps: readonly Step[]): ZodType;       // usado por build-ir.ts
export function toSource(steps: readonly Step[]): string;     // usado por render.ts; texto do cliente só por literal()

// src/compiler/delta/render.ts (Task 5)
export interface TextExtras {                     // o que parse.ts:16-18 já guarda, mais fieldRules
  readonly relations: LangIRInput['extras']['relations'];
  readonly operators: LangIRInput['extras']['operators'];
  readonly fieldRules: FieldRulesMap;
}
export function renderText(delta: Delta, extras: TextExtras, options: { readonly conventions: ResolvedConventions }): RenderedFile[];
// arquivos do módulo inteiro, caminhos relativos à pasta do módulo; o operator vai para `<layers.operators>/<nome>.operator.ts`

// src/compiler/delta/splice.ts (Task 8)
export type RegionKey = string; // 'class:<Classe>:decorators' | 'method:<Classe>.<m>:decorators' | 'method:<Classe>.<m>:signature' | 'const:<nome>' | 'interface:<nome>' | 'class:<Classe>:extends'
export function regionsOf(source: string): ReadonlyMap<RegionKey, { readonly start: number; readonly end: number; readonly text: string }>;

// src/compiler/lang/generate.ts (Tasks 6, 9, 10, 11)
export interface GenerateResult {
  readonly write: readonly { readonly path: string; readonly content: string }[]; // relativos à raiz
  readonly remove: readonly string[];                                              // arquivos a apagar
  readonly changed: readonly string[];                                             // ids de item mudados (para a saída)
  readonly hints: readonly string[];                                               // linhas de dica (rename)
}
export function generateModule(input: {
  readonly module: ModuleConfig;                   // de src/compiler/config.ts, com text (Task 6)
  readonly text: CheckOk;                          // resultado ok de checkLang
  readonly codeIR: IR;
  readonly files: ReadonlyMap<string, string>;     // conteúdo dos .ts da pasta do módulo, por caminho relativo à raiz
  readonly allowRemove: boolean;
}): GenerateResult; // lança AgenticError com os códigos da decisão C

// src/compiler/lang/drift.ts (Task 7)
export function textDrift(codeIR: IR, textIR: IR, module: string): DiffItem[]; // semanticDiff filtrado; vazio quando igual
```

`LangIRInput` é o tipo de entrada de `langIR` (`build-ir.ts`); `ModuleConfig` está em `src/compiler/config.ts:27`; `CheckOk` é o ramo ok do resultado de `checkLang` (`check.ts`), com `extras` desde a Task 4.

## Riscos

| Risco | Tratamento |
|---|---|
| O `replace` apaga código à mão escrito dentro de uma região gerada (comentário entre argumentos de um decorator) | Aceito e dito no brief: é região gerada (decisão D). Teste da Task 8 com comentário fora das regiões guardado |
| O gerador apaga código escrito | Só apaga declaração com forma de esqueleto (tabela da decisão C, pela AST); o resto pede `--allow-remove`; testes da Task 10 com getter a mais, corpo escrito, método com parâmetros e objeto de valor com campos |
| Bundle ou `propose_change` em módulo em texto | `lang.drift` no `compile`; dito em Não objetivos; o encaixe fica para a etapa 5 (#217); a Task 7 prova o `lang.drift` |
| Renomear quebra imports | Serviço de renomeação do TypeScript na pasta do módulo; critério da Task 11 roda `typecheck` no projeto temporário e um segundo `generate` |
| Divergência entre a IR do texto e o código gerado | Uma árvore de passos só (`fields.ts`, Task 3), percorrida pelos dois lados; volta completa nas Tasks 3, 5, 6 e 9 |
| Falso alarme da trava por `source`, ordem, adapters, `modules` | `semanticDiff` ignora `source` e não tem elemento de módulo; adapters filtrados; ordem por B1; teste da Task 7 que reformata o arquivo e muda um corpo e não dispara |
| Trava passa com diferença em campo que `semanticDiff` não olha | Teste da Task 7 com uma mutação por campo da IR |
| Remover ou renomear deixa testes e propostas citando o id velho | `verify.covers-unknown`, `proposal.covers-unknown` e `typecheck` já falham alto; a saída do `generate` lembra de rodá-los; propostas arquivadas ficam com o id velho (são imutáveis) |
| Os snapshots do brief e do bloco do `AGENTS.md` mudam (fatia F) | Esperado; revisados como código (AGENTS.md); projeto sem módulo em texto gera o bloco de hoje |
| A migração do `orders` quebra `verify 0001`, `compile --check`, `declaration-first.test.ts` ou os `evals` | A proposta `0003` sai de `compile --draft-change`; critério da Task 14 roda os quatro primeiros localmente; `evals` no CI da PR |
| A etapa 3 muda depois deste plano (citações de `build-ir.ts`) | Execução, passo 3 |
| Sete PRs empilhadas | Cada uma passa o CI sozinha; merge de baixo para cima, só com pedido do usuário |

## Implementação

Caminhos relativos à raiz. Código, testes, mensagens e ADR em inglês; `README.md` e `docs/ROADMAP.md` em português; `CHANGELOG.md` em `## [Não lançado]`, itens em inglês.

Todo despacho leva: a tarefa; as seções citadas nela; "Termos"; "Tipos novos"; "Regras que valem em toda tarefa de código"; as decisões A a H como o Fable as fechou; o número da sub-issue. Toda tarefa segue a ub-mode e o Ponytail.

### Regras que valem em toda tarefa de código

- Testes primeiro. Solução mínima; não redesenhar; divergência vai para a descrição da PR.
- Import de arquivo, nunca de pasta. Nada de `ts-pattern` em `src/`; `switch` com `default` que lança.
- Toda chave literal `then` num objeto leva, na linha de cima, `// eslint-disable-next-line unicorn/no-thenable`.
- Teste novo fica ao lado da fonte (`src/**`); nenhum arquivo novo em `test/`.
- Testes que precisam de projeto (volta completa, `generate`, trava) seguem o padrão de `src/compiler/compile.test.ts`: `mkdtemp`, um `agentic.config.ts` com o módulo, o `.agentic`, e `analyzeProject` ou `compile` sobre a pasta; apagam a pasta num `finally`. A volta completa compara IRs com `semanticDiff`; não abre proposta.
- Texto do cliente entra no código só por `literal` (`render.ts:63`).
- Código de erro novo entra em `ERROR_CODES` (`src/contracts/codes.ts`) na mesma tarefa que o usa, e `src/compiler/lang/tokens.test.ts` confere os de `lang.*`.
- Tarefa de lote paralelo roda só os testes dos próprios arquivos; `typecheck`, `lint` e a suíte ficam com o gestor.

### Fatia A: ordem e restrições no texto

### Task 1: ADR-0012 e nota no ADR-0007

- Modelo: haiku (cópia do Apêndice A). Depende de: o Fable fechar as decisões. O gestor passa no despacho a data em que o Fable fechou e as letras escolhidas.
- Origem: R4, R9.
- Arquivos: `docs/adr/ADR-0012.md` (criar), `docs/adr/ADR-0007.md` (só a linha de status: acrescentar "D11 superseded by [ADR-0012](ADR-0012.md) for modules that declare a business language text").
- Formato do `ADR-0010.md`. Título `# ADR-0012 — Decorators generated from the business language`; Status `Accepted (decided on <data>)`; Related: ADR-0007 D11, ADR-0009 D1, ADR-0010, ADR-0011, issue #216. Linhas D1 a D8 e Consequences do Apêndice A; decisão fechada diferente da recomendação troca a linha pela opção escolhida (texto na tabela da decisão, correspondência no início de "Decisões abertas").
- Critério: `grep -c '^| D' docs/adr/ADR-0012.md` dá 8; `grep -c ADR-0012 docs/adr/ADR-0007.md` dá 1.

### Task 2: IR do texto com campos em ordem de nome

- Modelo: sonnet. Depende de: nada.
- Origem: R7, decisão B.
- Arquivos: `src/compiler/lang/build-ir.ts`, `src/compiler/lang/build-ir.test.ts`.
- Ordenar os campos pelo `name` cru (com o `?`), por comparação de string comum como `cmp` de `render.ts:176`, antes de montar cada `z.object`, em todo nível da expansão.
- Casos: `input { b: string  a: number }` dá `required` `["a","b"]` e `Object.keys(properties)` `["a","b"]`; `a1: string` e `a?: string` saem na ordem de `["a1","a?"].sort()` (o `?` vem depois do `1`), ou seja `a1` antes de `a`; o mesmo dentro de um objeto de valor expandido; o teste `schemas: input is lenient, output is strict, optional leaves required` continua passando.
- Critério: `bun test src/compiler test/lang-orders.test.ts` passa (inclui os snapshots e testes de `specHash` da etapa 3).

### Task 3: árvore de passos compartilhada

- Modelo: sonnet. Depende de: Task 2.
- Origem: R6, decisões A e H.
- Seções: decisão A (tabela de combinações e ordem da cadeia), "Tipos novos" (`fields.ts`).
- Arquivos: `src/compiler/lang/fields.ts` (criar), `fields.test.ts` (criar), `src/compiler/lang/build-ir.ts`, `src/compiler/delta/render.ts`.
- `fieldSteps`, `toZod`, `toSource`. `build-ir.ts` passa a montar os esquemas por `toZod(fieldSteps(…))`, recebendo um `FieldRulesMap` (vazio nesta tarefa, quando não há regras), com o mesmo resultado de hoje. `render.ts` passa a imprimir os campos por `toSource` (sem regras, a saída é byte a byte a de hoje). A expansão dos objetos de valor da etapa 3 vira passos `object` aqui (os tetos não mudam).
- Valores exatos (zod 4.6.5 em `cc7fecd`, `z.toJSONSchema(…, { io: 'input' })` sem `$schema`): `z.object({ q: z.number().int().min(1).describe('Q'), p: z.number().min(0), id: z.string().min(1).describe('Id'), st: z.enum(['pending']), it: z.array(z.string()).min(1) })` dá `{"type":"object","properties":{"q":{"type":"integer","minimum":1,"maximum":9007199254740991,"description":"Q"},"p":{"type":"number","minimum":0},"id":{"type":"string","minLength":1,"description":"Id"},"st":{"type":"string","enum":["pending"]},"it":{"minItems":1,"type":"array","items":{"type":"string"}}},"required":["q","p","id","st","it"]}` (medido com `max(9)` em `id` e um campo `o` a mais, tirados aqui; o `.int()` acrescenta o `maximum` de inteiro seguro). Nesta ordem de chaves porque o exemplo não está ordenado; com `fieldSteps`, sai em ordem de nome.
- Casos: para cada linha da tabela de combinações, `toZod` dá o JSON esperado e `toSource` avaliado no teste (`new Function('z', 'return ' + src)(z)`) dá o mesmo JSON; `render.test.ts` e `build-ir.test.ts` passam sem mudar snapshot.
- Critério: `bun test src/compiler/delta src/compiler/lang` passa.

### Task 4: palavras novas da linguagem

- Modelo: sonnet. Depende de: Task 3.
- Origem: R6, decisão A; "Decisões que tomei", itens 1, 4 e 6.
- Arquivos: `src/compiler/lang/keywords.ts`, `parse.ts`, `parse.test.ts`, `check.ts` (`checkExtras`), `check.test.ts`, `wording.ts`, `wording.test.ts`, `tokens.test.ts`, `src/contracts/codes.ts`.
- Gramática da decisão A, ordem fixa, palavras em inglês e português. O parser guarda as regras em `extras.fieldRules` com a chave de `FieldRulesMap`; o resultado ok de `checkLang` passa a ter `extras` (o objeto que o parser já monta, com `fieldRules`); `checkExtras` recusa as combinações fora da tabela com `lang.constraint-invalid` (código novo, com frase de negócio nas duas línguas em `wording.ts`); `langIR` passa o mapa a `fieldSteps`.
- Casos: os seis exemplos da decisão A em `parse.test.ts` dão as regras esperadas; em português (`inteiro`, `mín`, `valores`) dá o mesmo; ordem trocada (`min 1 integer`) é erro de sintaxe; `values` em `number`, `integer` em `string` e `min` em tipo nomeado sem lista dão a mensagem traduzida; `items: Money[] min 1` é aceito; o `shop-money` do Apêndice C passa no `checkLang`.
- Critério: `bun test src/compiler/lang` passa; `bun run agentic spec examples/orders/orders.agentic` sai 0.

Lote: Task 1 junto com a Task 2. Tasks 3 e 4 em sequência.

### Fatia B: esqueleto de um módulo novo

### Task 5: `renderText`: operator, relações, regras e objeto de valor

- Modelo: sonnet. Depende de: fatia A.
- Origem: R1, R2, decisão H.
- Seções: "Tipos novos" (`renderText`, `TextExtras`).
- Arquivos: `src/compiler/delta/render.ts`, `render.test.ts`.
- `renderText` faz o que `renderDelta` sem base faz e acrescenta: (a) o arquivo do operator, `@Operator({ name, description, instructions, useCases: [...classes], requiresApproval: [...] })`, classe vazia, imports das classes dos casos de uso; (b) `contains: () => [X]` e `references: () => [X]` em `@AgentEntity`, com import; (c) os esquemas pelos passos de `fieldSteps` com as regras e a expansão dos objetos de valor. `renderDelta` não muda.
- Casos: volta completa do `shop-money` do Apêndice C (`renderText` numa pasta temporária, `analyzeProject`, `semanticDiff` vazio contra a IR do texto); o operator gerado tem `requiresApproval: [CloseCart]`.
- Critério: `bun test src/compiler/lang src/compiler/delta` passa.

### Task 6: `text` no config e comando `generate`

- Modelo: sonnet. Depende de: Task 5.
- Origem: R1, R2, decisões E e G; "Decisões que tomei", itens 1, 2, 5 e 8.
- Arquivos: `src/compiler/config.ts` e `config.test.ts` (`ModuleConfig.text?`; `resolveConfig` leva `text` adiante em `:410-413`; recusa `lang.text-outside-module` com o mesmo padrão de `config.module-outside`, `:365`), `src/compiler/lang/generate.ts` (criar) e teste, `src/cli/commands/generate.ts` (criar) e teste, `src/cli/main.ts` (registrar ao lado de `compile` e `spec`, `:21-23`), `src/cli/usage.ts`, `src/contracts/codes.ts`.
- Uso: `  agentic-ddd generate [--module <name>] [--config <file>]` (as Tasks 10 e 11 acrescentam `--allow-remove` e `--rename`).
- `generateModule` já monta o plano por `semanticDiff` e trata `added` (arquivos de `renderText` para itens cujo arquivo não existe). Nesta fatia, `added` com arquivo já existente, `modified` e `removed` lançam o código temporário `lang.generate-unsupported` ("generate over existing code arrives in a later slice"); a Task 9 e a Task 10 trocam esses ramos e a Task 10 tira o código de `ERROR_CODES`. O comando escreve pelo caminho de `writeRendered` do bundle.
- Saídas: 0 com a lista dos arquivos escritos e `next: bun run agentic compile --draft-change <slug>`; 1 com erro de texto (`lang.*` de `checkLang`, como o `spec`), `lang.module-mismatch` ou `lang.text-outside-module`; 2 para argumentos (`--module ghost`, nenhum módulo com `text`).
- Casos: projeto temporário com `shop-money` → `generate` sai 0, escreve os arquivos, volta completa vazia; `module loja` no texto com `name: 'shop'` sai 1 com `lang.module-mismatch`; `--module ghost` sai 2; `text: '../x.agentic'` sai 1 com `lang.text-outside-module`.
- Critério: `bun test src/compiler/lang src/cli src/compiler/config.test.ts` passa.

### Fatia C: trava de divergência

### Task 7: `lang.drift` no `compile`

- Modelo: sonnet. Depende de: fatia B.
- Origem: R3, R4, decisão D.
- Arquivos: `src/compiler/lang/drift.ts` (criar) e teste, `src/compiler/compile.ts`, `src/compiler/compile.test.ts`, `src/contracts/codes.ts`.
- `textDrift` de "Tipos novos". `compile` (os dois modos), para cada módulo com `text`: `checkLang` do arquivo (erro de texto vira erro do `compile`); `lang.module-mismatch` como na Task 6; `textDrift` não vazio vira o problema `lang.drift` com uma linha por item (`<kind> <id>`) e "run `bun run agentic generate`", saída 1, pelo mesmo caminho de erros que o `compile` já usa.
- Casos (projeto temporário gerado como na Task 6): sem mudança, `compile --check` sai 0; descrição de um `@AgentUseCase` editada à mão sai 1 com `[lang.drift]` e `modified usecase:close_cart`; `.min(1)` tirado à mão sai 1; corpo de método alterado, arquivo reformatado e import novo saem 0; módulo sem `text` não é comparado; código à frente do texto (um item acrescentado no código, fora do texto, como faria um bundle ou um `propose_change`) sai 1 com `[lang.drift]` citando o id do item e a frase do `generate`; **um teste por campo**: para cada campo da IR de cada elemento (lista fixada no teste a partir de `src/contracts/ir.ts`, numa tabela `[caminho do campo, mutação]`, por exemplo `['useCases.0.description', (v) => v + '!']`), mudar esse campo na IR do código (em memória) faz `textDrift` não vazio; o teste guarda contra um campo novo da IR que `elementsOf` (`diff.ts:42`) esqueça.
- Critério: `bun test src/compiler/lang src/compiler/compile.test.ts` passa; `bun run agentic compile --check` no repositório passa (o `orders` ainda não tem `text`).

### Fatia D: gerar sobre código existente

### Task 8: `regionsOf` e `replace` no `splice`

- Modelo: sonnet. Depende de: fatia C.
- Origem: R1, decisão D (tabela de regiões).
- Arquivos: `src/compiler/delta/splice.ts`, `splice.test.ts`.
- `regionsOf` acha cada região da tabela pela AST e devolve posição e texto; `Fragment` ganha `replace: { key: RegionKey; text: string }[]`, aplicado por posição como as edições de hoje. Recusa `delta.splice-anchor-missing` quando a chave não existe no arquivo.
- Casos, um por linha da tabela de regiões: classe com dois `@Invariant` vira classe com um (o bloco inteiro é trocado); `@AgentMethod` e o `@Invariant` de um método trocados guardando o corpo; assinatura trocada guardando o corpo; `export const <nome>Input` trocada; `<Nome>Props` trocada; `extends` trocado; decorator que não é do framework antes do bloco fica, e um entre dois do framework é recusado com `delta.splice-unexpected-shape`; comentário acima da classe fica; constante `const <evento>Payload` trocada e criada quando falta, inserida logo antes da classe do evento (o teste confere a posição e importa o arquivo gerado sem erro); chave ausente é recusada.
- Critério: `bun test src/compiler/delta` passa.

### Task 9: `generate` sobre módulo com código

- Modelo: sonnet. Depende de: Task 8.
- Origem: R1, R2; Não objetivos (`lang.not-expressible`).
- Arquivos: `src/compiler/lang/generate.ts`, teste, `src/cli/commands/generate.ts`, teste.
- Antes do plano: se a IR do código do módulo tem regra de caso de uso, regra de objeto de valor, ou operator com `limits`/`model` diferentes dos padrões, lança `lang.not-expressible` com os ids. Ramo `added`: só para item cuja classe ainda não existe; se o arquivo que `renderText` daria já existe, a classe entra como bloco no fim dele (`Fragment`, `splice.ts:119`). Um método novo numa entidade que existe é `modified` da entidade, não `added`. Ramo `modified`: o arquivo do item é o do `source` dele na IR do código (o trecho antes de `:`; sem `source`, lança `lang.not-expressible` com o id); compara `regionsOf(arquivo atual)` com `regionsOf(arquivo que renderText escreveria no mesmo caminho)`, só nas chaves do item: entidade, `class:X:decorators`, `class:X:extends` e, para cada método, `method:X.m:decorators` e `method:X.m:signature`; caso de uso, `class:X:decorators`, `const:<n>Input`, `const:<n>Output`; objeto de valor, `class:X:decorators`, `class:X:extends`, `interface:<X>Props`; evento, `class:X:decorators`, `class:X:extends` e `const:<evento em lcFirst>Payload`; porta e operator, `class:X:decorators`; o texto de cada região é comparado depois de normalizado por `ts.createPrinter().printNode` (a formatação do usuário, por exemplo do `prettier`, não conta como diferença); chave cujo texto normalizado difere vira `replace` com o texto cru do render; chave do render que falta no arquivo (método novo, decorator novo) vira adição de membro ou de decorator, pelo caminho de hoje (`splice.ts:478`, `:521`). Itens `invariant:` (adicionados, removidos ou mudados) nunca são tratados sozinhos: viram `modified` do dono (`on` da regra; `null` é a entidade, senão o método), e o bloco de decorators do dono é regenerado; ficam fora do ramo `removed` e da dica de `--rename`; regra cujo dono também foi removido é descartada. Caso a mais: mudar um campo do payload de `CartClosed` regenera `const:cartClosedPayload`, e um segundo `generate` não muda nada. O ramo `removed` continua lançando até a Task 10.
- Casos (projeto temporário): gerar, escrever à mão o corpo de `Cart.close` e de `execute` e um getter em `Cart`, mudar no texto a descrição de `close_cart`, tirar a regra `fechado-tem-itens` e acrescentar um método `reopen()` → `generate` sai 0; corpos e getter ficam, a descrição mudou, a regra saiu, `reopen` é esqueleto; `compile` sem `lang.drift`; um segundo `generate` não muda nenhum arquivo; módulo com operator de `limits` mudado à mão sai 1 com `lang.not-expressible`.
- Critério: `bun test src/compiler/lang src/cli` passa.

### Fatia E: remover e renomear

### Task 10: remover

- Modelo: sonnet. Depende de: fatia D.
- Origem: R5, decisão C.
- Arquivos: `src/compiler/delta/splice.ts`, `splice.test.ts`, `src/compiler/lang/generate.ts`, teste, `src/cli/commands/generate.ts`, teste, `src/cli/usage.ts`, `src/contracts/codes.ts`.
- Ramo `removed`: para cada item, acha a declaração pelo arquivo do `source` do item na IR do código (o trecho antes de `:`; sem `source`, lança `lang.remove-implemented` com o id) e aplica a tabela "É esqueleto quando" da decisão C, pela AST. Esqueleto: `remove` (edição nova do `splice`, apaga a declaração inteira com os decorators; um método sai da classe), junto com as declarações que o render deriva do item (as mesmas da Task 11: `<Nome>Props`, `<nome>Input`/`<nome>Output` e os tipos `<Nome>Input`/`<Nome>Output`, a constante do payload (`const <evento em lcFirst>Payload`, `render.ts:649-650`)). Não esqueleto: junta em `lang.remove-implemented` e não escreve nada (saída 1), a menos que `--allow-remove`. Arquivo que ficou só com imports é apagado. Se um item do mesmo tipo foi criado no mesmo `generate`, acrescenta a dica de `--rename`.
- Casos: uma linha da tabela "É esqueleto quando" por teste, nos dois sentidos (esqueleto sai; com um membro a mais, é recusado); método esqueleto com parâmetros removido do texto sai; objeto de valor com campos, sem membro escrito, sai; caso de uso com porta e o construtor gerado sai; evento removido leva junto a constante do payload; método com corpo escrito é recusado com o id; com `--allow-remove` sai; entidade com getter a mais é recusada; caso de uso esqueleto removido apaga o arquivo e some do operator (região regenerada); operator esqueleto removido apaga o arquivo; evento removido sai do arquivo de eventos; método removido e outro criado mostram a dica.
- Critério: `bun test src/compiler/delta src/compiler/lang src/cli` passa.

### Task 11: renomear

- Modelo: sonnet. Depende de: Task 10.
- Origem: R5, decisão C.
- Arquivos: os da Task 10.
- `--rename <velho>=<novo>` (repetível): ids completos do mesmo tipo (`method:Order.cancel=method:Order.void`, `usecase:a=usecase:b`, `entity:A=entity:B`, `event:A=event:B`, `valueobject:A=valueobject:B`, `operator:a=operator:b`). Recusa `lang.rename-invalid` (saída 2) se o velho não está na IR do código, o novo não está na IR do texto, ou os tipos diferem. Para classe e método: `ts.LanguageService.findRenameLocations` sobre os `.ts` da pasta do módulo (um `LanguageServiceHost` mínimo em memória, sobre o mapa `files`, com as `compilerOptions` do `tsconfig.json` da raiz lidas por `ts.readConfigFile` e `ts.parseJsonConfigFileContent`), aplicado antes do plano da Task 9: o comando aplica as renomeações (nomes e derivados), grava os arquivos, roda `analyzeProject` de novo e só então chama `generateModule` com a IR e os arquivos novos; como a classe já tem o nome novo, a IR relida já tem o id novo e o item sai como `modified` (ou igual), não como `removed` mais `added`; o "mesmo caminho" da Task 9 é o arquivo do `source` da classe, que não mudou de nome; para caso de uso e operator, o nome de negócio (`name`) muda pela regeneração do decorator e a classe é renomeada pelo serviço com o nome que `renderText` dá. Na mesma passada, renomeia também os nomes derivados que o render tira do nome do item: `<Nome>Props` (objeto de valor), `<nome>Input`/`<nome>Output` e os tipos `<Nome>Input`/`<Nome>Output` (caso de uso), a constante do payload (`const <evento em lcFirst>Payload`, `render.ts:649-650`) (evento). O arquivo do item é achado pelo `source` dele na IR do código. Depois disso o item não aparece como `removed` nem como `added`.
- Casos: renomear método com corpo guarda o corpo e atualiza a chamada num teste dentro da pasta do módulo; renomear entidade atualiza os imports dos outros arquivos, e o projeto temporário passa no `typecheck` (`tsc --noEmit` com o `tsconfig` do teste) e num segundo `generate` sem mudança; renomear caso de uso atualiza o operator e o `uses`, e a constante e o tipo de entrada antigos não ficam no arquivo; id velho inexistente sai 2.
- Critério: `bun test src/compiler/delta src/compiler/lang src/cli` passa.

### Fatia F: instruções dos agentes

### Task 12: skill, bloco do `AGENTS.md` e núcleos de papel

- Modelo: sonnet. Depende de: fatia E.
- Origem: R8, decisão F-skill.
- Arquivos: `skills/agentic-ddd/SKILL.md`, `references/{authoring,executor,executor-domain,manager,reviewer}.md`, `src/compiler/rules.ts`, `src/compiler/compile.ts` (`:277`), `src/compiler/render/agents-md.ts` (`:54`), `src/compiler/briefs.ts` (`:62`), os snapshots listados no Levantamento.
- `fillMarkers` ganha `textModules?: boolean` em `values`; com `true`, o núcleo `generated` usa a frase do Apêndice D; sem, o texto de hoje. `compile.ts:277` e `agents-md.ts:54` passam `config.modules.some((m) => m.text !== undefined)`. Os textos das referências e do núcleo `application` são os do Apêndice D.
- Passos depois de editar: `bun run skills:install` e `bun run agentic compile`, para regravar as cópias instaladas e os arquivos gerados; revisar os snapshots atualizados (`bun test -u` só nos testes listados).
- Critério: `bun test src/compiler test/agent-briefs.test.ts test/executor-roles.test.ts` passa; o snapshot `output-unchanged` não muda; `bun run skills:install --check` e `bun run agentic compile --check` passam.

### Task 13: exemplos das regras no brief do texto

- Modelo: sonnet. Depende de: Task 12.
- Origem: R8, decisão F-exemplos.
- Arquivos: `src/compiler/lang/work.ts`, `work.test.ts`.
- `textBrief` passa a `renderBrief` um `extras` com a seção `## Rule examples`, uma linha por exemplo das regras do item (`- <id>: given "…" when "…" then "…"`), lidos do Delta (`invariants[].examples`); fora do `specHash`. "Regras do item": as que a IR põe no item (`invariant.on` igual ao id do item; para a entidade, as de `on: null`, as da classe; para um método, as dele).
- Casos: brief de `method:Order.cancel` tem a linha de `cancelamento-exige-motivo`; brief de item sem regra não tem a seção; `specHash` do pacote igual ao de antes.
- Critério: `bun test src/compiler/lang` passa.

### Fatia G: `orders` com o texto como fonte

### Task 14: migrar `orders`

- Modelo: sonnet. Depende de: fatia F.
- Origem: R4, R6; decisões A, E, H.
- Arquivos: `agentic.config.ts`, `examples/orders/orders.agentic`, `examples/orders/domain/order.ts`, `examples/orders/application/create-order.ts`, os arquivos gerados em `examples/orders/` (`domain/order-item.ts`, `domain/create-order-props.ts`, `domain/order-item-input.ts`, e as regiões trocadas nos existentes), `examples/orders/test/*.test.ts`, `test/helpers/order-skeleton.ts` (se a lista `FILES` ou a busca de corpos quebrar), `changes/0003-orders-from-text/proposal.md`, `.agentic/domain.lock.json` e arquivos gerados pelo `compile`, `test/lang-orders.test.ts`.
- Passos, nesta ordem:
  0. Conferir que o `orders` não tem regra de caso de uso nem operator com `limits`/`model` fora dos padrões (`grep -n "limits\|model" examples/orders/operators/order.operator.ts` vazio; `@Invariant` só em `domain/order.ts`); se tiver, parar e avisar o gestor.
  1. `agentic.config.ts`: `modules: [{ name: 'orders', path: 'examples/orders', text: 'orders.agentic' }]`.
  2. `orders.agentic`: as linhas do Apêndice C.
  3. `domain/order.ts`: apagar as interfaces `OrderItem` e `CreateOrderProps` (`:7-17`), antes de gerar, para não haver dois `OrderItem` no mesmo arquivo. `domain/order.events.ts`: apagar a interface `OrderCreatedPayload` (`:5-9`), que o gerador troca pela constante `orderCreatedPayload` (vale porque `event:OrderCreated` sai `modified`: o `required` escrito à mão, `orderId, customerId, total`, difere da ordem por nome da B1). `OrderConfirmed` e `OrderCancelled` não mudam de IR e ficam com o `z.object` inline: o arquivo mistura os dois estilos, o que a D1 aceita.
  4. `bun run agentic generate` (cria `order-item.ts`, `create-order-props.ts` e `order-item-input.ts` e acrescenta os imports). Depois, em `domain/order.ts`, conferir que `OrderItem` e `CreateOrderProps` vêm de `./order-item` e `./create-order-props`; em `create`, ler `props.props.id`, `props.props.customerId`, `props.props.items`; no construtor, `this.#items = Object.freeze([...items])` (cada `OrderItem` já é congelado pelo `ValueObject`); em `total`, `item.props.quantity * item.props.unitPrice`.
  5. `application/create-order.ts`: `Order.create(new CreateOrderProps({ id: input.order_id, customerId: input.customer_id, items: input.items.map((i) => new OrderItem({ sku: i.sku, quantity: i.quantity, unitPrice: i.unit_price })) }))`.
  6. Testes de `examples/orders/test/` que chamam `Order.create` ou leem `order.items[n].<campo>`: a mesma construção e `.props.<campo>`.
  7. `bun run agentic compile --draft-change orders-from-text`; em `changes/0003-orders-from-text/proposal.md`, `## Motivo`: "O texto `orders.agentic` passa a ser a fonte do módulo; decorators e esquemas gerados a partir dele (#216)."; `bun run agentic compile`.
  8. `test/lang-orders.test.ts`: a prova da etapa 3 que fixa `specHash` diferente nos casos de uso e no operator passa a fixar igual em todos os itens.
- Critério: `bun run typecheck` e `bun run lint` passam; `bun test ./examples/orders test/lang-orders.test.ts src/cli/declaration-first.test.ts` passa; `bun run agentic compile --check` passa; `bun run agentic verify 0001` dá `done`; `bun run agentic generate` de novo não altera nenhum arquivo (`git status --short` vazio depois de commitar o passo anterior).

### Task 15: documentos da etapa

- Modelo: haiku (cópia do Apêndice B). Depende de: Task 14.
- Origem: R9.
- Arquivos: `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md`.
- Textos do Apêndice B. Se o texto âncora da etapa 3 não estiver como o Apêndice B supõe, parar e avisar o gestor.
- Critério: `grep -c ADR-0012 docs/ROADMAP.md README.md` dá 1 ou mais em cada; `bun run lint` passa.

### Conferência final de cada fatia

1. `bun run typecheck`, `bun run lint`.
2. `bun test --path-ignore-patterns='test/evals-*'`.
3. `bun run agentic compile --check`, `bun run agentic verify 0001` (`done`), `bun run build`, `bun run test:package`, `bun run skills:install --check`, `bun test test/evals-verification-scope.test.ts`.
4. A partir da B: volta completa no projeto temporário do teste da fatia. Na G: `bun run agentic generate` sem diferença.
5. O job `evals` fica para o CI.

## Execução

1. **Decisões.** O Fable fecha A a H com a linha do início de "Decisões abertas".
2. **Base.** Pegar o nome da branch da fatia C da etapa 3 com `gh pr list` (a PR ligada à #234). A fatia A desta etapa nasce dela; cada fatia seguinte, da anterior.
3. **Citações.** Na branch da fatia C, conferir de novo as citações de `build-ir.ts`, `spec.ts` e `work.ts` (a expansão dos objetos de valor, `textBrief`) e o texto âncora do `README.md` e do `docs/ROADMAP.md` (Apêndice B); corrigir este plano numa linha se mudaram.
4. **Sub-issues.** Já criadas e ligadas à #216 (#237 a #243, tabela "Fatias"). Decisão fechada diferente da recomendação: editar as sub-issues afetadas.
5. **Local.** Worktree por fatia em `.claude/worktrees/`.
6. **SDD**, uma tarefa por subagente, modelo explícito, revisão depois de cada uma.
7. **Ao fechar cada fatia:** conferência final; `crapper`, `dryer`, `mutator` nos arquivos do diff, um por vez, sob `flock /tmp/agentic-ddd-medicao.lock` (apagar `coverage/`, `.metrics/`, `target/`); `security-audit` focada no diff (B a E escrevem e apagam código: caminho preso à pasta do módulo, texto do cliente só por `literal`, nada apagado além do esqueleto sem `--allow-remove`); `code-review` local. PR com "empilhada sobre #N", requisitos atendidos, o que vai além e a seção "ub-mode".
8. **Depois de cada PR:** CI e revisões. Merge só com pedido do usuário, de baixo para cima.
9. **No fim:** comentário "Decisões para revisão" na #216; `claude-md-management:revise-claude-md`.

## Revisão do plano

Revisão EGM em 2026-12-01, três rodadas (o máximo), revisores em paralelo e sem o contexto da sessão: zoom-out e design (opus); comprehension, implementation-readiness e codebase-details (sonnet).

**Rodada 1 (os cinco).** Zoom-out GO, codebase-details GO; comprehension, implementation-readiness e design NO-GO, com 4 bloqueios no total.

- Bloqueios corrigidos: regiões geradas sem especificação (agora a tabela de regiões, `regionsOf` e um caso por região na Task 8); migração do `orders` sem as edições (agora os passos por arquivo da Task 14); formato da resposta do Fable (agora a linha literal no início de "Decisões abertas"); `@Invariant` repetido sem jeito de trocar (agora o bloco de decorators do framework é uma região só, regenerada inteira).
- Mudanças de desenho aceitas: a trava e o plano do `generate` usam `semanticDiff`, que já existe (zoom-out), em vez de um diff novo; as restrições moram nos `extras` da linguagem e o Delta do MCP não muda (zoom-out: A1 no Delta contrariava o motivo usado para recusar C-b); `max` saiu (o `orders` não usa); a busca de menções a ids velhos saiu (o `verify` e o `typecheck` já falham alto); apagar só o que é esqueleto; renomear pelo serviço do TypeScript (imports); árvore de passos compartilhada criada antes do render usá-la (Task 3); `lang.not-expressible` para o que o texto não diz; `lang.module-mismatch`; dica de `--rename`.
- Precisão aceita: glossário, correspondência letra → linha do ADR, tabela de combinações das restrições, chave de ordenação (`name` cru), `resolveConfig` levando `text`, registro em `src/cli/main.ts`, tipos escritos, snapshots que mudam e que não mudam, citações corrigidas (`reconcile.ts:250` e `:258`, `compileBundle`).

**Rodada 2 (comprehension, implementation-readiness, design).** Comprehension GO; implementation-readiness e design NO-GO, com o mesmo bloqueio: o esqueleto para apagar não pode ser reconstruído a partir da IR do código, que não guarda parâmetros nem campos de `<Nome>Props`. Corrigido: esqueleto decidido pela forma da AST, por tipo de item (tabela da decisão C). Também corrigidos: decorator de fora do framework entre os do framework é recusado; regiões comparadas depois do impressor do TypeScript (a formatação do usuário não conta); arquivo do item pelo `source` da IR; `added` só para classe nova; regras (`invariant:`) viram mudança do dono; renomear leva os nomes derivados; bundle e `propose_change` em módulo em texto ditos em Não objetivos; código temporário `lang.generate-unsupported`.

**Rodada 3 (implementation-readiness, design).** Implementation-readiness GO (5 achados maiores, todos corrigidos: `fieldSteps` recebe os objetos de valor; chaves de região por tipo de item; esqueleto de entidade pelos métodos da IR do código; apagar leva as declarações derivadas; renomear grava e relê a IR antes de planejar; conferência prévia do `orders`; tabela de mutações do teste da trava). Design NO-GO por um bloqueio: o evento gerado usa uma constante `const <evento>Payload`, não uma interface, e nenhuma região a cobria (o `orders` quebraria na Task 14). Corrigido depois da rodada 3: a constante entrou na tabela de regiões, em apagar e renomear, com casos nas Tasks 8, 9 e 10, e a Task 14 apaga a interface `OrderCreatedPayload` escrita à mão. Também corrigido: construtor gerado de caso de uso com portas conta como esqueleto. Rejeitado com motivo: acrescentar um mapa de renomeações à entrada de `generateModule` — como a renomeação é gravada e a IR é relida antes do plano, a IR já tem o id novo.

**Situação final:** sem bloqueio aberto pela leitura do gestor, mas a correção do último bloqueio do design não passou por uma quarta rodada (o máximo é três). O Fable decide se pede uma revisão só dessa correção antes da execução.

**Leitura da correção (2026-12-01, pedida pelo Fable).** Um revisor de desenho (opus) leu só a correção da constante do payload: GO, sem bloqueio. Corrigidos: onde a constante que falta entra (instrução de topo antes da classe do evento; no fim do arquivo o `@AgentEvent` a leria antes de declarada), com caso na Task 8; âncora `const:<nome>` limitada a instrução de topo com um declarador, `export` dentro da região; na Task 14, por que `OrderCreated` sai `modified` e que os outros dois eventos ficam com o `z.object` inline. Ficam como nota: constante escrita à mão usada por vários eventos pode ficar sem uso depois de regenerar (o `lint`/`typecheck` acusam); constante escrita à mão com o nome gerado é tomada como região.

O que não conferi: as citações de `build-ir.ts` e `spec.ts` depois da fatia C da etapa 3 (Execução, passo 3); o comportamento do serviço de renomeação do TypeScript num host em memória; a regra `no-unsafe-declaration-merging` no lint do projeto (decisão H3); o texto `shop-money` com as restrições (só passa depois da Task 4).

## Apêndice A: texto do ADR-0012 (para as recomendações)

Context (one paragraph): phase 4 (#216) generates decorators and skeletons from the business language text and adds a CI gate against drift. Until now decorated TypeScript was the only source of truth (ADR-0007 D11); ADR-0009 D1 made the text the source "from the delivery that generates the decorators". The generator only added (`renderDelta`, `splice`), the text could not say the input constraints the code validates, the two IRs ordered fields differently, and nothing compared text and code in CI.

| ID | Decision | Rejected alternatives |
|---|---|---|
| D1 | **A module that declares `text` in `agentic.config.ts` has its `.agentic` file as the source of truth**; a module without it keeps decorated TypeScript as the source. ADR-0007 D11 no longer holds as "the only source". | Text mandatory for every module: breaks every decorator project. Finding the text by convention: a draft file would turn the gate on. |
| D2 | **Fields carry a small set of input constraints**: description, `min`, `integer`, `values`. They live in the language extras, not in the Delta, so the MCP contract does not change; the IR and the generator walk one list of zod steps. | Keeping hand-written schemas outside the generated part: the gate could only compare field shapes, and text packets would never carry the constraints. Constraint keys in the Delta: widens the MCP contract with no request (ADR-0010 D1). |
| D3 | **The text IR sorts fields by their raw name at every level**, as the generator writes them. | Generator following the text order: changes every Delta render. Sorting only in the gate: `specHash` parity is lost. |
| D4 | **The generator owns the framework decorator block of each class and declared method, declared method signatures, schema constants (use-case input and output, event payload), value object props interfaces, `extends` clauses and operator classes; everything else is hand-written. The gate is `semanticDiff` between the module's decorator IR and the text IR, without adapters** (`lang.drift`, in `compile` and `compile --check`). Method parameters and props interfaces are not in the IR and not gated; `generate` rewrites them. | Comment markers with byte comparison: false alarms from formatters and markers inside classes. Generated base classes: changes registry and runtime. Comparing the generated regions too: false alarms by style and a render on every compile. |
| D5 | **An item present in the code and absent from the text is removed; rename is a one-shot `generate --rename old=new`** through the TypeScript rename service in the module folder. Only a declaration with skeleton shape (no hand-written body or member) is removed without `--allow-remove`. Remove and rename live in the text generator, not in the Delta. | A rename marker in the text: a word that goes stale. Inferring rename by shape: guesses. Remove and rename in the Delta: widens the MCP and bundle contract with no request (ADR-0010 D1). |
| D6 | **`agentic-ddd generate`** writes the code of the text modules. | `compile` generating code: hand edits would vanish instead of failing the gate. `spec --write`: `spec` would load the configuration. |
| D7 | **Generated value objects are `ValueObject` classes**, and schemas that use them carry their fields inline. | Plain interfaces: the decorator IR would lack the value objects and the gate would skip them. An empty class merged with an interface: likely refused by lint. |
| D8 | **Text briefs carry the rule examples outside `specHash`; the skill, the `AGENTS.md` block of text projects and the role cores say the rule changes in the text and the executor changes bodies and tests.** Value object items stay without fields. | Fields on the IR value object: changes the decorator IR, every lock and every `specHash` that cites a value object. |

Consequences:
- Every generate that changes the code IR needs a proposal, as any hand change does: `compile --draft-change <slug>`. Turning a text diff into a proposal is phase 5 (#217).
- Use-case and value object invariants and operator `limits`/`model` cannot be written in the text; a module using them cannot be a text module yet (`lang.not-expressible`).
- Archived proposals keep old ids after a rename (they are immutable); tests and open proposals with old ids fail with `verify.covers-unknown` and `proposal.covers-unknown`.
- From slice G, `orders` declares `text` and is generated; its text and decorator packets have the same `specHash` for every item.
- Constraints beyond the four (maximum, patterns, formats, cross-field rules) stay in bodies or rules.

## Apêndice B: textos dos documentos (fatia G)

Supõe o texto que a fatia C da etapa 3 deixa (Apêndice B do plano da etapa 3); conferir no passo 3 da Execução.

`README.md`, seção "Linguagem de negócio", no fim:

````md
Num módulo que declara o seu texto no `agentic.config.ts`, o texto é a fonte da verdade:

```ts
modules: [{ name: 'orders', path: 'examples/orders', text: 'orders.agentic' }],
```

```bash
bun run agentic generate                                      # escreve decorators e esqueletos a partir do texto
bun run agentic generate --rename method:Order.cancel=method:Order.void
bun run agentic compile --draft-change <slug>                 # a proposta da mudança, como sempre
```

O gerador escreve os decorators, os esquemas e as assinaturas, e guarda os corpos escritos à mão. Um item que sai do texto sai do código; se a declaração já não é o esqueleto gerado, só com `--allow-remove`. O `compile` (e o `compile --check` do CI) falha com `lang.drift` quando um decorator editado à mão deixa de dizer o que o texto diz. Campos aceitam descrição, `min`, `integer` e `values`. Módulo sem `text` continua com os decorators como fonte. Ver [ADR-0012](docs/adr/ADR-0012.md).
````

`CHANGELOG.md`, em `## [Não lançado]`, no topo, sete itens (`#A` a `#G` são #237 a #243):

```md
- `examples/orders` declares `text: 'orders.agentic'`: the text is its source of truth, its decorators are generated, and the text and decorator packets have the same `specHash` for every item (#G).
- The `agentic-ddd` skill, the `AGENTS.md` block of projects with text modules and the role cores say that rules change in the text and executors change bodies and tests; text briefs list the rule examples (#F).
- `agentic-ddd generate` removes items that left the text (a declaration that is no longer the generated skeleton only with `--allow-remove`) and renames with `--rename <old-id>=<new-id>`, keeping the body and updating imports and references in the module folder (#E).
- `agentic-ddd generate` updates the generated parts of a module that already has code, keeping hand-written bodies (#D).
- `agentic compile` and `compile --check` fail with `lang.drift` when the decorators of a module with `text` differ from its business language text (#C).
- `agentic-ddd generate` writes the decorated skeleton of a new module from its `.agentic` file, declared as `modules[].text`, including operators and relations (#B).
- Business language fields accept a description, `min`, `integer` and `values`, and the IR built from the text lists fields by name ([ADR-0012](docs/adr/ADR-0012.md)) (#A).
```

`README.md`, lista "Roadmap" do fim, item **Linguagem de negócio**: trocar "(etapas 1 a 3 entregues; as seguintes são proposta)" por "(etapas 1 a 4 entregues; as seguintes são proposta)" e, depois do link do ADR-0011, acrescentar ", o [ADR-0012](docs/adr/ADR-0012.md)".

`docs/ROADMAP.md`, seção "Frente proposta — Linguagem de negócio", parágrafo abaixo da tabela: trocar "As etapas 1, 2 e 3 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md), a 3 no [ADR-0011](adr/ADR-0011.md)). As etapas 4 a 6 são direção" por "As etapas 1 a 4 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md), a 3 no [ADR-0011](adr/ADR-0011.md), a 4 no [ADR-0012](adr/ADR-0012.md)). As etapas 5 e 6 são direção".

## Apêndice C: textos dos testes

`shop-money` (a partir do Apêndice C da etapa 3, com relação, aprovação e restrições), para as Tasks 4 a 11:

```
module shop

entity Cart "Um carrinho." {
  states open | closed
  contains Line

  rule fechado-tem-itens "Um carrinho só fecha com ao menos uma linha."
    example given "um carrinho vazio" when "ele é fechado" then "o fechamento é rejeitado"

  static open(id: string): Cart "Abre um carrinho."
  close() "Fecha o carrinho." {
    open -> closed
    emits CartClosed
  }
}

entity Line "Uma linha do carrinho." {
  states active
}

value Money "Um valor." {
  amount: number min 0 "Valor em reais"
  note?: string
}

event CartClosed of Cart "Fechado." {
  items: Money[]
}

usecase close_cart "Fecha um carrinho." {
  when "Quando o cliente termina."
  input {
    cart_id: string min 1 "Id do carrinho"
    items: Money[] min 1
  }
  output {
    status: string values "closed"
  }
  uses Cart.close
  emits CartClosed
}

operator cart-operator "Opera carrinhos." {
  instructions "Feche carrinhos."
  can close_cart
  approval close_cart
}
```

Sem as restrições (`min …`, `values …` e as descrições dos campos), este texto passa no `checkLang` em `cc7fecd` (conferido por mim: `entity:Cart` com `contains` `["entity:Line"]` e a regra `invariant:Cart/fechado-tem-itens` com `on: null`). Com as restrições, a Task 4 confere.

`orders.agentic` depois da Task 14, só os blocos que mudam (o resto igual):

```
value OrderItemInput "Item informado ao criar um pedido." {
  sku: string min 1 "Código do produto"
  quantity: number integer min 1 "Quantidade"
  unit_price: number min 0 "Preço unitário em reais"
}

usecase create_order "…" {
  …
  input {
    order_id: string min 1 "Id do novo pedido"
    customer_id: string min 1 "Id do cliente"
    items: OrderItemInput[] min 1 "Itens do pedido"
  }
  output {
    order_id: string
    status: string values "pending"
    total: number
  }
  …
}
```

`confirm_order`: entrada `order_id: string min 1 "<descrição de confirm-order.ts:9>"`, saída `status: string values "confirmed"`. `cancel_order`: entrada `order_id: string min 1 "<descrição de cancel-order.ts:9>"` e `reason: string min 1 "<descrição de cancel-order.ts:12>"`, saída `status: string values "cancelled"`. As descrições entre `<>` são copiadas do `.describe(…)` atual dessas linhas, sem mudar uma letra; campo sem `.describe` hoje fica sem descrição.

## Apêndice D: textos das instruções (fatia F)

`skills/agentic-ddd/SKILL.md`, depois da linha 6, acrescentar:

```md
In a module that declares `text` in `agentic.config.ts`, the `.agentic` file is the source of the specification: change the rule in the text, run `bun run agentic generate`, then `bun run agentic compile --draft-change <slug>`. Never edit a framework decorator, a schema constant or a declared signature by hand there: `compile` fails with `lang.drift`, and the next `generate` rewrites it.
```

`references/executor.md` e `references/executor-domain.md`, no fim da lista de limites, e o núcleo `application` de `briefs.ts:62`, no fim:

```md
- In a text module, change only bodies, hand-written members and tests; framework decorators, schema constants, declared signatures, props interfaces and the operator class are generated from the `.agentic` file, which you never edit.
```

`references/manager.md`, depois da linha 14:

```md
- In a text module, a rule change starts in the `.agentic` file: edit it, run `generate`, then draft the proposal with `compile --draft-change`.
```

`references/reviewer.md`, depois da linha 10:

```md
- In a text module, a diff that edits a generated region without the matching `.agentic` change, or that removes `text` from a module in `agentic.config.ts`, is a finding.
```

`src/compiler/rules.ts`, núcleo `generated`, quando `textModules` é `true`: "- Generated (do not edit): `{{devSkills}}`, `{{runtimeSkills}}`, the skill mirrors and this block. In a module with `text`, change the `.agentic` file and run `bun run agentic generate`; elsewhere change the decorated code; then run `bun run agentic compile`. CI runs `bun run agentic compile --check`."

`authoring.md`: as linhas `:5`, `:11-16` e `:41` ganham, cada uma, a frase "(in a text module, through the `.agentic` file and `generate`)" no fim.
