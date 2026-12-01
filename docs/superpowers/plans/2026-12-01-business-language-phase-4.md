> Situação: plano proposto em 2026-12-01, à espera de o Fable fechar as decisões abertas (seção "Decisões abertas"). Nenhum código desta etapa foi escrito. A execução começa depois que a etapa 3 (#215) tiver as três PRs abertas.

# Plano: linguagem de negócio, etapa 4 (decorators e esqueletos gerados a partir do texto)

## Contexto

Até a etapa 3, o texto `.agentic` de um módulo é lido, validado e vira IR, grafo, ondas, pacotes e briefs, mas não escreve código. Os decorators continuam a fonte da verdade ([ADR-0007](../../adr/ADR-0007.md) D11; [ADR-0009](../../adr/ADR-0009.md) D1 diz que isso vale "até a geração existir").

A etapa 4 cria essa geração. A partir dela, num módulo que declara o seu texto, o texto é a fonte: os decorators e os esqueletos (corpos `notImplemented()`) saem dele, e o CI falha quando alguém edita um decorator à mão e ele deixa de dizer o que o texto diz.

Três coisas impedem isso hoje (detalhe em "Levantamento"):

1. **O gerador só cria.** `renderDelta` escreve arquivos novos e `splice` só insere. Nenhum dos dois troca um decorator que já existe, apaga uma declaração ou muda um nome. O Delta recusa nome que já existe ("removing or renaming existing items is not supported").
2. **O texto não diz tudo o que o código diz.** Faltam as restrições de entrada dos casos de uso (`min(1)`, inteiro positivo, valores fixos de `status`, descrição por campo), e a ordem dos campos difere entre a IR do texto e o código gerado.
3. **Nada compara o texto com o código no CI.** `compile --check` compara arquivos gerados (skills, bloco do `AGENTS.md`, lock), não o texto. A única guarda é o teste `test/lang-orders.test.ts`, que compara só nome, tipo e obrigatoriedade de cada campo.

**Como a etapa 3 entrega o terreno.** Esta pilha nasce da branch da fatia C da etapa 3 (sub-issue #234). Dela vêm `src/compiler/lang/work.ts` (`textStatus`, `textWaves`, `textPacket`, `textBrief`), as opções `spec --graph | --next | --packet <item> | --brief <item>`, a expansão dos objetos de valor no esquema dos campos (`shapeOf`, `zodOf` com tetos, em `build-ir.ts`) e o [ADR-0011](../../adr/ADR-0011.md). O nome da branch da fatia C estará na PR aberta dela quando a execução começar; o gestor da execução o lê com `gh pr list` (Execução, passo 2).

## Termos usados neste plano

- **Fable**: quem decide (o orquestrador que lançou o gestor). Fecha as decisões abertas antes da execução. **Gestor**: o agente que escreveu este plano e coordena a execução. **Operário**: o subagente que implementa uma tarefa.
- **IR**: a representação intermediária do domínio (`src/contracts/ir.ts`). Nasce dos decorators (`buildIR`) e do texto (`langIR`, `src/compiler/lang/build-ir.ts`). **`irHash`**: sha256 da IR inteira, `source` incluído.
- **Delta**: o JSON de uma adição ao domínio (`src/compiler/delta/schema.ts`). É também o contrato da ferramenta `propose_change` do servidor MCP. O texto passa por ele para ser validado (`checkLang` devolve `{ delta, ir }`).
- **Proposta**: uma mudança de regra em `changes/NNNN-<slug>/proposal.md`; tem o próprio bloco `delta` (`added`, `modified`, `removed`), que não é o Delta acima. **Lock**: `.agentic/domain.lock.json`, a IR da última compilação aplicada.
- **Região gerada**: a parte de um arquivo `.ts` que o gerador escreve e reescreve (decisão D). **Corpo**: o que o operário escreve dentro de um método ou de `execute`.
- **Esqueleto**: a declaração gerada com o corpo `return notImplemented();`.
- **Volta completa** (round trip): gerar o código a partir do texto numa pasta temporária, compilar esse código com `analyzeProject` e conferir que a IR dos decorators gerados é igual à IR do texto, sem `source`. É a prova central desta etapa.
- **Módulo em texto**: um módulo do `agentic.config.ts` que declara o seu `.agentic` (decisão E). Os outros são **módulos em decorators**.
- **Fatia**: uma PR pequena com a própria sub-issue, filha da #216. **ub-mode**: testes primeiro, depois `crapper` (risco por função abaixo de 10), `dryer` (duplicação de 0,8 ou mais sai) e `mutator`, com o resultado na seção "ub-mode" da PR. **Ponytail**: a menor mudança que resolve tudo. **SDD**: `superpowers:subagent-driven-development`. **EGM**: os cinco revisores do plano.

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
| R8 | Pendências que a etapa 3 empurrou para cá | decisões E1 e H1 da etapa 3 (comentário na #215): "a etapa 4 pode acrescentar os campos dos dois lados"; "fica para a etapa 4, quando o brief do texto vira a entrada do executor"; plano da etapa 3, "Não objetivos": a skill "Volta a ser assunto na etapa 4"; Riscos: "Os núcleos de papel falam de 'body' e de '`source` coordinates' — Limite conhecido até a etapa 4." |
| R9 | Plano, ADR-0012, documentos na última fatia | goal desta etapa (Fable, 2026-12-01): ADR "`ADR-0012.md` (reservado)"; "A última fatia atualiza `docs/ROADMAP.md`, `README.md` e `CHANGELOG.md`." |

A #216 diz "Direction only" e não lista exclusões. As exclusões abaixo são minhas, cada uma com o motivo.

## Não objetivos

- Diferença entre duas versões do texto virar proposta de mudança: é a etapa 5 (#217). Aqui, depois de gerar, a proposta continua saindo de `compile --draft-change <slug>`, que já existe.
- Texto no servidor MCP e limites contra entrada de fora (etapa 6, #218). Suporte de editor.
- Gerar corpos, testes, infraestrutura (repositório, `orders.module.ts`, `elysia.ts`) ou adapters: o texto não os descreve.
- Restrições além de descrição, mínimo, máximo, inteiro e valores fixos (expressão regular, formato, regra entre campos): ficam no corpo ou numa regra (`rule`), como a "ao menos um item" já fica.
- Campos no item do objeto de valor (a "E2" da etapa 3): ver decisão F.
- Tornar o texto obrigatório para todo módulo: ver decisão E.

## Levantamento

Lido em `cc7fecd` (`origin/main` de 2026-12-01) por quatro scouts (sonnet) e conferido por mim; as medições foram feitas por mim, em memória, com um script fora do repositório (`renderDelta` e `analyzeProject` sobre `examples/orders`). A fatia C da etapa 3 reescreve partes de `build-ir.ts`: os números de linha desse arquivo serão conferidos de novo antes da Task 1 (Execução, passo 3).

### O que o gerador atual já gera

| Peça | Onde | O que faz |
|---|---|---|
| Entrada | `src/compiler/delta/render.ts:731` (`renderDelta`) | valida o Delta (`validateDelta`) e chama o `Renderer` |
| Entidade | `render.ts:492` | `@AgentEntity({ description, states })`, `@Invariant`, `extends AggregateRoot<string>`; métodos com `@AgentMethod({ description, transition, emits })` e corpo `return notImplemented();` (`:585`) |
| Objeto de valor | `render.ts:589` | interface `<Nome>Props` e classe `@AgentValueObject` que estende `ValueObject` |
| Porta | `render.ts:607` | `@AgentPort({ description, root, methods })` em classe abstrata |
| Eventos | `render.ts:641` | um arquivo por entidade dona, `@AgentEvent` com `z.object(...)` |
| Caso de uso | `render.ts:677` | constantes `<nome>Input`/`<nome>Output` em zod, `@AgentUseCase({ name, description, whenToUse, whenNotToUse, input, output, uses, emits, ports })`, `execute` com `notImplemented()` |
| Adições a arquivo existente | `render.ts:521` (entidade), `:704` (caso de uso) | viram `Fragment` para o `splice` |
| Esquema dos campos | `render.ts:163-178` (`zodOf`, `zodObject`) | só primitivos, `z.array`, `.optional()`, `z.unknown()` para tipo nomeado, `z.iso.datetime()`; **ordena os campos por nome** (`:176`) |
| Inserção | `src/compiler/delta/splice.ts:71` | AST do `typescript`, edições por posição; **só insere**: imports (`:316`), decorators (`:478`), membros (`:521`), elementos de `uses`/`emits` (`:539`), blocos no fim do arquivo (`:119`) |
| Caminho até o disco | `src/compiler/bundle/index.ts:337` (`renderOnBase`), `:380` (`writeRendered`), `:360` (`extendFile` chama `splice`) | usado por `apply` (`bundle/apply.ts:628`) e pelo MCP (`src/mcp/index.ts:151`); `checkLang` só é chamado por `src/cli/commands/spec.ts:32` |

Medido: `renderDelta(checkLang(orders.agentic).delta)` sem base gera 8 arquivos (`application/{cancel,confirm,create}-order.ts`, `domain/{create-order-props,order-item-input,order-item,order.events,order}.ts`). Não gera o operator. O esquema de `items` sai `z.array(z.unknown())`.

### O que falta para gerar decorators e esqueletos a partir do texto

1. **Operator e relações.** O Delta não tem `@Operator` nem `contains`/`references`; o texto os guarda em `extras` (`src/compiler/lang/parse.ts:16-18`), que só vão para a IR (`build-ir.ts:144`, `:239-254`). `@Operator` recebe classes (`useCases`, `requiresApproval`; `src/decorators/application.ts:41-49`); as relações são `contains: () => [X]` em `@AgentEntity` (`src/decorators/domain.ts:8-9`).
2. **Objeto de valor no esquema.** O render escreve `z.unknown()` (`render.ts:165`); a IR do texto, desde a etapa 3, expande o objeto de valor por extenso com tetos. Sem mudar o render, o código gerado não tem a forma que o texto tem.
3. **Restrições e descrição por campo.** O Delta tem só `{ name, type }` por campo (`schema.ts:50`); o render não escreve `min`, `int` nem `describe`.
4. **Ordem.** `fieldsSchema` (`build-ir.ts:67-82`) segue a ordem do texto; `zodObject` ordena por nome. `stableStringify` ordena chaves, nunca listas (`src/contracts/canonical.ts:4`, `:8`), então `required` em ordem diferente muda o `irHash`. Medido em `orders`: hoje o `required` dos decorators escritos à mão segue a ordem do texto (`["order_id","customer_id","items"]` nos dois lados); o código gerado pelo render sairia `["customer_id","items","order_id"]`.
5. **Módulo que já tem código.** Medido: com a IR dos decorators como base, `renderDelta` recusa 7 nomes (`delta.name-collision` em `Order`, nos três eventos e nos três casos de uso); sem base, recusa 5 caminhos (`delta.path-collision`). Gerar sobre código existente exige trocar decorators no lugar, guardando os corpos.

### O que impede remover e renomear

| Camada | Onde |
|---|---|
| Esquema do Delta | `schema.ts:85`: "Removing or renaming is not supported."; nenhuma operação para isso em `deltaSchema` (`:83-161`) |
| Validação | `claimClass` (`schema.ts:500-505`), `claim` (`:484-489`), `additionTarget` (`:924`), `alreadyListed` (`:938`) |
| Inserção | `splice.ts` só insere e recusa duplicado (`:137`, `:278`, `:488`, `:502`) |

Onde os ids moram (o alcance de remover ou renomear): o lock guarda a IR inteira e `changes[].items` (`.agentic/domain.lock.json`); `additions` do lock (`src/compiler/lock.ts:16`) guarda ids de método e evento; `uses: ['method:…']` é texto (`examples/orders/application/cancel-order.ts:30`); `useCases`/`requiresApproval` do operator são classes; `covers([...])` nos testes (`examples/orders/test/*.test.ts`); propostas arquivadas (`changes/archive/0001-estado-inicial`, `0002-cancelamento-exige-motivo`), imutáveis pelo hash (`src/compiler/changes/reconcile.ts:129`).

O que já falha alto quando um id some: teste que cobre id inexistente (`verify.covers-unknown`, `src/compiler/verify/gates.ts:225-231`); proposta aberta que cita id inexistente (`proposal.covers-unknown`, `reconcile.ts:184`); mudança no código sem proposta (`compile.change-without-proposal`, `reconcile.ts:251`) ou proposta que não casa (`proposal.delta-mismatch`, `:257`). O que ignora em silêncio: `additions` do lock (`stillInIr`, `item-spec.ts:89`) e propostas arquivadas.

Consequência: **todo uso do gerador que muda a IR do código pede uma proposta**, como qualquer mudança à mão hoje. O fluxo continua o mesmo: gerar, `compile --draft-change <slug>`, preencher o motivo, implementar, `verify`.

### Onde `compile --check` e o CI travam divergência hoje

- `compile --check` (`src/cli/commands/compile.ts:18-24`, `src/compiler/compile.ts:214-244`) compara cada arquivo gerado com o disco (`checkOutputs`, `src/compiler/write.ts:364`), o texto do lock, o lint e as propostas pendentes. Saída 1 com `formatCoded(driftProblem(item))` e "run `bun run agentic compile` and commit the generated files" (`commands/compile.ts:41-52`). **O `.agentic` não é entrada do `compile`.**
- `.github/workflows/ci.yml`: o job `ci` (Ubuntu e `ci-windows`) roda `typecheck`, `lint`, `bun test --path-ignore-patterns='test/evals-*'` (`:43`), `verify 0001` (`:46-51`), `build`, `test:package`, `compile --check` (`:55`), `skills:install --check` (`:56`); o job `evals` (`:58-76`) roda `bun test test/evals-`.
- `test/lang-orders.test.ts:42-59` compara a IR do texto com a dos decorators depois de `normalize` (`:27`): tira `source` e `valueObjects` e reduz cada esquema a `[nome, tipo]` ordenado (`schemaShape`, `:16`), com `integer` contado como `number`. Restrição nenhuma é comparada.

### O que em `examples/orders` é escrito à mão

| Parte | Onde | Com o texto como fonte |
|---|---|---|
| Decorators de entidade, método, regra, evento, caso de uso, operator | `domain/order.ts:19-108`, `domain/order.events.ts:11-27`, `application/*-order.ts`, `operators/order.operator.ts:6` | gerados |
| Esquemas zod dos casos de uso, com restrições | `create-order.ts:13-31` (`min(1)` em `order_id`, `customer_id`, `sku`, `items`; `int().positive()` em `quantity`; `nonnegative()` em `unit_price`; `z.literal('pending')`; `describe` em cada campo), `cancel-order.ts:9-17`, `confirm-order.ts:9-13` | gerados; **somem** sem a decisão A |
| Interfaces `OrderItem`, `CreateOrderProps` | `domain/order.ts:7`, `:13` | viram objetos de valor gerados (classe `ValueObject`), e os corpos que os montam mudam (decisão H) |
| `OrderItemInput` | não existe como tipo; é o `z.object` dentro de `items` (`create-order.ts:17`) | vira objeto de valor gerado |
| Interfaces de payload dos eventos | `order.events.ts:5` (`OrderCreatedPayload`) | gerado (o render já escreve o tipo do payload) |
| Corpos, getters, `#ensureStatus`, construtor privado | `order.ts:36-127` | à mão, preservados |
| `execute` e construtor com o repositório | `application/*-order.ts` | à mão, preservados |
| `load-order.ts`, `domain/order.repository.ts` (só `type`, sem `@AgentPort`), `infrastructure/`, `orders.module.ts`, `elysia.ts`, testes | — | à mão, fora do gerador |
| Exemplos das regras (`given`/`when`/`then`) | só no texto (`orders.agentic:19`, `:22`, `:37`) | sem decorator; vão ao brief (decisão F) |

Textos que dizem que os decorators são a fonte e precisam mudar: `skills/agentic-ddd/SKILL.md:6`, `:19`, `:21`; `references/executor.md:7-10`; `references/executor-domain.md:7-8`; `references/authoring.md:5`, `:11-16`, `:41`; `references/manager.md:9`, `:14`; `references/reviewer.md:10`; o modelo do bloco do `AGENTS.md` em `src/compiler/rules.ts:73` ("Change the decorated code and run …"), presente nos snapshots `src/compiler/rules.test.ts:65`, `src/compiler/__snapshots__/render-all.test.ts.snap:28`, `:56`, `output-unchanged.test.ts.snap:30`, `:1131`; `ROLE_CORES` em `src/compiler/briefs.ts:58` (o núcleo `domain` lê `executor-domain.md`, `:42`; `reviewer.md`, `:50`), presos pelo snapshot de `test/agent-briefs.test.ts:78`.

## Decisões abertas (o Fable fecha antes da execução)

Resposta esperada: uma letra por decisão (por exemplo, "A1 B1 C1 D1 E1 F1 G1 H1"), ou "aceito as recomendações". Para cada uma: as opções, o que muda para (a) quem escreve o domínio em texto e (b) um modelo menor que implementa a partir do pacote, o custo de desfazer e a minha recomendação. As tarefas seguem as recomendações; cada decisão diz o que muda se a escolha for outra. O texto do ADR para as recomendações está no Apêndice A.

### A. Restrições de entrada (R6)

| Opção | (a) Quem escreve o texto | (b) Modelo menor | Trava do CI | Desfazer |
|---|---|---|---|---|
| **A1. A linguagem ganha um conjunto pequeno**: descrição do campo, `min`, `max`, `integer`, `values` (valores fixos). Vão para o Delta como chaves opcionais do campo e para a IR pelo mesmo mapeamento do gerador | escreve `quantity: number integer min 1 "Quantidade"` | vê as restrições no pacote do texto; o `specHash` do texto pode igualar o do código também nos casos de uso e no operator (a promessa da etapa 3, decisão G1 de lá) | compara a IR inteira: restrição editada à mão é pega | médio: as palavras novas viram parte da linguagem; tirar depois quebra textos escritos |
| A2. O gerador escreve só nome, tipo e opcional; restrições ficam à mão, fora da região gerada | não escreve restrição | o pacote do texto nunca tem as restrições; o `specHash` dos casos de uso nunca coincide; o `verify` impresso no pacote do texto recusa esses itens | precisa comparar só a forma (`schemaShape`), então restrição mudada à mão passa sem aviso; e a região gerada precisa saber onde termina a parte "à mão" dentro de uma cadeia zod | baixo agora, alto depois: cada esquema ganha duas partes |
| A3. Só a descrição do campo entra na linguagem | escreve a descrição | vê a descrição, não as restrições | como A2 para as restrições | como A1, menor |

Forma de A1 (o operário não inventa nada além disto):

```
order_id: string min 1 "Id do novo pedido"
quantity: number integer min 1 "Quantidade"
unit_price: number min 0 "Preço unitário em reais"
items: OrderItemInput[] min 1 "Itens do pedido"
status: string values "pending" "Situação"
status: string values "pending" | "confirmed"
note?: string max 200
```

- Ordem fixa depois do tipo: `integer`, `min N`, `max N`, `values "a" | "b"`, descrição entre aspas; cada um opcional. Palavras em português: `inteiro`, `mín`/`min`, `máx`/`max`, `valores`. `N` é inteiro não negativo.
- Significado e zod gerado: em `string`, `min`/`max` são o tamanho (`.min(N)`, `.max(N)`); em `number`, o valor (`.min(N)`, `.max(N)`), e `integer` é `.int()`; em lista (`T[]`), o número de itens (`z.array(…).min(N)`); `values` só em `string`, sempre `z.enum([...])` (um valor também); descrição é `.describe("…")`, por último antes de `.optional()`.
- Recusas (mensagem pela tabela da etapa 2, em inglês e português): `integer` fora de `number`; `values` fora de `string`; `min` maior que `max`; restrição em tipo nomeado (`OrderItem`) ou `boolean`/`timestamp`; valor repetido em `values`.
- No Delta: o campo passa a `{ name, type, description?, min?, max?, integer?, values? }`. É contrato do MCP: agentes passam a poder propor essas chaves, e o render as escreve. Chaves opcionais, então um Delta antigo continua válido.
- O `orders` muda de `int().positive()` para `integer min 1` e de `z.literal('pending')` para `values "pending"`: o significado é o mesmo, o JSON Schema muda (`minimum: 1` em vez de `exclusiveMinimum: 0`; `enum` em vez de `const`). Como o código passa a ser gerado, os dois lados saem iguais.

**Recomendo A1.** É a única opção em que a trava pega restrição editada à mão e em que o pacote do texto leva ao modelo menor tudo o que o código valida. A2: some a Task 3 e a Task 4, a trava usa a forma reduzida de `test/lang-orders.test.ts`, e a decisão D precisa de marcas dentro do esquema. A3: a Task 4 só aceita a descrição.

### B. Ordem dos campos e do `required` (R7)

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **B1. A IR do texto ordena os campos por nome**, em todo nível (antes de montar o `z.object`, em `shapeOf`/`fieldsSchema`) | nada muda no texto; o código gerado lista os campos em ordem alfabética, como o render já faz | o pacote mostra os campos em ordem alfabética | baixo: muda só a IR do texto, que nenhum lock guarda |
| B2. O render deixa de ordenar e segue a ordem do texto | o código gerado segue a ordem em que ele escreveu | o pacote segue a ordem do texto | médio: muda a saída do render para todo Delta do MCP e dos bundles e os snapshots de `render.test.ts` |
| B3. Ordenar só na comparação da trava | — | o `specHash` do texto e o do código diferem sempre que a ordem difere | baixo, mas a promessa da etapa 3 de `specHash` igual quebra |

**Recomendo B1**, como o comentário 2 sugere ("Sort the fields (in `fieldsSchema` …)"). Uma linha no `build-ir.ts`. B2: a Task 2 passa para `render.ts` e atualiza os snapshots do render.

### C. Remover e renomear (R5)

Três perguntas: como o texto expressa, onde a operação mora, e o que acontece com corpos e testes.

Como expressa:

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **C1. Remover é inferido**: item que está no código e não está no texto sai. **Renomear é uma opção de um uso só** do comando: `generate --rename method:Order.cancel=method:Order.void` | apaga do texto o que não quer mais; para renomear, troca o nome no texto e passa a opção uma vez | recebe código já renomeado, com o corpo guardado | baixo: opção de CLI |
| C2. Renomear marcado no texto (`entity Pedido was Order`, `era`) | escreve e depois apaga a marca (ou ela fica sem efeito) | igual | médio: palavra nova da linguagem, que fica velha depois de usada |
| C3. Inferir renomear pela forma (um item sumiu e outro igual apareceu) | nada a fazer | pode receber um corpo no item errado | — (descartada: adivinha) |

Sem C2 nem C3, renomear sem a opção vira remover e criar: o corpo do nome antigo some (ou é recusado, abaixo).

Onde mora:

| Opção | O que muda |
|---|---|
| **C-a. No gerador do texto**, fora do Delta | o Delta e o MCP não mudam; o `splice` ganha trocar, apagar e renomear; a etapa 5 decide se propostas vindas do texto precisam disso no Delta |
| C-b. No Delta (`removals`, `renames`) | o MCP passa a aceitar remover e renomear em `propose_change`, e o bundle passa a apagar código; ADR-0010 D1 recusou ampliar esse contrato sem pedido |

Corpos e testes:

- Item removido com corpo ainda `notImplemented()` (esqueleto): sai sem pergunta.
- Item removido com corpo escrito: o gerador **recusa** (código novo `lang.remove-implemented`, saída 1, lista os ids) e não escreve nada, a menos que o comando receba `--allow-remove`. Com a opção, a declaração sai com o corpo.
- Renomear guarda o corpo, troca o nome da classe ou do método e regenera os decorators de quem o cita (operator, `uses`, `emits`, que são regiões geradas). O nome do arquivo não muda.
- Testes e código à mão (corpos, `load-order.ts`, testes com `covers`) **não são editados**. O gerador imprime, depois de escrever, cada arquivo e linha que ainda cita o id antigo (busca do id e do nome nos `.ts` do módulo e dos testes). O que sobrar falha alto: `verify.covers-unknown` e o `typecheck`.
- Em toda mudança da IR do código, o comando lembra: "run `bun run agentic compile --draft-change <slug>`".

**Recomendo C1 + C-a**, com a recusa e `--allow-remove`. C2: a Task 4 ganha a palavra e a Task 11 lê a marca do texto em vez da opção. C-b: a Task 10 e a Task 11 passam pelo `schema.ts`, e entra uma tarefa de segurança para o MCP e o `apply`.

### D. Fronteira entre gerado e escrito à mão num `.ts`, e como a trava detecta divergência

| Opção | (a) | (b) | Falso alarme | Desfazer |
|---|---|---|---|---|
| **D1. Regiões por estrutura, trava pela IR.** O gerador é dono de: cada chamada de decorator do framework (`@AgentEntity`, `@AgentMethod`, `@Invariant`, `@AgentValueObject`, `@AgentEvent`, `@AgentPort`, `@AgentUseCase`, `@Operator`) com os argumentos; as constantes de esquema (`<nome>Input`, `<nome>Output`); a assinatura dos métodos declarados (nome, `static`, parâmetros, retorno); a classe e a interface `<Nome>Props` de cada objeto de valor; a interface do payload de cada evento; o arquivo do operator. O resto é à mão. A trava compara a IR do texto com a IR dos decorators daquele módulo, sem `source` | nada a marcar | o brief diz o que pode mudar (Task 13) | nenhum por formatação, corpo ou import: a comparação é semântica | baixo: o código continua TypeScript comum |
| D2. Marcas de comentário (`// agentic:generated begin/end`) e comparação byte a byte | vê as marcas | idem | formatador (`prettier`) mexendo dentro da marca dispara; decorator e corpo se misturam na mesma classe, então as marcas ficam dentro da classe | médio: marcas espalhadas por todos os arquivos |
| D3. Arquivo separado: o gerador escreve `*.generated.ts` com classes base decoradas e o código à mão estende | abre dois arquivos por item | idem | nenhum | alto: o registro dos decorators, o runtime e o `implementation()` leem a classe decorada; muda o framework |

Na D1, a trava (`compile` e `compile --check`) roda só em módulo em texto (decisão E): monta a IR do texto, filtra a IR dos decorators para o módulo, tira `source` dos dois lados e `adapters` do lado do código (o texto não declara adapters) e compara com `stableStringify`. Diferente: código novo `lang.drift`, saída 1, com a lista dos ids de item cujo `specHash` difere ou que só existem de um lado, e a frase "run `bun run agentic generate`". O `compile` normal também falha com `lang.drift` (não escreve skills de um domínio divergente).

Limite da D1: o que a IR não guarda não é travado. A IR não guarda os parâmetros dos métodos, então uma assinatura editada à mão não dispara a trava (o `typecheck` pega o uso errado). Tudo o que está nos decorators está na IR.

**Recomendo D1.** D2: a Task 8 troca a busca por estrutura por marcas e a Task 7 compara bytes. D3: replanejar.

### E. Migração de `examples/orders` e ADR-0007 D11 (R4)

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **E1. Por módulo.** O módulo declara o texto no `agentic.config.ts` (`modules: [{ name, path, text: 'orders.agentic' }]`, caminho relativo à pasta do módulo e preso a ela). Módulo com `text`: o texto é a fonte, a trava vale. Módulo sem `text`: os decorators continuam a fonte. `orders` migra nesta etapa. ADR-0012 registra que D11 deixa de valer como "única fonte" e passa a valer só para módulos sem texto | escolhe, por módulo, quando migrar | nada muda entre os dois tipos de módulo | baixo: tirar `text` volta o módulo aos decorators |
| E2. Todo módulo precisa de texto | todo projeto escreve `.agentic` antes de atualizar | — | alto: quebra todo projeto em decorators, inclusive os "spec repositories" de D11 |
| E3. Achar o texto por convenção (o `.agentic` na pasta do módulo), sem chave no config | não declara nada | — | médio: um rascunho de texto na pasta liga a trava sem querer |

A frase da #216, "ADR-0007 D11 stops holding", se cumpre nas três: D11 diz "Decorated TypeScript stays the **only** source of truth"; em E1 isso deixa de ser verdade para todo projeto, porque um módulo pode ter o texto como fonte. A parte "módulo sem texto continua em decorators" é escolha minha, para não quebrar quem não migrou.

Migração do `orders` (fatia G): acrescentar `text`, escrever as restrições no `orders.agentic` (decisão A), rodar `generate`, ajustar os corpos que montam objetos de valor (decisão H), abrir a proposta `0003` pelo `compile --draft-change` (os três objetos de valor e os esquemas mudam a IR do código), trocar a prova da etapa 3 que fixa `specHash` diferente nos casos de uso e no operator por "igual" (`test/lang-orders.test.ts`).

**Recomendo E1.** E2: a Task 7 recusa módulo sem `text`, e o ADR muda. E3: a Task 6 troca a chave pela busca.

### F. Pendências da etapa 3 (R8)

| Pendência | Opções | Recomendação |
|---|---|---|
| F-campos. Campos no item do objeto de valor (E2 da etapa 3) | **F-campos-1. Fora.** O objeto de valor da IR continua sem campos; os campos aparecem por extenso em quem o usa. F-campos-2. `IRValueObject` ganha `schema` dos dois lados (decorators e texto) | **Fora.** F-campos-2 muda a IR dos decorators, o lock de todo projeto e o `specHash` de todo item que cita um objeto de valor (`item-spec.ts:146-153`), sem pedido além da nota da etapa 3; o modelo menor já vê os campos no lugar em que são usados |
| F-exemplos. Exemplos das regras no brief (H2 da etapa 3) | **F-exemplos-1. Sim**, no brief do texto, fora do `specHash` (`BriefInput.extras`, que já existe). F-exemplos-2. Não | **Sim**: agora o brief do texto é a entrada do executor; o custo é uma seção de texto |
| F-skill. Skill `skills/agentic-ddd`, modelo do bloco do `AGENTS.md` e núcleos de papel | **F-skill-1. Atualizar** para dizer: num módulo em texto, a regra muda no `.agentic` e no `generate`; o executor muda só corpos e testes. F-skill-2. Deixar | **Atualizar** (fatia F). Muda os snapshots listados no Levantamento; o texto novo está no Apêndice D |

### G. O comando que gera

| Opção | (a) | (b) |
|---|---|---|
| **G1. Comando novo `agentic-ddd generate [--module <nome>] [--rename <id>=<id>]… [--allow-remove] [--config <arquivo>]`**: lê o config, e para cada módulo em texto escreve o código | um comando para lembrar | — |
| G2. O `compile` gera o código antes de compilar | nada novo para lembrar | o `compile` passa a reescrever código do domínio, o que hoje nunca faz; uma edição à mão some sem aviso em vez de falhar na trava |
| G3. `spec <arquivo> --write` | segue a etapa 3 | o `spec` passa a carregar o config e o código, o oposto da decisão D1 da etapa 3 |

**Recomendo G1.** O `generate` precisa do config (convenções de pasta, caminho do módulo) e da IR do código (o que já existe). G2 ou G3: muda o comando nas Tasks 6, 9, 10 e 11; as funções não mudam.

### H. Objeto de valor no código gerado (revelada pelo levantamento)

| Opção | (a) | (b) | Desfazer |
|---|---|---|---|
| **H1. Como o render já faz**: classe `@AgentValueObject` que estende `ValueObject<<Nome>Props>`, mais a interface `<Nome>Props`. No esquema zod de quem usa o objeto de valor, os campos por extenso, pela mesma expansão da IR do texto | — | os corpos que hoje montam objetos literais passam a criar a classe; no `orders`, `Order.create` e `CreateOrder.execute` mudam | baixo |
| H2. Objeto de valor gerado como `interface` simples, sem decorator | — | corpos não mudam | alto: sem decorator, a IR dos decorators não tem o objeto de valor e a trava precisa ignorar `valueObjects` (como o teste de hoje faz), deixando objeto de valor sem trava |

**Recomendo H1.** A expansão no esquema usa uma função compartilhada entre a IR do texto e o render (Task 5): os dois lados decidem a expansão (ciclo, 5 abertos, 100 campos) do mesmo jeito, por construção.

## Decisões que tomei sem pedido por trás (para vetar)

1. Códigos de erro novos: `lang.drift`, `lang.remove-implemented`, `lang.rename-invalid` (id antigo inexistente, novo já existente, ou tipos diferentes), `lang.text-outside-module` (o `text` do config sai da pasta do módulo), `delta.constraint-invalid` (recusas da decisão A, no Delta, com frase de negócio no texto). Mensagens de comando em inglês; as da linguagem pela tabela da etapa 2.
2. `generate` escreve só dentro da pasta do módulo, nunca em `test/` nem em `changes/`.
3. O nome do arquivo não muda ao renomear; o arquivo de um item removido é apagado só quando ficou sem nenhuma declaração e sem código à mão (só imports).
4. Palavras novas: `integer`/`inteiro`, `min`/`mín`, `max`/`máx`, `values`/`valores`.
5. `generate` sem módulo em texto no config: sai 2 com "no module declares `text`".
6. As restrições de A1 são as cinco do `orders` e nada mais (Não objetivos).
7. A trava roda também no `compile` normal (decisão D), não só no `--check`.

## Fatias (uma PR e uma sub-issue cada)

| Fatia | Entrega | Requisitos | Tarefas | Depende de | Sub-issue |
|---|---|---|---|---|---|
| A | Ordem dos campos e restrições de entrada no texto; ADR-0012 | R6, R7, R9 | 1, 2, 3, 4 | fatia C da etapa 3 (#234) | #237 |
| B | Esqueleto de um módulo novo gerado do texto (`generate`, `text` no config, operator e relações no render) | R1, R2 | 5, 6 | A | #238 |
| C | Trava de divergência no `compile` | R3, R4 | 7 | B | #239 |
| D | Gerar sobre módulo que já tem código: trocar decorators no lugar e acrescentar, guardando corpos | R1, R2 | 8, 9 | C | #240 |
| E | Remover e renomear | R5 | 10, 11 | D | #241 |
| F | Instruções dos agentes para módulo em texto: skill, bloco do `AGENTS.md`, núcleos de papel, exemplos no brief | R8 | 12, 13 | E | #242 |
| G | `orders` com o texto como fonte; documentos da etapa | R4, R6, R9 | 14, 15 | F | #243 |

Motivo dos cortes: regra de PR pequena com um assunto e uma sub-issue (CLAUDE.md global, "Trabalho em stack"). A ordem segue a dependência: gerar um módulo novo (B) precisa das restrições e da ordem (A) para a volta completa fechar; a trava (C) usa a volta completa de B como prova de que não dá falso alarme; gerar sobre código existente (D) é o que a trava manda rodar; remover e renomear (E) são casos de D; as instruções (F) descrevem o fluxo pronto; a migração do `orders` (G) liga a trava no próprio repositório e só pode vir quando tudo o que o `orders` precisa existe. Os documentos (`docs/ROADMAP.md`, `README.md`, `CHANGELOG.md`) só mudam na G (regra do gestor). A pilha é linear porque cada fatia muda os mesmos arquivos da anterior (`generate`, `splice`); o CI roda em toda PR.

Cada fatia passa o CI sozinha: até a G, nenhum módulo do repositório declara `text`, então a trava não roda no `orders`; as fatias B a E provam tudo em projetos temporários.

## Plano técnico

### O que já existe e é reaproveitado

- `checkLang` (`src/compiler/lang/check.ts:92`), `langIR` e a expansão da etapa 3 (`build-ir.ts`), `textPacket`/`textBrief` (`src/compiler/lang/work.ts`, etapa 3).
- `renderDelta` e o `Renderer` (`src/compiler/delta/render.ts`), `literal` (`:63`, a única porta de texto do cliente para o código), `splice` (`src/compiler/delta/splice.ts:71`) e o padrão de edição por posição.
- `analyzeProject` (`src/compiler/compile.ts:67`), `loadConfig` (`src/compiler/config.ts`), `compile` e `driftProblem`/`formatCoded` (`src/cli/commands/compile.ts:41-52`), `AgenticError` e `ERROR_CODES` (`src/contracts/codes.ts`), `stableStringify`, `itemSpecification`/`specHash` (`src/compiler/item-spec.ts`), `workItems` (`src/compiler/graph.ts:31`).
- `implementation(ir, registry)` (`src/compiler/implementation.ts:9`) para saber se um corpo ainda é `notImplemented()` (decisão C).
- `compile --draft-change` para a proposta depois de gerar.

### Desenho

```
agentic.config.ts  modules[i].text = 'orders.agentic'
        │
        ▼
 checkLang(texto) ──► { delta, ir: IR do texto }           analyzeProject ──► IR dos decorators
        │                                                         │
        ├── generate ──► plano de edições por item (Task 9):      │
        │     só no texto  → arquivo novo (render) ou Fragment    │
        │     nos dois     → trocar regiões geradas (Task 8)      │
        │     só no código → remover (Task 10)                    │
        │     --rename     → renomear antes de tudo (Task 11)     │
        │                                                         │
        └── compile / compile --check ── trava (Task 7) ◄─────────┘
              IR do texto (sem source) == IR do módulo (sem source, sem adapters)?
```

### Arquivos novos

- `src/compiler/lang/fields.ts` (Task 5): a árvore de campos compartilhada. `fieldTree(fields, values)` devolve, para cada campo, tipo, restrições e, para objeto de valor, os campos expandidos (ou "qualquer valor" no teto), em ordem de nome. `build-ir.ts` monta o zod a partir dela; `render.ts` imprime o código zod a partir dela. A expansão e os tetos da etapa 3 (`MAX_OPEN_VALUES`, `MAX_EXPANDED_FIELDS`) mudam de `build-ir.ts` para cá, sem mudar de valor.
- `src/compiler/lang/generate.ts` (Tasks 6, 9, 10, 11): `generateModule(input)` devolve `{ files: RenderedFile[]; edits: { path: string; content: string }[]; removed: string[]; mentions: { path: string; line: number; id: string }[] }` ou erros; não escreve em disco. Quem escreve é o comando.
- `src/compiler/lang/drift.ts` (Task 7): `textDrift(textIR, codeIR, moduleName): string[]` (ids divergentes, vazio quando igual).
- `src/cli/commands/generate.ts` e o teste (Task 6).

### Mudanças no `splice` (Tasks 8, 10, 11)

`Fragment` ganha três tipos de edição, todos pela AST, por posição, como os de hoje:

- `replace`: troca o texto de uma chamada de decorator do framework (achada pelo nome do decorator e pelo alvo: classe, ou classe e método), de uma constante de esquema (`export const <nome>Input = …`) ou da assinatura de um método, pelo texto novo; recusa (`delta.splice-anchor-missing`) se não achar exatamente um.
- `remove`: apaga a declaração (classe com os decorators, ou método com os decorators e o corpo).
- `rename`: troca o identificador da declaração (nome da classe ou do método) e as referências a ela no mesmo arquivo de geração; as outras referências são regiões geradas, refeitas pelo `replace`.

## Riscos

| Risco | Tratamento |
|---|---|
| O `replace` apaga código à mão escrito dentro de um decorator (um comentário entre argumentos) | Aceito e dito no brief: o argumento do decorator é região gerada (decisão D). Teste da Task 8 com comentário fora do decorator guardado |
| O gerador apaga um corpo escrito | Recusa sem `--allow-remove` (decisão C); teste da Task 10 |
| Divergência de expansão entre IR do texto e render | Uma função só (`fields.ts`); volta completa nas Tasks 5, 6 e 9 |
| Falso alarme da trava por `source`, ordem, adapters | `source` e `adapters` saem da comparação; ordem por B1; teste da Task 7 que reformata o arquivo e muda um corpo e não dispara |
| Remover ou renomear deixa testes e propostas citando o id velho | `generate` lista as menções; `verify.covers-unknown` e `proposal.covers-unknown` já falham alto; propostas arquivadas ficam com o id velho (são imutáveis) |
| Mudar o Delta (decisão A) muda o contrato do MCP | Chaves opcionais; teste de que um Delta sem elas valida igual; `render-valid.test.ts` cobre as novas |
| O snapshot do brief e do bloco do `AGENTS.md` mudam (fatia F) | Esperado; revisados como código (AGENTS.md); `review-benchmark` e `classScopeCore` conferidos na Task 12 |
| A migração do `orders` quebra `verify 0001` ou `compile --check` | A proposta `0003` sai de `compile --draft-change`; critério da Task 14 roda os dois |
| A etapa 3 muda depois deste plano (citações de `build-ir.ts`) | Execução, passo 3: conferir citações e os nomes `shapeOf`/`zodOf`/`MAX_*` na branch da fatia C antes da Task 1 |
| Sete PRs empilhadas | Cada uma passa o CI sozinha; merge de baixo para cima, só com pedido do usuário |

## Implementação

Caminhos relativos à raiz. Código, testes, mensagens e ADR em inglês; `README.md` e `docs/ROADMAP.md` em português; `CHANGELOG.md` em `## [Não lançado]`, itens em inglês.

Todo despacho leva: a tarefa; as seções citadas nela; "Termos"; "Regras que valem em toda tarefa de código"; as decisões A a H como o Fable as fechou; o número da sub-issue. Toda tarefa segue a ub-mode e o Ponytail.

### Regras que valem em toda tarefa de código

- Testes primeiro. Solução mínima; não redesenhar; divergência vai para a descrição da PR.
- Import de arquivo, nunca de pasta. Nada de `ts-pattern` em `src/`; `switch` com `default` que lança.
- Toda chave literal `then` num objeto leva, na linha de cima, `// eslint-disable-next-line unicorn/no-thenable`.
- Teste novo fica ao lado da fonte (`src/**`); nenhum arquivo novo em `test/` (se for inevitável, entra em `verify.test` do `agentic.config.ts`).
- Testes que precisam de projeto (volta completa, `generate`, trava) criam uma pasta temporária com `mkdtemp`, escrevem `agentic.config.ts`, o `.agentic` e (quando preciso) código, e apagam a pasta num `finally`; seguem o padrão dos testes de `compile` que já fazem isso (o operário acha um com `grep -rln mkdtemp src/compiler/*.test.ts`).
- Texto do cliente entra no código só por `literal` (render.ts:63).
- Tarefa de lote paralelo roda só os testes dos próprios arquivos; `typecheck`, `lint` e a suíte ficam com o gestor.

### Fatia A: ordem e restrições no texto

### Task 1: ADR-0012 e nota no ADR-0007

- Modelo: haiku (cópia do Apêndice A). Depende de: o Fable fechar as decisões.
- Origem: R4, R9.
- Arquivos: `docs/adr/ADR-0012.md` (criar), `docs/adr/ADR-0007.md` (alterar só a linha de status: acrescentar "D11 superseded by [ADR-0012](ADR-0012.md) for modules that declare a business language text").
- Formato do `ADR-0010.md`. Título `# ADR-0012 — Decorators generated from the business language`; Status `Accepted (decided on <data em que o Fable fechou>)`; Related: ADR-0007 D11, ADR-0009 D1, ADR-0010, ADR-0011, issue #216. Linhas D1 a D8 e Consequences do Apêndice A; decisão fechada diferente da recomendação troca a linha pela opção escolhida (texto na tabela da decisão).
- Critério: `grep -c '^| D' docs/adr/ADR-0012.md` dá 8; `grep -c ADR-0012 docs/adr/ADR-0007.md` dá 1.

### Task 2: IR do texto com campos em ordem de nome

- Modelo: sonnet. Depende de: nada.
- Origem: R7, decisão B.
- Arquivos: `src/compiler/lang/build-ir.ts`, `src/compiler/lang/build-ir.test.ts`.
- Ordenar os campos por nome (`localeCompare` não; comparação de string comum, como `cmp` de `render.ts`) antes de montar cada `z.object`, em todo nível da expansão.
- Casos: `input { b: string  a: number }` dá `required` `["a","b"]` e `Object.keys(properties)` `["a","b"]`; o mesmo dentro de um objeto de valor expandido; o teste `schemas: input is lenient, output is strict, optional leaves required` continua passando.
- Critério: `bun test src/compiler/lang test/lang-orders.test.ts` passa.

### Task 3: restrições no Delta, na IR e no render

- Modelo: sonnet. Depende de: Task 2.
- Origem: R6, decisão A.
- Seções: decisão A (forma e significado).
- Arquivos: `src/compiler/delta/schema.ts`, `schema.test.ts`, `src/compiler/delta/render.ts`, `render.test.ts`, `render-valid.test.ts`, `src/compiler/lang/build-ir.ts`, `build-ir.test.ts`, `src/contracts/codes.ts`.
- `field` (`schema.ts:50`) ganha `description?` (texto até `LIMITS` do texto de descrição), `min?`/`max?` (inteiro não negativo), `integer?` (`true`), `values?` (lista de 1 a 20 textos distintos, cada um com o limite de nome do Delta). Cada recusa da decisão A sai com o código novo `delta.constraint-invalid` (em `codes.ts`); a Task 4 dá a ele a frase de negócio da linguagem.
- `build-ir.ts` e `render.ts` aplicam a mesma cadeia, nesta ordem: tipo, `.int()`, `.min()`, `.max()`, `z.enum` no lugar de `z.string()` quando há `values`, `.describe()`, `.optional()`.
- Casos: Delta antigo sem as chaves valida e renderiza igual (snapshots de `render.test.ts` sem mudança); cada recusa; volta completa de um caso de uso com os cinco tipos de restrição: o render gera o arquivo numa pasta temporária, `analyzeProject` lê, e o `inputSchema` é igual (`toEqual`) ao da IR do texto do mesmo Delta.
- Critério: `bun test src/compiler/delta src/compiler/lang` passa.

### Task 4: palavras novas da linguagem

- Modelo: sonnet. Depende de: Task 3.
- Origem: R6, decisão A; decisão 4 de "Decisões que tomei".
- Arquivos: `src/compiler/lang/keywords.ts`, `parse.ts`, `parse.test.ts`, `wording.ts`, `wording.test.ts`, `tokens.test.ts`, `src/compiler/lang/__fixtures__/` (se a gramática tiver fixture).
- Gramática da decisão A, ordem fixa; palavras em inglês e português; a mensagem de `delta.constraint-invalid` ganha frase de negócio nas duas línguas na tabela de `wording.ts`.
- Casos: os sete exemplos da decisão A em `parse.test.ts` dão o Delta esperado; em português (`inteiro`, `mín`, `valores`) dá o mesmo; ordem trocada (`min 1 integer`) é erro de sintaxe; `values` em `number` dá a mensagem traduzida.
- Critério: `bun test src/compiler/lang` passa; `bun run agentic spec examples/orders/orders.agentic` sai 0 (o texto do `orders` ainda não usa as palavras).

Lote: Task 1 junto com a Task 2. Tasks 3 e 4 em sequência.

### Fatia B: esqueleto de um módulo novo

### Task 5: operator, relações e objeto de valor no render

- Modelo: sonnet. Depende de: fatia A.
- Origem: R1, R2, decisão H.
- Arquivos: `src/compiler/lang/fields.ts` (criar) e teste, `src/compiler/lang/build-ir.ts`, `src/compiler/delta/render.ts`, `render.test.ts`.
- `fields.ts`: a árvore da seção "Arquivos novos"; `build-ir.ts` passa a usá-la, com o mesmo resultado (testes da etapa 3 sem mudança).
- `render.ts`: nova entrada `renderText(delta, extras, options)` (não muda `renderDelta`): acrescenta ao que `renderDelta` faz (a) o arquivo do operator (`operators/<nome>.operator.ts`, `@Operator({ name, description, instructions, useCases: [...classes], requiresApproval: [...] })`, classe vazia, imports das classes dos casos de uso); (b) `contains`/`references` em `@AgentEntity`; (c) tipo nomeado de objeto de valor no esquema impresso pela árvore de `fields.ts` em vez de `z.unknown()`. O MCP e o bundle continuam em `renderDelta`, sem mudança.
- Casos: volta completa do `shop-money` do Apêndice C (texto da etapa 3 com operator, relação e objeto de valor): IR dos decorators gerados igual à IR do texto, sem `source`.
- Critério: `bun test src/compiler/lang src/compiler/delta` passa.

### Task 6: `text` no config e comando `generate` para módulo novo

- Modelo: sonnet. Depende de: Task 5.
- Origem: R1, R2, decisões E e G.
- Arquivos: `src/compiler/config.ts` e teste (`ModuleConfig.text?`; recusa `lang.text-outside-module` se o caminho sai da pasta do módulo, pelo texto do caminho como na etapa 3), `src/compiler/lang/generate.ts` (criar) e teste, `src/cli/commands/generate.ts` (criar) e teste, `src/cli/index.ts` (registrar), `src/cli/usage.ts`, `src/contracts/codes.ts`.
- Uso: `  agentic-ddd generate [--module <name>] [--config <file>]` (as Tasks 10 e 11 acrescentam `--allow-remove` e `--rename`).
- Nesta fatia, `generate` só escreve módulo **sem nenhuma declaração decorada** (a IR do código não tem item do módulo); com declarações, sai 1 com "the module already has code; supported from slice D" — a Task 9 tira essa recusa.
- Saída: lista os arquivos escritos e a linha `next: bun run agentic compile --draft-change <slug>`.
- Casos: projeto temporário com `shop-money` → `generate` sai 0, escreve os arquivos, `compile` do projeto sai 0 depois de `--draft-change` e a IR bate com a do texto; `--module ghost` sai 2; `text: '../x.agentic'` sai 1 com `lang.text-outside-module`; nenhum módulo com `text` sai 2.
- Critério: `bun test src/compiler/lang src/cli src/compiler/config.test.ts` passa.

### Fatia C: trava de divergência

### Task 7: `lang.drift` no `compile`

- Modelo: sonnet. Depende de: fatia B.
- Origem: R3, R4, decisão D.
- Arquivos: `src/compiler/lang/drift.ts` (criar) e teste, `src/compiler/compile.ts`, `src/compiler/compile.test.ts` (ou o teste de compile que já usa projeto temporário), `src/contracts/codes.ts`.
- `textDrift` da seção "Arquivos novos": filtra a IR do código para o módulo (`module === nome`), tira `source` dos dois lados e `adapters` do código, compara com `stableStringify`; se diferente, devolve os ids (de `workItems` dos dois lados) cujo `specHash` (`itemSpecification(ir, item, [])`) difere ou que só existem de um lado, em ordem.
- `compile` (os dois modos), para cada módulo com `text`: `checkLang` do arquivo (erro de texto vira erro do `compile`); `textDrift` não vazio vira o problema `lang.drift` com "`<ids>`; run `bun run agentic generate`", saída 1, no mesmo caminho de erros que o `compile` já usa.
- Casos (projeto temporário gerado pela Task 6): sem mudança, `compile --check` sai 0; descrição de um `@AgentUseCase` editada à mão sai 1 com `[lang.drift]` e `usecase:close_cart`; `min(1)` tirado à mão sai 1; corpo de método alterado, arquivo reformatado (quebras de linha diferentes) e import novo saem 0; módulo sem `text` não é comparado.
- Critério: `bun test src/compiler/lang src/compiler/compile.test.ts` passa; `bun run agentic compile --check` no repositório passa (o `orders` ainda não tem `text`).

### Fatia D: gerar sobre código existente

### Task 8: `replace` no `splice`

- Modelo: sonnet. Depende de: fatia C.
- Origem: R1, decisão D.
- Arquivos: `src/compiler/delta/splice.ts`, `splice.test.ts`.
- Edição `replace` da seção "Mudanças no `splice`".
- Casos: troca os argumentos de `@AgentUseCase` guardando `execute` e o construtor; troca `@AgentMethod` de um método guardando o corpo; troca a constante `<nome>Input`; troca a assinatura de um método guardando o corpo; comentário acima da classe guardado; alvo ausente ou duplicado é recusado.
- Critério: `bun test src/compiler/delta` passa.

### Task 9: `generate` sobre módulo com código

- Modelo: sonnet. Depende de: Task 8.
- Origem: R1, R2.
- Arquivos: `src/compiler/lang/generate.ts`, teste, `src/cli/commands/generate.ts`, teste.
- Para cada item: só no texto → arquivo novo (como na Task 6) ou `Fragment` de adição (o caminho de `entityAddition`/`useCaseAddition`); nos dois → `replace` das regiões geradas pelo texto que `renderText` produziria; só no código → nesta fatia, sai 1 com "remove is supported from slice E" (a Task 10 troca). Tira a recusa da Task 6.
- Casos (projeto temporário): gerar, escrever à mão o corpo de `Cart.close` e de `execute`, mudar no texto a descrição de `close_cart` e acrescentar um método `reopen()` → `generate` sai 0; os corpos estão lá, a descrição mudou, `reopen` é esqueleto; `compile` sem `lang.drift`; rodar `generate` duas vezes não muda nada na segunda (idempotente).
- Critério: `bun test src/compiler/lang src/cli` passa.

### Fatia E: remover e renomear

### Task 10: remover

- Modelo: sonnet. Depende de: fatia D.
- Origem: R5, decisão C.
- Arquivos: `src/compiler/delta/splice.ts`, `splice.test.ts`, `src/compiler/lang/generate.ts`, teste, `src/cli/commands/generate.ts`, teste, `src/cli/usage.ts`, `src/contracts/codes.ts`.
- Item só no código: se o corpo é `notImplemented()` (pela `implementation()`), `remove`; se não, junta em `lang.remove-implemented` e não escreve nada (saída 1), a menos que `--allow-remove`. Arquivo que ficou só com imports é apagado (Decisões que tomei, 3). Depois de escrever, imprime as menções ao id removido (`mentions`): busca do id e do nome do item nos `.ts` da pasta do módulo e nos arquivos de teste listados em `verify.test`.
- Casos: método esqueleto removido do texto sai do código; método com corpo escrito é recusado com o id; com `--allow-remove` sai; caso de uso removido apaga o arquivo e some do operator (regenerado); teste que cobre o id removido aparece em `mentions`.
- Critério: `bun test src/compiler/delta src/compiler/lang src/cli` passa.

### Task 11: renomear

- Modelo: sonnet. Depende de: Task 10.
- Origem: R5, decisão C.
- Arquivos: os da Task 10.
- `--rename <velho>=<novo>` (repetível): ids completos do mesmo tipo (`method:Order.cancel=method:Order.void`, `usecase:a=usecase:b`, `entity:A=entity:B`); recusa (`lang.rename-invalid`, saída 2) se o velho não está no código, o novo não está no texto, ou os tipos diferem. Aplica `rename` antes do plano de edições da Task 9; o item renomeado deixa de aparecer como "só no código" e "só no texto". Imprime as menções ao id velho.
- Casos: renomear um método com corpo guarda o corpo; renomear um caso de uso atualiza o operator e o `uses` de quem o cita; renomear sem a opção recusa (corpo escrito) ou recria (esqueleto); id velho inexistente sai 2.
- Critério: `bun test src/compiler/delta src/compiler/lang src/cli` passa.

### Fatia F: instruções dos agentes

### Task 12: skill, bloco do `AGENTS.md` e núcleos de papel

- Modelo: sonnet. Depende de: fatia E.
- Origem: R8, decisão F-skill.
- Arquivos: `skills/agentic-ddd/SKILL.md`, `references/{authoring,executor,executor-domain,manager,reviewer}.md`, `src/compiler/rules.ts`, `src/compiler/briefs.ts`, snapshots listados no Levantamento.
- Textos exatos no Apêndice D. O bloco do `AGENTS.md` muda só para projetos com módulo em texto (`rules.ts` recebe se há módulo com `text`); projeto sem texto gera o mesmo bloco de hoje (snapshot `output-unchanged` sem mudança).
- Critério: `bun test src/compiler test/agent-briefs.test.ts test/executor-roles.test.ts` passa com os snapshots atualizados e revisados; `bun run skills:install --check` passa; `bun run agentic compile --check` passa.

### Task 13: exemplos das regras no brief do texto

- Modelo: sonnet. Depende de: Task 12.
- Origem: R8, decisão F-exemplos.
- Arquivos: `src/compiler/lang/work.ts`, `work.test.ts`.
- `textBrief` passa a `renderBrief` um `extras` com a seção `## Rule examples`, uma linha por exemplo das regras do item (`- <id>: given … when … then …`), lidos do Delta; fora do `specHash`.
- Casos: brief de `method:Order.cancel` tem `cancelamento-exige-motivo: given "um pedido pendente" …`; brief de item sem regra não tem a seção; `specHash` do pacote igual ao de antes.
- Critério: `bun test src/compiler/lang` passa.

### Fatia G: `orders` com o texto como fonte

### Task 14: migrar `orders`

- Modelo: sonnet. Depende de: fatia F.
- Origem: R4, R6; decisões A, E, H.
- Arquivos: `agentic.config.ts` (`text: 'orders.agentic'`), `examples/orders/orders.agentic` (restrições e descrições, Apêndice C), `examples/orders/**` (código gerado e os corpos ajustados), `changes/0003-<slug>/proposal.md` (de `compile --draft-change`), `.agentic/domain.lock.json` e arquivos gerados (do `compile`), `test/lang-orders.test.ts`.
- Passos: escrever as restrições; `bun run agentic generate`; ajustar os corpos de `Order.create` e `CreateOrder.execute` para os objetos de valor (H1) até os testes de `examples/orders` passarem; `compile --draft-change orders-from-text`, preencher `## Motivo` ("o texto passa a ser a fonte do módulo, #216"); `compile`. Em `test/lang-orders.test.ts`, a prova da etapa 3 que fixa `specHash` diferente nos casos de uso e no operator passa a fixar igual nos 10 itens.
- Critério: `bun test ./examples/orders test/lang-orders.test.ts` passa; `bun run agentic compile --check` passa; `bun run agentic verify 0001` dá `done`; `bun run agentic generate` sem mudança não altera nenhum arquivo (`git status --short` vazio depois).

### Task 15: documentos da etapa

- Modelo: haiku (cópia do Apêndice B). Depende de: Task 14.
- Origem: R9.
- Arquivos: `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md`.
- Textos do Apêndice B, com os números das sub-issues da tabela "Fatias". Se o texto âncora da etapa 3 não estiver como o Apêndice B supõe, parar e avisar o gestor.
- Critério: `grep -c ADR-0012 docs/ROADMAP.md README.md` dá 1 ou mais em cada; `bun run lint` passa.

### Conferência final de cada fatia

1. `bun run typecheck`, `bun run lint`.
2. `bun test --path-ignore-patterns='test/evals-*'`.
3. `bun run agentic compile --check`, `bun run agentic verify 0001` (`done`), `bun run build`, `bun run test:package`, `bun run skills:install --check`, `bun test test/evals-verification-scope.test.ts`.
4. A partir da B: volta completa no projeto temporário do teste da fatia. Na G: `bun run agentic generate` sem diferença.
5. O job `evals` fica para o CI.

## Execução

1. **Decisões.** O Fable fecha A a H.
2. **Base.** Pegar o nome da branch da fatia C da etapa 3 em `gh pr list` (PR ligada à #234). Fatia A desta etapa nasce dela; cada fatia seguinte, da anterior.
3. **Citações.** Na branch da fatia C, conferir de novo as citações de `build-ir.ts`, `spec.ts` e `work.ts` (nomes `shapeOf`, `zodOf`, `MAX_OPEN_VALUES`, `MAX_EXPANDED_FIELDS`, `textBrief`) e o texto âncora do `README.md` e do `docs/ROADMAP.md` (Apêndice B); corrigir este plano numa linha se mudaram.
4. **Sub-issues.** Criadas e ligadas à #216 (tabela "Fatias"). Decisão fechada diferente da recomendação: editar as sub-issues afetadas.
5. **Local.** Worktree por fatia em `.claude/worktrees/`.
6. **SDD**, uma tarefa por subagente, modelo explícito, revisão depois de cada uma.
7. **Ao fechar cada fatia:** conferência final; `crapper`, `dryer`, `mutator` nos arquivos do diff, um por vez, sob `flock /tmp/agentic-ddd-medicao.lock` (apagar `coverage/`, `.metrics/`, `target/`); `security-audit` focada no diff (B, C, D e E escrevem e apagam arquivos de código: caminho preso à pasta do módulo, texto do cliente só por `literal`, nada apagado sem a recusa); `code-review` local. PR com "empilhada sobre #N", requisitos atendidos, o que vai além e a seção "ub-mode".
8. **Depois de cada PR:** CI e revisões. Merge só com pedido do usuário, de baixo para cima.
9. **No fim:** comentário "Decisões para revisão" na #216; `claude-md-management:revise-claude-md`.

## Revisão do plano

(preenchida depois da revisão EGM)

## Apêndice A: texto do ADR-0012 (para as recomendações)

Context (one paragraph): phase 4 (#216) generates decorators and skeletons from the business language text and adds a CI gate against drift. Until now decorated TypeScript was the only source of truth (ADR-0007 D11); ADR-0009 D1 made the text the source "from the delivery that generates the decorators". The generator only added (`renderDelta`, `splice`), the text could not say the input constraints the code validates, the two IRs ordered fields differently, and nothing compared text and code in CI.

| ID | Decision | Rejected alternatives |
|---|---|---|
| D1 | **A module that declares `text` in `agentic.config.ts` has its `.agentic` file as the source of truth**; a module without it keeps decorated TypeScript as the source. ADR-0007 D11 no longer holds as "the only source". | Text mandatory for every module: breaks every decorator project. Finding the text by convention: a draft file would turn the gate on. |
| D2 | **Fields carry a small set of input constraints**: description, `min`, `max`, `integer`, `values`; optional keys of the Delta field, mapped to zod the same way by the IR and the generator. | Keeping hand-written schemas outside the generated part: the gate could only compare field shapes, and text packets would never carry the constraints. |
| D3 | **The text IR sorts fields by name at every level**, as the generator writes them. | Generator following the text order: changes every Delta render. Sorting only in the gate: `specHash` parity is lost. |
| D4 | **The generator owns framework decorator calls, schema constants, declared method signatures, value object classes and props, event payload types and operator files; everything else is hand-written. The gate compares the text IR with the module's decorator IR, without `source` and adapters** (`lang.drift`, in `compile` and `compile --check`). | Comment markers with byte comparison: false alarms from formatters and markers inside classes. Generated base classes: changes registry and runtime. |
| D5 | **Removal is inferred (in the code, not in the text); rename is a one-shot `generate --rename old=new`**. An implemented body is never removed without `--allow-remove`; tests and hand-written code are not edited, their mentions are listed. Remove and rename live in the text generator, not in the Delta. | A rename marker in the text: a word that goes stale. Inferring rename by shape: guesses. Remove and rename in the Delta: widens the MCP and bundle contract with no request (ADR-0010 D1). |
| D6 | **`agentic-ddd generate`** writes the code of the text modules. | `compile` generating code: hand edits would vanish instead of failing the gate. `spec --write`: `spec` would load the configuration. |
| D7 | **Generated value objects are `ValueObject` classes**, and schemas that use them carry their fields inline through one field tree shared by the IR and the generator. | Plain interfaces: the decorator IR would lack the value objects and the gate would skip them. |
| D8 | **Text briefs carry the rule examples outside `specHash`; the skill, the `AGENTS.md` block of text projects and the role cores say the rule changes in the text and the executor changes bodies and tests.** Value object items stay without fields. | Fields on the IR value object: changes the decorator IR, every lock and every `specHash` that cites a value object. |

Consequences:
- Every generate that changes the code IR needs a proposal, as any hand change does: `compile --draft-change <slug>`. Turning a text diff into a proposal is phase 5 (#217).
- The gate does not see method parameters (the IR has none); `typecheck` catches misuse.
- Archived proposals keep old ids after a rename (they are immutable); tests and open proposals with old ids fail with `verify.covers-unknown` and `proposal.covers-unknown`.
- `orders` declares `text` and is generated; its text and decorator packets have the same `specHash` for every item.
- Constraints beyond the five (patterns, formats, cross-field rules) stay in bodies or rules.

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

O gerador escreve os decorators, os esquemas e as assinaturas, e guarda os corpos escritos à mão. Um item que sai do texto sai do código; se o corpo já foi escrito, só com `--allow-remove`. O `compile` (e o `compile --check` do CI) falha com `lang.drift` quando um decorator editado à mão deixa de dizer o que o texto diz. Campos aceitam descrição, `min`, `max`, `integer` e `values`. Módulo sem `text` continua com os decorators como fonte. Ver [ADR-0012](docs/adr/ADR-0012.md).
````

`CHANGELOG.md`, em `## [Não lançado]`, no topo, sete itens (`#A` a `#G` são #237 a #243):

```md
- `examples/orders` declares `text: 'orders.agentic'`: the text is its source of truth, its decorators are generated, and the text and decorator packets have the same `specHash` for every item (#G).
- The `agentic-ddd` skill, the `AGENTS.md` block of projects with text modules and the role cores say that rules change in the text and executors change bodies and tests; text briefs list the rule examples (#F).
- `agentic-ddd generate` removes items that left the text (an implemented body only with `--allow-remove`) and renames with `--rename <old-id>=<new-id>`, keeping the body and listing the mentions it did not edit (#E).
- `agentic-ddd generate` updates the decorators of a module that already has code, keeping hand-written bodies (#D).
- `agentic compile` and `compile --check` fail with `lang.drift` when the decorators of a module with `text` differ from its business language text (#C).
- `agentic-ddd generate` writes the decorated skeleton of a new module from its `.agentic` file, declared as `modules[].text`, including operators and relations (#B).
- Business language fields accept a description, `min`, `max`, `integer` and `values`, and the IR built from the text lists fields by name ([ADR-0012](docs/adr/ADR-0012.md)) (#A).
```

`README.md`, lista "Roadmap" do fim, item **Linguagem de negócio**: trocar "(etapas 1 a 3 entregues; as seguintes são proposta)" por "(etapas 1 a 4 entregues; as seguintes são proposta)" e, depois do link do ADR-0011, acrescentar ", o [ADR-0012](docs/adr/ADR-0012.md)".

`docs/ROADMAP.md`, seção "Frente proposta — Linguagem de negócio", parágrafo abaixo da tabela: trocar "As etapas 1, 2 e 3 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md), a 3 no [ADR-0011](adr/ADR-0011.md)). As etapas 4 a 6 são direção" por "As etapas 1 a 4 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md), a 3 no [ADR-0011](adr/ADR-0011.md), a 4 no [ADR-0012](adr/ADR-0012.md)). As etapas 5 e 6 são direção".

## Apêndice C: textos dos testes

`shop-money` (da etapa 3, Apêndice C) com relação e restrições, para as Tasks 5 a 11:

```
module shop

entity Cart "Um carrinho." {
  states open | closed
  contains Line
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
  note?: string max 200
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

Sem as restrições, este texto passa no `checkLang` em `cc7fecd` (conferido por mim: `entity:Cart` com `contains` `["entity:Line"]`). Com as restrições, a Task 4 confere de novo.

`orders.agentic` depois da Task 14, só as linhas que mudam (o resto igual):

```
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
```

`OrderItemInput`: `sku: string min 1 "Código do produto"`, `quantity: number integer min 1 "Quantidade"`, `unit_price: number min 0 "Preço unitário em reais"`. `confirm_order`: `order_id: string min 1`, saída `status: string values "confirmed"`. `cancel_order`: `order_id: string min 1`, `reason: string min 1`, saída `status: string values "cancelled"`. As descrições de `confirm_order` e `cancel_order` são as do código atual (`confirm-order.ts:9-13`, `cancel-order.ts:9-17`), copiadas pelo operário.

## Apêndice D: textos das instruções (fatia F)

`skills/agentic-ddd/SKILL.md`, depois da linha 6, acrescentar:

```md
In a module that declares `text` in `agentic.config.ts`, the `.agentic` file is the source of the specification: change the rule in the text, run `bun run agentic generate`, then `bun run agentic compile --draft-change <slug>`. Never edit a framework decorator, a schema constant or a declared signature by hand there: `compile` fails with `lang.drift`.
```

`references/executor.md` e `references/executor-domain.md`, no fim da lista de limites:

```md
- In a text module, change only bodies and tests; decorators, schema constants and declared signatures are generated from the `.agentic` file, which you never edit.
```

`references/manager.md`, depois da linha 14:

```md
- In a text module, a rule change starts in the `.agentic` file: edit it, run `generate`, then draft the proposal with `compile --draft-change`.
```

`references/reviewer.md`, depois da linha 10:

```md
- In a text module, a diff that edits a framework decorator or a schema constant without the matching `.agentic` change is a finding (`lang.drift`).
```

`src/compiler/rules.ts:73`, só quando o projeto tem módulo em texto, a frase "Change the decorated code and run `bun run agentic compile`" vira "Change the `.agentic` file of a text module and run `bun run agentic generate`, or the decorated code of any other module, then run `bun run agentic compile`".

`ROLE_CORES`: o núcleo `domain` muda pelo `executor-domain.md` (acima); o `application` (inline em `briefs.ts:62`) ganha a mesma linha do `executor.md`.
