> Situação: plano proposto em 2026-12-01, revisado pela EGM (GO na rodada 2), à espera de o Fable fechar as decisões abertas (seção "Decisões abertas"). Nenhum código desta etapa foi escrito.

# Plano: linguagem de negócio, etapa 3 (grafo, ondas, pacotes e briefs a partir do texto)

## Contexto

As etapas 1 e 2 (issues #213 e #214, já na `main`) entregaram o comando `agentic-ddd spec <arquivo.agentic> [--ir]`: ele lê um módulo escrito em texto, valida e monta a IR, a mesma estrutura que os decorators produzem ([ADR-0010](../../adr/ADR-0010.md) D1).

Hoje essa IR do texto só é impressa. Os comandos que planejam o trabalho (`status`, `next`, `packet`) e os briefs do bundle só leem a IR dos decorators. Para chegar a ela, carregam o `agentic.config.ts` e importam o código TypeScript do domínio.

A etapa 3 faz o grafo de trabalho, as ondas, os pacotes e os briefs saírem do texto, sem ler código TypeScript do domínio.

**Para que serve o que sai do texto enquanto os decorators são a fonte da verdade** (até a etapa 4, [ADR-0009](../../adr/ADR-0009.md) D1):

1. **Planejar.** Quem escreve o domínio em texto vê o trabalho que o texto cria: quais itens, em que ordem (ondas) e o que cada um precisa provar em teste. Vale também para um módulo que ainda não tem código. Num módulo sem código, o pacote e o brief são uma prévia: o comando `verify` impresso neles só passa depois que o código existir (etapa 4 ou à mão).
2. **Conferir texto e código pelo mesmo número.** Promessa: o pacote do texto e o dos decorators têm o mesmo `specHash` quando dizem o mesmo, sob uma condição. O `specHash` de um item não depende de arquivo nem de linha. Quando o texto e o código dizem a mesma coisa sobre um item, **e nenhuma proposta aberta nem o lock acrescentam obrigação a esse item**, o pacote do texto tem o mesmo `specHash` do pacote dos decorators, e o `verify` impresso no pacote do texto aceita o código já escrito. A condição existe porque o `verify` monta a especificação com as propostas e o lock (`verify/item.ts:173` chama `stateContext`; critérios `criterion:` e obrigações `addition:`, `item-spec.ts:218-234`), e o caminho do texto não tem nenhum dos dois. Com uma proposta aberta que toca o item, o `verify` recusa o pacote do texto mesmo com o código igual. No `orders` isso já vale para 3 dos 7 itens (medido, ver "Levantamento"). As decisões A e E abaixo são escolhidas para não quebrar essa igualdade.
3. **Preparar a etapa 4**, que gera os decorators e os esqueletos a partir do texto e vai entregar estes pacotes a um modelo menor.

O que sai do texto não certifica nada: o estado de todo item é `declared`, porque o texto não diz o que já foi implementado nem testado.

## Termos usados neste plano

- **Fable**: quem decide nesta etapa (o orquestrador que lançou o gestor). Fecha as decisões abertas antes da execução. **Gestor**: o agente que escreveu este plano e coordena a execução. **Operário**: o subagente que implementa uma tarefa.
- **IR**: a representação intermediária do domínio (tipos em `src/contracts/ir.ts`). Nasce dos decorators (`buildIR`) e, desde a etapa 2, também do texto (`langIR`, em `src/compiler/lang/build-ir.ts`). **`irHash`**: o sha256 da IR inteira, `source` incluído (`src/contracts/ir.ts:170`).
- **Delta**: o JSON de uma proposta de mudança (`src/compiler/delta/schema.ts`). O texto passa por ele para ser validado; os campos de cada objeto de valor estão nele (`delta.valueObjects[i].fields`), não na IR.
- **Lock**: o arquivo que guarda a IR da última compilação aplicada (`src/compiler/lock.ts`). **Proposta**: uma mudança em `changes/NNNN-<slug>/`.
- **Item de trabalho**: uma unidade que um executor implementa (entidade, método, objeto de valor, caso de uso, operator, adapter). Sai de `workItems(ir)` em `src/compiler/graph.ts:31`.
- **Grafo**: a lista de itens com as dependências de cada um (`dependsOn`) e as obrigações de teste.
- **Ondas**: a ordem do trabalho. A onda 1 tem os itens sem dependência pendente, a onda 2 os que dependem só da onda 1, e assim por diante (`waves`, `src/compiler/state.ts:171`).
- **Pacote** (`packet`): o texto em Markdown que o executor recebe para um item: identificação, especificação, obrigações de teste, regras e o comando `verify` com o `specHash` (`renderPacket`, `src/compiler/packet.ts:25`).
- **`specHash`**: o sha256 da especificação do item (`specHash`, `src/compiler/item-spec.ts:240`, sobre o resultado de `itemSpecification`, `item-spec.ts:131`). Não inclui `source`.
- **Brief**: o pacote embrulhado nas instruções do papel do executor e nas regras do time (`renderBrief`, `src/compiler/briefs.ts:232`). Hoje só sai dentro de um bundle.
- **Objeto de valor**: um tipo de dado sem identidade (`value OrderItemInput "…" { sku: string … }` no texto).
- **Fatia**: uma PR pequena com a própria sub-issue (uma issue do GitHub ligada à #215 como filha).
- **"Sem TypeScript" (R5)**: os comandos novos não carregam o `agentic.config.ts` nem importam o código do domínio. O framework continua sendo TypeScript e o `spec` já carrega a biblioteca `typescript` (ADR-0010, "Consequences"). **Teste de aceite de R5**: numa pasta temporária que só contém uma cópia de `orders.agentic` (sem `agentic.config.ts` e sem nenhum `.ts`), `spec orders.agentic --next` sai 0 (Task 3).
- **Gate**: as conferências do CI (`.github/workflows/ci.yml`), listadas em "Conferência final de cada fatia". **Regra do gestor**: as regras de trabalho que o Fable deu ao gestor desta etapa (fora do repositório); as que o plano usa estão citadas onde aparecem.
- **ub-mode**: a regra de trabalho do usuário: fazer funcionar com teste primeiro, depois medir com `crapper` (risco por função abaixo de 10), `dryer` (duplicação de 0,8 ou mais sai) e `mutator` (teste de mutação), e registrar o resultado numa seção "ub-mode" da descrição da PR. **Ponytail**: a menor mudança que resolve tudo. **SDD**: `superpowers:subagent-driven-development`, uma tarefa por subagente, com revisão depois de cada uma. **EGM**: os cinco revisores do plano (seção "Revisão do plano").

## Requisitos (com a origem)

| # | Requisito | Origem |
|---|---|---|
| R1 | Grafo de trabalho a partir do texto | issue #215: "Graph, waves, packets and briefs compiled from the text, without TypeScript." |
| R2 | Ondas a partir do texto | a mesma frase |
| R3 | Pacotes a partir do texto | a mesma frase |
| R4 | Briefs a partir do texto | a mesma frase |
| R5 | Sem TypeScript | a mesma frase |
| R6 | O pacote para um modelo menor traz a forma do item (campos de um objeto de valor) | comentário da #215 (2026-12-01): "If packets for a smaller model are built from this IR, the item shape must come back: either expand value objects inside the schema (with a depth or size cap, since nested values multiply the output; see the hardening notes on #218), or let the packet read the value object from the IR `valueObjects` list." |
| R7 | Decidir a raiz de `source` e do caminho do módulo | ADR-0010, "Consequences": "`source` and the module path of that IR are relative to the working directory; phase 3 settles the root." |
| R8 | Decidir se a spec impressa mostra operators e relações | comentário final da #214, item 1: "Operators and relations show only in `spec --ir`, not in the printed spec. Changing it is the spec's job in phase 3 (#215)." |

Já decidido, não reaberto: o texto monta a IR direto (ADR-0010 D1; "Phase 3 no longer has to choose how to reach the IR"), o que resolve o "To decide in the plan" da #215; os decorators continuam a fonte da verdade até a etapa 4; mensagens de erro em inglês ou português pela primeira palavra do arquivo (ADR-0010 D4).

A issue #215 diz "Direction only" e não lista exclusões. As exclusões abaixo são minhas, cada uma com o motivo.

## Não objetivos

- Estado real dos itens a partir do texto (`implemented`, `covered`, `done`): exige ler o código e rodar os testes, o oposto de R5. Todo item do texto sai `declared`.
- Propostas de mudança e lock no caminho do texto: a diferença entre duas versões do texto é a etapa 5 (#217).
- Regras do time (`rules`) e o teto de tokens configurado no brief do texto: as duas vêm do `agentic.config.ts`, que R5 deixa de fora. O brief do texto usa os padrões (`DEFAULT_MAX_TOKENS` 6000, sem regras do time).
- Gerar código, decorators ou esqueletos (etapa 4, #216). Restrições de campo (`min(1)`, descrição) no texto (#216).
- Texto no servidor MCP e limites contra entrada de fora (etapa 6, #218), com uma exceção pequena na decisão C.
- Bundle a partir do texto (`bundle-analysis`, `bundle-base`): a #215 não cita bundle.
- Mudar `status`, `next`, `packet`, `compile` e o brief dos decorators: a saída deles não muda em nenhum byte.
- Atualizar a skill `skills/agentic-ddd`: ela ensina o fluxo do gerente sobre o código; os modos novos ficam no `README.md` e no uso do CLI. Volta a ser assunto na etapa 4, quando o pacote do texto passa a ser a entrada do executor.

## Levantamento (de que cada saída depende hoje)

Lido em `cc7fecd` (`origin/main` de 2026-12-01) por um scout e conferido por mim e pelo revisor codebase-details. Caminhos relativos a `src/`.

| Saída | Depende de | Evidência |
|---|---|---|
| Grafo | **só da IR** | `compiler/graph.ts:31-111`: `workItems(ir)` lê `entities`, `valueObjects`, `adapters`, `ports`, `useCases`, `operators`; nenhum arquivo, registry ou teste |
| Ondas | IR + estado de cada item | `compiler/state.ts:171` (`waves`) é pura sobre o estado; o estado vem de `evaluateStatus` (`state.ts:46`), que recebe `implemented`, propostas, lock e testes. Quem monta isso é `stateContext` (`compiler/project-state.ts:30`): `analyzeProject` (carrega o `agentic.config.ts` e importa o domínio, `compiler/compile.ts:67-84`), propostas e lock. `implemented` vem de `implementation(ir, registry)` (`compiler/implementation.ts:9`), que lê o corpo das funções do domínio. Os testes vêm de `readStaticTests` ou `runTests` (`project-state.ts:77-85`) |
| Pacote | IR + estado + propostas + lock | `compiler/packet.ts:84-108` chama `stateContext`; a especificação (`compiler/item-spec.ts:131-238`) usa só a IR mais os critérios das propostas (`applicableCriteria`, `item-spec.ts:39`) e as obrigações de adição do lock (`additionObligations`, `item-spec.ts:108`). `renderPacket` (`packet.ts:25-82`) é pura sobre o item e a especificação |
| Brief | o texto do pacote + arquivos do framework + regras do time | `renderBrief` (`compiler/briefs.ts:232`) lê do pacote ID, camada, módulo, `source` e `specHash` (`parsePacket`, `briefs.ts:131`); lê os núcleos de papel (`ROLE_CORES`, `briefs.ts:58`); as regras do time chegam já filtradas. Só sai no bundle (`compiler/bundle/index.ts:542`); não há comando de brief |

Conclusão: **nenhuma das quatro precisa de código TypeScript do domínio quando o estado é "nada implementado"**. `evaluateStatus` com `implemented` vazio, sem propostas, sem lock e sem testes dá todo item `declared`; daí saem as ondas, a especificação, o `specHash`, o pacote e o brief, só com funções que já existem. A etapa é um ponto de entrada novo que monta esse estado vazio a partir da IR do texto, mais o que o pacote do texto perde (forma dos objetos de valor, o que o brief deixa mudar).

Medido em memória em `cc7fecd`, sem alterar arquivo, com a IR do texto (`checkLang` de `examples/orders/orders.agentic`) e a dos decorators (`analyzeProject`), estado vazio dos dois lados:

- Itens: os 7 dos decorators existem no texto com as mesmas dependências. O texto tem 3 a mais: `valueobject:CreateOrderProps`, `valueobject:OrderItem`, `valueobject:OrderItemInput` (o código os tem como `interface` sem decorator; ADR-0010, "Consequences").
- Ondas: iguais, a menos desses 3 itens, que entram na onda 1 do texto.
- `specHash`: igual em `entity:Order`, `method:Order.cancel` e `method:Order.confirm`; diferente nos 3 casos de uso e no operator. Motivos: o esquema dos campos dos decorators tem restrições e descrições (`minItems`, `description`, `integer`) que o texto não escreve (#216), e o campo `items` vira `{}` no texto.
- Esquema de `items` em `create_order`: texto `{"type":"array","items":{}}`; decorators com `sku`, `quantity`, `unit_price` dentro de `items`, escritos por extenso (o `buildIR` chama `z.toJSONSchema` sem registro, `src/contracts/ir.ts:224`).
- Tamanho (caracteres; o que conta é o teto do brief, `DEFAULT_MAX_TOKENS` 6000 tokens, com tokens ≈ caracteres / 4, `approxTokens`): pacote de `usecase:create_order` 3990 (texto) e 4972 (decorators); brief 6069 e 7064. O maior brief, o do operator, tem 12789 caracteres (texto) e 14183 (decorators), cerca de 3200 e 3550 tokens.
- O brief do texto, sem mudança, diria `May change: \`examples/orders/orders.agentic\` (only the inside of the body of …)`: mandaria o executor editar o texto de negócio.

## Decisões abertas (o Fable fecha antes da execução)

Resposta esperada do Fable: uma letra por decisão (por exemplo, "A1 B1 C1 D1 E1 F2 G1 H1"), ou "aceito as recomendações".

Para cada uma: as opções, o que muda para (a) quem escreve o domínio em texto e (b) um modelo menor que implementa a partir do pacote, e a minha recomendação. As tarefas seguem as recomendações; cada decisão diz o que muda nelas se a escolha for outra. O texto do ADR para as recomendações está no Apêndice A.

### A. Forma do valor (R6)

Hoje um campo tipado por objeto de valor vira `{}` no esquema da IR do texto. `IRValueObject` (`src/contracts/ir.ts:63-70`) não tem campos, e o `{}` não guarda o nome do tipo; por isso "o pacote lê `valueObjects` da IR", sozinho, não devolve a forma.

| Opção | Quem escreve o texto | Modelo menor | Igualdade de `specHash` com os decorators | `irHash` | Prova `test/lang-orders.test.ts` | Tamanho |
|---|---|---|---|---|---|---|
| **A1. Expandir por extenso** dentro do esquema, como os decorators escrevem | nada muda | vê os campos no lugar em que são usados | **mantida**: o formato é o dos decorators; a diferença que sobra é a das restrições (#216) | muda só o da IR do texto (nenhum lock guarda a IR do texto); o dos decorators não muda | passa como está; passa a comparar dentro de `items` | cada uso repete os campos; objeto dentro de objeto multiplica (teto abaixo) |
| A2. Definições com nome (`$defs` e `$ref`, pelo registro do zod) | nada muda | vê os campos e o nome do tipo | **perdida de vez** nos casos de uso com objeto de valor e no operator que os usa: os decorators escrevem por extenso | como A1 | passa; a comparação de dentro de `items` precisa resolver o `$ref` | em linha; ciclos terminam sozinhos |
| A3. O objeto de valor da IR ganha campos e o campo guarda uma referência | nada muda | vê os campos como contrato à parte | muda dos dois lados; o `buildIR` teria de ler campos do código | muda o dos decorators, o lock e o `compile --check` | muda a normalização | em linha |
| A4. O pacote do texto lê os campos do Delta e os acrescenta como contrato | nada muda | vê os campos como contrato à parte | perdida nos itens com objeto de valor (contrato a mais só no texto) | não muda | não muda | em linha |

Teto da A1: a expansão de um objeto de valor para (vira `{}`, como hoje) quando o mesmo objeto de valor já está sendo expandido no caminho (ciclo, como `value Node { next?: Node }`), quando já há 5 objetos de valor abertos no caminho (profundidade) ou quando o esquema já expandiu 100 campos de objetos de valor (tamanho). Sem o teto de tamanho, 5 níveis de objetos de valor com 100 campos cada (o máximo do Delta, `delta/schema.ts:28`) dariam cerca de 100^5 nós num esquema, e a expansão roda em todo modo do `spec`, inclusive o simples. Origem dos tetos: o comentário da #215 pede "a depth or size cap"; 5 é o menor da faixa da nota 1 da #218 ("the array depth (5 to 10)"); 100 é o máximo de campos de um objeto de valor no Delta (`LIMITS.fields`), para que um objeto de valor citado uma vez sempre se expanda inteiro. Os dois números são escolha minha a partir dessas fontes.

Medido em `cc7fecd`, com o `items` de `create_order` expandido à mão em memória: brief de `usecase:create_order` 6497 caracteres (cerca de 1625 tokens) e de `operator:order-operator` 13253 (cerca de 3314 tokens), abaixo do teto de 6000. Um módulo com muitos casos de uso num operator pode passar do teto; aí o brief sai com erro (ver "Decisões que tomei", item 2).

Campo tipado por **entidade** continua `{}` em todas as opções: é uma referência a outra entidade, e o gerador de código faz o mesmo (`z.unknown()`).

Exemplo (A1), campo `items: OrderItemInput[]` de `create_order`:

```
antes:  "items": { "type": "array", "items": {} }
depois: "items": { "type": "array", "items": { "type": "object",
          "properties": { "sku": {"type":"string"}, "quantity": {"type":"number"}, "unit_price": {"type":"number"} },
          "required": ["sku","quantity","unit_price"] } }
```

**Recomendo A1.** Mantém a igualdade de `specHash` (Contexto, ponto 2) e não toca a IR dos decorators. Se o Fable escolher A2: a Task 6 troca a expansão pelo registro do zod e a prova da fatia C resolve `$ref`. A3 e A4 pedem replanejar a fatia C.

### B. A spec impressa por `spec` mostra operators e relações? (R8)

| Opção | Quem escreve o texto | Modelo menor |
|---|---|---|
| **B1. Não**: continuam só em `spec --ir`, e agora também nos pacotes e nas ondas | vê o operator em `spec --next` (ele fica na última onda) e em `spec --packet operator:<nome>` | nada muda: o modelo recebe o pacote, não a spec |
| B2. Sim: o modelo neutro ganha `operators` e `relations` | vê tudo num comando só | nada muda |

`neutralModel` (`src/compiler/bundle/neutral.ts:317`) também escreve o modelo neutro dos bundles (chamada em `neutral.ts:554`): B2 muda a saída de todo bundle e os snapshots dele, por uma visão que a etapa 3 já dá de outro jeito.

**Recomendo B1.** Se o Fable escolher B2: uma tarefa a mais na fatia A, em `neutral.ts` e nos snapshots de bundle.

### C. Raiz de `source` e do caminho do módulo (R7)

`source` entra no `irHash` e aparece no pacote e no brief. A raiz decide o hash da IR do texto e os caminhos que o modelo menor lê. `modules[0].path` é a pasta do arquivo relativa à raiz (`posix.dirname`), por exemplo `examples/orders`; é `.` quando o arquivo está na própria raiz. O texto declara um módulo só, então a IR do texto tem sempre uma entrada em `modules`.

| Opção | Quem escreve o texto | Modelo menor |
|---|---|---|
| **C1. A pasta em que o comando roda** (como hoje) | roda da raiz do projeto, como todo outro comando (`--config` também é relativo a ela) | os caminhos do pacote são relativos à raiz do projeto, a mesma do comando `verify` impresso |
| C2. `--root <pasta>`, padrão a pasta atual | pode rodar de qualquer pasta, com um argumento a mais | igual a C1 quando a raiz é a do projeto |
| C3. A pasta do `agentic.config.ts` mais próximo acima do arquivo (achado sem carregar o arquivo) | roda de qualquer pasta, sem argumento | o `verify` impresso usa `--config agentic.config.ts` relativo à pasta atual e pode não casar |

Junto com C1, **recusa de arquivo fora da raiz só em `--packet` e `--brief`** (código novo `lang.file-outside-root`, saída 1), os dois modos que entregam caminhos a um executor. Isso adianta para este comando uma parte da nota 2 da #218 ("confine it to the project root"). `spec`, `--ir`, `--graph` e `--next` continuam aceitando qualquer caminho, como hoje. A conferência é pelo texto do caminho (não resolve link simbólico).

**Recomendo C1 com a recusa.** C2: a Task 5 ganha `--root`. C3: a Task 5 troca a pasta atual pela busca do arquivo.

### D. Como o usuário pede grafo, ondas, pacote e brief de um `.agentic`

| Opção | Quem escreve o texto | Modelo menor |
|---|---|---|
| **D1. Opções do próprio `spec`**: `spec <arquivo> --graph`, `--next`, `--packet <item>`, `--brief <item>` (uma de cada vez, e nenhuma junto com `--ir`) | um comando só para o texto, que ele já conhece | o pacote e o brief são os mesmos em qualquer opção |
| D2. Os comandos atuais aceitam o arquivo: `next --text <arquivo>`, `packet <item> --text <arquivo>`, e um `--brief` novo no `packet` | aprende que `next` e `packet` também leem texto | o gerente usa os comandos que a skill já ensina |
| D3. Um comando novo: `agentic-ddd text <arquivo> graph\|next\|packet <item>\|brief <item>` | um comando novo para lembrar | igual |

Com D2, `next` e `packet` teriam dois modos com argumentos que não se misturam (`--config`, `--change` e `--static` não valem com o texto) e teriam de recusar as combinações. Com D1, o caminho sem TypeScript fica num comando que nunca carrega o `agentic.config.ts`.

**Recomendo D1.** D2 ou D3: muda o comando nas Tasks 3 e 5; as funções das Tasks 2 e 4 não mudam.

### E. Objetos de valor que só o texto declara

O texto precisa declarar todo tipo que cita; no `orders`, isso cria 3 itens `valueobject:*` que o código não tem como item (lá são `interface` sem decorator). E o pacote de um item `valueobject:*` mostra só nome e descrição, porque `IRValueObject` não tem campos.

| Opção | Quem escreve o texto | Modelo menor | Igualdade de `specHash` |
|---|---|---|---|
| **E1. Os itens ficam; o pacote deles fica sem campos** (como o dos decorators) | vê na onda 1 o trabalho de cada tipo que declarou | não recebe os campos no item do objeto de valor; recebe-os por extenso em todo caso de uso e evento que o usa (A1) | mantida |
| E2. Os itens ficam, e o objeto de valor da IR do texto ganha a chave opcional `schema` | igual | recebe os campos no item | **perdida** em todo item que cita o objeto de valor: a especificação copia o objeto de valor inteiro nos contratos de quem o contém ou referencia (`item-spec.ts:146-153`) e nos métodos, casos de uso e operator ligados; o `orders` não mostra isso porque `Order` não tem relação |
| E3. Objeto de valor do texto não vira item | não vê esse trabalho | não recebe o item | mantida |

Nas três opções, o `verify` de um item que só o texto tem (os 3 objetos de valor do `orders`, ou qualquer item de um módulo sem código) não passa, porque o item não existe no código; o pacote é prévia (Contexto, ponto 1).

**Recomendo E1.** E2 fica para a etapa 4, quando os decorators puderem escrever a mesma chave. E3 pede replanejar o grafo do texto.

### F. O que o brief do texto deixa o executor mudar

| Opção | Quem escreve o texto | Modelo menor |
|---|---|---|
| F1. Como hoje: `May change: \`examples/orders/orders.agentic\`` | o executor pode editar o texto de negócio | recebe a ordem de editar o arquivo errado |
| **F2. "a `*.ts` file under `<pasta do módulo>` that declares `<item>`"**, e `*.agentic` entra em "May not change", por uma opção nova de `renderBrief` que o brief dos decorators não usa | o texto fica fora do alcance do executor | sabe a pasta e o tipo de arquivo; acha o arquivo pelo id |
| F3. Sem brief do texto até a etapa 4 | — | — (contraria R4) |

F2 supõe que o `.agentic` fica na pasta do módulo, junto do código (como `examples/orders/orders.agentic`): `textModulePath` é a pasta do arquivo de texto. Um texto guardado em outra pasta manda o executor para a pasta errada. O pacote dentro do brief continua dizendo `source: examples/orders/orders.agentic:N`: é a linha do texto que deu origem ao item, para rastreio. Os núcleos de papel falam de "body" e de "`source` coordinates"; isso fica como limite até a etapa 4 (ver "Riscos").

**Recomendo F2.** O brief dos decorators e o snapshot `agent-briefs` não mudam.

### G. O comando `verify` impresso no pacote do texto

`parsePacket` exige a linha `verify --item … --spec-hash …`; sem ela o brief não sai.

| Opção | Quem escreve o texto | Modelo menor |
|---|---|---|
| **G1. Imprimir como hoje**, com `--config agentic.config.ts` | — | quando o código diz o mesmo que o texto, o `verify` passa; quando não diz, o `verify` recusa pelo `specHash`, o que avisa a diferença; num item que o código não tem, não passa (decisão E) |
| G2. Tirar a linha e mudar `parsePacket` | — | não tem como provar o item |

**Recomendo G1.** Vale a condição do Contexto, ponto 2 (sem proposta aberta nem obrigação do lock no item). Hoje, no `orders` (propostas arquivadas, lock sem adições), o `verify` de um pacote do texto passa para a entidade e os dois métodos e recusa os casos de uso e o operator; eles só podem coincidir quando as duas coisas valerem: A1 (forma por extenso) e a #216 (restrições de campo no texto).

### H. Exemplos das regras (`given`/`when`/`then`)

Os exemplos do texto não entram na IR (plano da etapa 2, Task 2: "Os exemplos não vão para a IR"). Os critérios do pacote vêm só de propostas (`applicableCriteria`, `item-spec.ts:39`). Então o pacote do texto mostra o texto da regra, sem os exemplos.

| Opção | Quem escreve o texto | Modelo menor |
|---|---|---|
| **H1. Fora desta etapa** | vê os exemplos em `spec` | não recebe os exemplos |
| H2. O brief do texto ganha uma seção com os exemplos das regras do item, fora do `specHash` (`BriefInput.extras`, que já existe) | igual | recebe os exemplos no brief |
| H3. Os exemplos viram critérios do pacote | igual | recebe, mas cada exemplo vira uma obrigação de teste que o código atual não cobre, e o `specHash` deixa de coincidir |

**Recomendo H1**: a #215 não cita exemplos. H2 é barata (fica fora do `specHash`) e serve ao mesmo objetivo de R6; fica como sugestão para a etapa 4, quando o brief do texto vira a entrada do executor. Se o Fable quiser H2 já, é uma tarefa pequena na fatia B (o brief acrescenta os exemplos do Delta como `extras`).

## Decisões que tomei sem pedido por trás (para vetar)

1. O estado de todo item do texto é `declared` (ver "Não objetivos").
2. Brief do texto sem regras do time e com `DEFAULT_MAX_TOKENS`. Brief que não pode ser montado (na prática, acima do teto) sai com o código novo `lang.brief-invalid`, saída 1, e a mensagem de `renderBrief` (`brief exceeds the budget: ~N > 6000 tokens`), como o bundle faz com `bundle.brief-invalid` (`bundle/index.ts:540-551`).
3. `spec --next` imprime as ondas no formato do `next` sem `--json` (`1. a, b`); `spec --graph` imprime `stableStringify(workItems(ir))`; nenhuma das duas ganha `--json`.
4. Item pedido em `--packet` ou `--brief` que não existe: o código `state.item-not-found`, que o `packet` já usa, saída 1.
5. Códigos de erro novos `lang.file-outside-root` (decisão C) e `lang.brief-invalid` (item 2).
6. `docs/agents/domain.md` não muda: o ponteiro "próximo ADR" diz `ADR-0011.md`; os números seguintes são de outras etapas, e o Fable atualiza o ponteiro em `docs/agents/domain.md` quando a última delas criar o seu ADR.
7. Os tetos da expansão: 5 objetos de valor abertos e 100 campos expandidos por esquema (decisão A).
8. As mensagens novas (`use only one of …`, `lang.file-outside-root`, `lang.brief-invalid`, e `state.item-not-found` no `spec`) saem em inglês, sem passar pela tabela de mensagens da etapa 2: falam de opções do comando e de arquivo, não do texto de negócio, como a mensagem de arquivo ilegível (`lang.file-unreadable`), que já fica em inglês (ADR-0007 D13; a exceção do ADR-0010 D4 vale só para erros do texto).

## Fatias (uma PR e uma sub-issue cada)

| Fatia | Entrega | Requisitos | Tarefas | Depende de | Sub-issue |
|---|---|---|---|---|---|
| A | Grafo e ondas do texto; ADR-0011 | R1, R2, R5, R7, R8 | 1, 2, 3 | nada (nasce de `origin/main`) | #232 |
| B | Pacotes e briefs do texto; recusa de arquivo fora da raiz | R3, R4, R5, R7 | 4, 5 | A | #233 |
| C | Forma dos objetos de valor; documentos da etapa | R6 | 6, 7 | B | #234 |

Motivo dos cortes: regra de PR pequena com um assunto e uma sub-issue (CLAUDE.md global, "Trabalho em stack"). A ordem segue a dependência: o pacote precisa do estado vazio da fatia A, e a prova da forma (fatia C) é feita no pacote (fatia B). A fatia C podia sair da `main` (só mexe em `langIR`), mas a prova dela usa `--packet`, então vai empilhada. `docs/ROADMAP.md`, `README.md` e `CHANGELOG.md` só mudam na fatia C (regra do gestor: outra etapa em paralelo edita os mesmos arquivos). As PRs são empilhadas; o CI roda em toda PR.

## Plano técnico

### O que já existe e é reaproveitado

- `checkLang` (`src/compiler/lang/check.ts`), que devolve `{ ok: true, delta, ir }`.
- `workItems` (`src/compiler/graph.ts`), `evaluateStatus` e `waves` (`src/compiler/state.ts`), `itemSpecification` (`src/compiler/item-spec.ts`), `renderPacket` (`src/compiler/packet.ts`), `renderBrief` (`src/compiler/briefs.ts`), `stableStringify` (`src/compiler/canonical.ts`), `AgenticError` e `formatCoded` (definidos em `src/contracts/codes.ts`; `packet.ts` importa `AgenticError` de `./ir`, e `spec.ts` importa `formatCoded` de `../../contracts/codes`).
- `parseArgs` (`src/cli/args.ts`) e `USAGE` (`src/cli/usage.ts`); o padrão de `src/cli/commands/spec.ts` (ler o arquivo, `checkLang`, imprimir esperando o `process.stdout.write`).
- `fieldsSchema`, `zodOf` e `primitive` em `src/compiler/lang/build-ir.ts`.

### Desenho

```
arquivo .agentic
   │ checkLang (etapa 2; não muda)
   ▼
 IR do texto
   │ textStatus(ir) = evaluateStatus(ir, nada implementado, sem propostas, sem lock, sem testes, modo static)
   ▼
 estado (todo item declared)
   ├─► spec --graph : stableStringify(workItems(ir))
   ├─► spec --next  : waves(estado)
   ├─► spec --packet <item> : renderPacket(item, itemSpecification(ir, item, []), 'agentic.config.ts')
   └─► spec --brief <item>  : renderBrief({ packet, textModulePath })
```

Nenhuma função compartilhada muda de comportamento. `renderBrief` ganha uma opção que só o texto usa (decisão F).

### Módulo novo `src/compiler/lang/work.ts`

```ts
export function textStatus(ir: IR): ProjectStatus;          // evaluateStatus({ ir, implemented: new Map(), proposals: [], lock: null, evidence: { cases: [], exitCode: 0 }, mode: 'static' })
export function textWaves(ir: IR): string[][];              // waves(textStatus(ir)).waves
export function textPacket(ir: IR, id: string): string;     // fatia B
export function textBrief(ir: IR, id: string): string;      // fatia B
```

- `textPacket`: acha o item em `textStatus(ir).items`; sem item, lança `new AgenticError('state.item-not-found', \`work item ${id} not found\`)` (a mensagem do `packet`, `packet.ts:90-93`); devolve `renderPacket(item, itemSpecification(ir, item, []), 'agentic.config.ts')`.
- `textBrief`: `renderBrief({ packet: textPacket(ir, id), textModulePath: ir.modules[0]!.path })`; um `Error` que não seja `AgenticError` vindo de `renderBrief` é relançado como `new AgenticError('lang.brief-invalid', error.message)`, como `brief()` do bundle faz (`bundle/index.ts:540-551`). Com o pacote gerado aqui e sem regras do time, o único que pode sair é o do teto (`checkBudget`).
- O grafo usa `workItems(ir)` direto, sem função nova.

### Mudança em `renderBrief` (decisão F)

`BriefInput` ganha `readonly textModulePath?: string`. Sem ela, o brief é byte a byte o de hoje. Com ela:

- a linha "May change" (hoje em `briefs.ts:248`: `` `- May change: \`${facts.sourcePath}\` (only ${classItem ? 'the class' : 'the inside of the body'} of \`${facts.id}\`, same line count) and \`*.test.ts\` files.` ``) troca só o trecho `` \`${facts.sourcePath}\` `` por `` a \`*.ts\` file under \`${input.textModulePath}\` that declares \`${facts.id}\` ``; o resto da linha não muda;
- a linha "May not change" ganha, no fim da lista `FORBIDDEN`, o item `` business language files (`*.agentic`) ``.

### Comando `spec` (decisões C e D)

Uso: `agentic-ddd spec <file.agentic> [--ir | --graph | --next | --packet <item> | --brief <item>]` (a fatia A escreve só `[--ir | --graph | --next]`; a fatia B acrescenta as outras duas).

Ordem dentro de `specCommand`:

1. `parseArgs(args, { booleans: ['--ir', '--graph', '--next'], values: ['--packet', '--brief'], positionals: 1 })` (fatia A: `values: []`). Erro de `parseArgs`: como hoje, saída 2.
2. Contar as opções presentes (`--ir`, `--graph`, `--next` em `parsed.flags`; `--packet`, `--brief` em `parsed.values`). Mais de uma: `console.error` de `use only one of --ir, --graph, --next` (fatia A) ou `use only one of --ir, --graph, --next, --packet, --brief` (fatia B) seguido do uso, saída 2.
3. Só com `--packet` ou `--brief` (fatia B): `const rel = toPosix(relative(process.cwd(), resolve(file)))` (`toPosix` de `'../../compiler/ir'`, como o `spec.ts` já importa; `relative`, `resolve` e `isAbsolute` de `node:path`); se `rel === '..' || rel.startsWith('../') || isAbsolute(rel)` (o último cobre outro disco no Windows), `console.error` de `` `${file}: ${formatCoded({ code: 'lang.file-outside-root', message: 'the file is outside the current folder' })}` ``, saída 1.
4. Ler o arquivo e `checkLang`: como hoje (saída 1 com erro).
5. Saída: `--ir` como hoje; `--graph` `stableStringify(workItems(ir))`; `--next` uma linha por onda, `` `${n}. ${ids.join(', ')}` ``, como `src/cli/commands/state.ts:56-58`, com `\n` no fim; `--packet` `textPacket(ir, id)`; `--brief` `textBrief(ir, id)`; nenhuma opção, o modelo neutro como hoje. `AgenticError` lançado por `textPacket` ou `textBrief`: `` console.error(`${file}: ${formatCoded(error)}`) ``, saída 1.
6. Toda saída espera o `process.stdout.write`, como o `spec` já faz.

### Forma dos objetos de valor (decisões A e E)

Em `build-ir.ts`:

```ts
type ValueFields = ReadonlyMap<string, readonly Field[]>;   // nome do objeto de valor -> campos, de delta.valueObjects
const MAX_OPEN_VALUES = 5;          // decisão A: profundidade (nota 1 da #218)
const MAX_EXPANDED_FIELDS = 100;    // decisão A: tamanho por esquema (LIMITS.fields)
interface Expansion { readonly values: ValueFields; expanded: number }   // um por esquema

function zodOf(t: TypeExpr, x: Expansion, open: readonly string[] = []): ZodType
// 'ref': const fields = x.values.get(t.name);
//        se fields && !open.includes(t.name) && open.length < MAX_OPEN_VALUES
//           && x.expanded + fields.length <= MAX_EXPANDED_FIELDS:
//           x.expanded += fields.length; return z.object(shapeOf(fields, x, [...open, t.name]))
//        senão z.unknown()
// 'array' passa x e open adiante; 'primitive' como hoje.

function shapeOf(fields: readonly Field[], x: Expansion, open: readonly string[]): Record<string, ZodType>
// o laço que hoje está dentro de fieldsSchema (splitOptional, .optional())

function fieldsSchema(fields: readonly Field[], io: 'input' | 'output', values: ValueFields): JsonSchema
// z.object(shapeOf(fields, { values, expanded: 0 }, [])), z.toJSONSchema(…, { io }) sem registro, tirando $schema, como hoje
```

- `langIR` monta `values` uma vez (`new Map(delta.valueObjects.map((v) => [v.name, v.fields]))`) e passa a `eventOf` e `useCaseOf`, que ganham o parâmetro `values: ValueFields` e o repassam às três chamadas de `fieldsSchema` (hoje em `build-ir.ts:190`, `227`, `228`). A ordem de declaração dos objetos de valor no texto não importa: o mapa já tem todos quando a expansão começa.
- `valueObjectOf` e `IRValueObject` não mudam (decisão E1).
- O `buildIR` dos decorators não muda.

### Provas com o exemplo `orders` (`test/lang-orders.test.ts`)

Ajudantes novos, dentro do próprio arquivo de teste:

```ts
const VO = /^valueobject:/;
const withoutSource = (items: WorkItem[]) => items.map(({ source, ...rest }) => rest);
const textOnly = (waves: string[][]) => waves.map((w) => w.filter((id) => !VO.test(id))).filter((w) => w.length > 0);
const emptyWaves = (ir: IR) => waves(evaluateStatus({ ir, implemented: new Map(), proposals: [], lock: null, evidence: { cases: [], exitCode: 0 }, mode: 'static' })).waves;
const hashOf = (packet: string) => /--spec-hash ([a-f0-9]{64})/.exec(packet)![1];
```

| Fatia | Prova |
|---|---|
| A | `withoutSource(workItems(texto).filter((i) => !VO.test(i.id)))` é igual (`toEqual`) a `withoutSource(workItems(decorators))`; `textOnly(textWaves(texto))` é igual a `emptyWaves(decorators)` |
| B | para `entity:Order`, `method:Order.cancel`, `method:Order.confirm`: `hashOf(textPacket(texto, id))` é igual a `hashOf(await packet({ configPath: join(ROOT, 'agentic.config.ts'), item: id }))` (`packet` de `src/compiler/packet.ts`, o mesmo caminho do comando `packet` e do `verify`, com as propostas e o lock reais); para `usecase:cancel_order`, `usecase:confirm_order`, `usecase:create_order`, `operator:order-operator`: o teste fixa que diferem (guarda: quando a #216 fechar e eles passarem a coincidir, o teste avisa e é trocado) |
| C | `schemaShape` (já existe no arquivo) passa a descer em `items` de propriedade do tipo `array` e em propriedades do tipo `object`, devolvendo a mesma forma `{ properties, required }` aninhada; com isso a comparação da IR inteira passa a conferir `sku` (string), `quantity` (number, `integer` contado como `number`) e `unit_price` (number) dentro de `create_order.inputSchema.items` nos dois lados |

A IR dos decorators é lida com `analyzeProject` só no teste, como hoje.

## Alternativas descartadas

| Alternativa | Por que não |
|---|---|
| Ler o código para dar estado real aos itens do texto | Contraria "without TypeScript" (R5). |
| Gerar um `agentic.config.ts` temporário e chamar os comandos atuais | Carrega TypeScript e importa o domínio; e o domínio do texto pode não ter código. |
| Mudar `packet`, `next` e `status` para aceitar uma IR de fora | Mistura dois modos num comando que carrega o config (decisão D). |
| Uma função `textGraph` | Seria só outro nome de `workItems`. |
| Importar `renderPacket` de um módulo sem `project-state.ts`, para R5 valer pela estrutura | Mexe em `packet.ts` sem necessidade; o teste de aceite de R5 já prova. |

## Riscos

| Risco | Tratamento |
|---|---|
| `renderBrief` muda e o brief dos decorators muda junto | A opção é nova e opcional; a Task 4 roda `briefs.test.ts`, `test/agent-briefs.test.ts` e os testes de bundle sem atualizar snapshot. |
| A expansão muda o esquema de um caso de uso sem objeto de valor | A Task 6 tem um teste: o esquema do teste atual `schemas: input is lenient, output is strict, optional leaves required` (`build-ir.test.ts:194`) continua igual. |
| Entrada hostil multiplica a saída da expansão | Corte de ciclo, profundidade 5 e 100 campos expandidos por esquema. O limite de tamanho da entrada continua na #218. |
| Brief do texto passa do teto e não há como subir o teto sem config | Erro `lang.brief-invalid`, saída 1. O maior brief do `orders` tem cerca de 3200 tokens; um módulo bem maior pode passar. |
| O executor edita o `.agentic` | F2: "May change" aponta `*.ts` e "May not change" cita `*.agentic`. |
| Os núcleos de papel falam de "body" e de "`source` coordinates" | Limite conhecido até a etapa 4. |
| O `verify` de um item que só o texto tem nunca passa | Dito no Contexto (prévia) e nas decisões E e G; o pacote diz `declared (static: tests not run; never certifies done)`. |
| A prova da fatia B compara com o `packet()` real e quebra se uma proposta aberta passar a tocar `Order` no `orders` | Esperado: é o mesmo caso em que o `verify` recusaria o pacote do texto. Quem abrir essa proposta troca a lista de ids da prova. |
| Três PRs empilhadas | Cada fatia passa o gate sozinha; merge de baixo para cima, só com pedido do usuário. |

## Implementação

Caminhos relativos à raiz do repositório. Código, testes, mensagens e o ADR em inglês. `README.md` e `docs/ROADMAP.md` em português. `CHANGELOG.md`: seção `## [Não lançado]`, itens em inglês, no formato dos vizinhos.

Todo despacho de tarefa leva: a tarefa; as seções da linha "Seções" dela; "Termos usados neste plano"; "Regras que valem em toda tarefa de código"; as decisões A a H como o Fable as fechou; o número da sub-issue da fatia. Toda tarefa segue a ub-mode e o Ponytail.

### Regras que valem em toda tarefa de código

- Testes primeiro. Solução mínima; não redesenhar; divergência vai para a descrição da PR.
- Import de arquivo, nunca de pasta (`'../../compiler/lang/index'`): import de pasta quebra o `test:package`.
- Nada de `ts-pattern` em `src/`; ramificação com `switch` e `default` que lança.
- Toda chave literal `then` num objeto leva, na linha de cima, `// eslint-disable-next-line unicorn/no-thenable`.
- Teste novo fica ao lado da fonte (`src/**`); nenhum arquivo novo em `test/`, então `agentic.config.ts` não muda.
- Os testes do `spec` que mudam de pasta (`process.chdir`) voltam à pasta original num `finally`; os outros rodam com a pasta atual na raiz do repositório, como o `bun test` roda.
- Tarefa de lote paralelo roda só os testes dos próprios arquivos; `typecheck`, `lint` e a suíte ficam com o gestor, depois do lote.

### Fatia A: grafo e ondas do texto

### Task 1: ADR-0011

- Modelo: sonnet. Depende de: o Fable fechar as decisões.
- Origem: regra do gestor ("Decisão de desenho vira ADR com o número que o goal reservou"); R7, R8.
- Seções: "Contexto", "Decisões abertas", "Apêndice A".
- Arquivos: `docs/adr/ADR-0011.md` (criar).
- Em inglês, no formato do `ADR-0010.md` (título `# ADR-0011 — Graph, waves, packets and briefs from the business language`; Status `Accepted (decided on <data em que o Fable fechou>)`, Date, Related: ADR-0009, ADR-0010, issue #215; Context; Decisions com a tabela `| ID | Decision | Rejected alternatives |`; Consequences). As linhas D1 a D8 e as Consequences são as do Apêndice A, copiadas. Para uma decisão que o Fable fechou diferente da recomendação, a linha D troca a opção escolhida com a recomendada (o texto das duas está na tabela da decisão).
- Critério: `test -f docs/adr/ADR-0011.md && grep -c '^| D' docs/adr/ADR-0011.md` dá 8.

### Task 2: `textStatus` e `textWaves`

- Modelo: sonnet. Depende de: nada.
- Origem: R1, R2, R5.
- Seções: "Levantamento", "Desenho", "Módulo novo `src/compiler/lang/work.ts`" (só as duas primeiras funções).
- Arquivos: `src/compiler/lang/work.ts` (criar), `src/compiler/lang/work.test.ts` (criar), `src/compiler/lang/index.ts` (alterar: exportar as duas).
- Texto dos casos: o módulo `shop` do Apêndice C, passado por `checkLang(texto, { file: 'shop/shop.agentic' })`.
- Casos: todo item de `textStatus` tem `baseState` `declared`; `textWaves` do `shop` é `[["entity:Cart"], ["method:Cart.close"], ["usecase:close_cart"], ["operator:cart-operator"]]` (o método `static open` não vira item próprio: fica na entidade, como em `workItems`); o `shop` sem o caso de uso e sem o operator dá `[["entity:Cart"], ["method:Cart.close"]]`.
- Critério: `bun test src/compiler/lang/work.test.ts` passa.

### Task 3: `spec --graph` e `spec --next`, prova da fatia A

- Modelo: sonnet. Depende de: Task 2.
- Origem: R1, R2, R5, decisão D.
- Seções: "Comando `spec`" (passos 1, 2, 4, 5 e 6, com as opções da fatia A), "Provas com o exemplo `orders`" (ajudantes e linha A).
- Arquivos: `src/cli/commands/spec.ts`, `src/cli/commands/spec.test.ts`, `src/cli/usage.ts`, `test/lang-orders.test.ts` (alterar).
- `usage.ts`: a linha vira `  agentic-ddd spec <file.agentic> [--ir | --graph | --next]`.
- Casos em `spec.test.ts`: `--next` de `orders.agentic` sai 0 e imprime 4 linhas, a primeira `1. entity:Order, valueobject:CreateOrderProps, valueobject:OrderItem, valueobject:OrderItemInput`; `--graph` sai 0 e é JSON com 10 itens, de ids `entity:Order`, `method:Order.cancel`, `method:Order.confirm`, `operator:order-operator`, `usecase:cancel_order`, `usecase:confirm_order`, `usecase:create_order`, `valueobject:CreateOrderProps`, `valueobject:OrderItem`, `valueobject:OrderItemInput`; `--ir --next` sai 2; **teste de aceite de R5** (ver "Termos").
- `test/lang-orders.test.ts`: os ajudantes `VO`, `withoutSource`, `textOnly`, `emptyWaves` e a prova da linha A.
- Critério: `bun test src/compiler/lang src/cli test/lang-orders.test.ts` passa; `bun run agentic spec examples/orders/orders.agentic --next` sai 0.

Lote: a Task 1 pode rodar junto com a Task 2 (só documento). A Task 3 vai depois da Task 2.

### Fatia B: pacotes e briefs do texto

### Task 4: `textPacket`, `textBrief` e `textModulePath`

- Modelo: sonnet. Depende de: fatia A.
- Origem: R3, R4, decisões F e G; "Decisões que tomei", itens 2, 4 e 5.
- Seções: "Módulo novo `src/compiler/lang/work.ts`", "Mudança em `renderBrief`".
- Arquivos: `src/compiler/lang/work.ts`, `src/compiler/lang/work.test.ts`, `src/compiler/lang/index.ts`, `src/compiler/briefs.ts`, `src/compiler/briefs.test.ts`, `src/contracts/codes.ts`, `src/compiler/lang/tokens.test.ts` (alterar).
- `codes.ts`, no bloco `// lang`, em ordem alfabética: `'lang.brief-invalid': 'A brief built from the business language cannot be rendered (for example, it is over the token budget).'` e `'lang.file-outside-root': 'A business language file given to --packet or --brief is outside the current folder.'` (a Task 5 usa o segundo).
- Casos: o pacote de `method:Order.cancel` do `orders.agentic` tem `- State: declared (static: tests not run; never certifies done)` e a linha `verify --item method:Order.cancel --spec-hash <hash>` com o `specHash` do item; o brief do mesmo item tem `` May change: a `*.ts` file under `examples/orders` that declares `method:Order.cancel` `` e `` business language files (`*.agentic`) `` na linha "May not change"; item inexistente lança `AgenticError` com código `state.item-not-found`; `renderBrief` sem `textModulePath` devolve o mesmo texto de antes (os testes atuais de `briefs.test.ts` e o snapshot de `test/agent-briefs.test.ts` passam sem mudança); com `textModulePath: '.'` a linha diz `under \`.\`` (aceito: só acontece com o arquivo na raiz); o `shop` do Apêndice C com a descrição do operator, as instruções do operator e a descrição de `close_cart` trocadas por `'x'.repeat(9000)` (o Delta aceita até 10.000 por texto) dá, em `textBrief(ir, 'operator:cart-operator')`, um pacote de 29.471 caracteres (medido em `cc7fecd`), cerca de 7.900 tokens, e sai como `AgenticError` `lang.brief-invalid`.
- `src/compiler/lang/tokens.test.ts`: ao lado do teste que confere `lang.file-unreadable` em `ERROR_CODES`, conferir também `lang.brief-invalid` e `lang.file-outside-root`.
- Critério: `bun test src/compiler/lang/work.test.ts src/compiler/briefs.test.ts test/agent-briefs.test.ts src/compiler/bundle src/compiler/lang/tokens.test.ts` passa sem atualizar snapshot.

### Task 5: `spec --packet`, `spec --brief`, recusa fora da raiz, prova da fatia B

- Modelo: sonnet. Depende de: Task 4.
- Origem: R3, R4, R7, decisões C e D.
- Seções: "Comando `spec`" (todos os passos), "Provas com o exemplo `orders`" (ajudante `hashOf` e linha B).
- Arquivos: `src/cli/commands/spec.ts`, `src/cli/commands/spec.test.ts`, `src/cli/usage.ts`, `test/lang-orders.test.ts` (alterar).
- `usage.ts`: a linha vira `  agentic-ddd spec <file.agentic> [--ir | --graph | --next | --packet <item> | --brief <item>]`.
- Casos em `spec.test.ts`: `--packet method:Order.cancel` sai 0 e tem `` - ID: `method:Order.cancel` ``; `--brief method:Order.cancel` sai 0 e tem `` a `*.ts` file under `examples/orders` ``; `--packet ghost` sai 1 com `[state.item-not-found]`; `--packet a --brief b` sai 2; numa pasta temporária `t` com `t/x.agentic` (o `shop` do Apêndice C) e `process.chdir` para `t/sub`, `--packet entity:Cart ../x.agentic` sai 1 com `[lang.file-outside-root]` e `--next ../x.agentic` sai 0; **teste de aceite de R5 para o pacote e o brief**: na pasta temporária só com a cópia de `orders.agentic` (como na Task 3), `--packet method:Order.cancel orders.agentic` e `--brief method:Order.cancel orders.agentic` saem 0.
- `test/lang-orders.test.ts`: o ajudante `hashOf` e a prova da linha B.
- Critério: `bun test src/compiler/lang src/cli test/lang-orders.test.ts` passa; `bun run agentic spec examples/orders/orders.agentic --brief usecase:create_order` sai 0.

### Fatia C: forma dos objetos de valor e documentos

### Task 6: expansão dos objetos de valor no esquema

- Modelo: sonnet. Depende de: fatia B.
- Origem: R6, decisão A.
- Seções: "Decisões abertas" (A, com o exemplo), "Forma dos objetos de valor".
- Arquivos: `src/compiler/lang/build-ir.ts`, `src/compiler/lang/build-ir.test.ts` (alterar).
- Texto: o `shop-money` do Apêndice C (conferido no `checkLang`); os outros casos trocam ou acrescentam objetos de valor nele.
- Valores exatos (medidos com o zod 4.6 em `cc7fecd`): `inputSchema` igual (`toEqual`) a `{"type":"object","properties":{"items":{"type":"array","items":{"type":"object","properties":{"amount":{"type":"number"},"note":{"type":"string"}},"required":["amount"]}}},"required":["items"]}`; `outputSchema` igual a `{"type":"object","properties":{"items":{"type":"array","items":{"type":"object","properties":{"amount":{"type":"number"},"note":{"type":"string"}},"required":["amount"],"additionalProperties":false}}},"required":["items"],"additionalProperties":false}`; o `payloadSchema` do evento igual ao `outputSchema`.
- Outros casos: `value Node "…" { next?: Node }` usado num evento termina, e `next` dentro do primeiro `Node` é `{}`; seis objetos de valor encadeados (`A` com campo `B`, … , `F` com campo `string`) expandem até o quinto e o sexto vira `{}`; um caso de uso com dois campos do tipo `Big` (objeto de valor com 60 campos `string`) expande o primeiro e deixa o segundo `{}` (60 + 60 passa de 100); campo tipado por entidade continua `{}`; o teste `schemas: input is lenient, output is strict, optional leaves required` continua passando sem mudança; `valueObjects[0]` não tem chave nova.
- Critério: `bun test src/compiler/lang src/compiler/ir.test.ts` passa; `bun run agentic compile --check` passa.

### Task 7: prova da forma e documentos da etapa

- Modelo: sonnet. Depende de: Task 6.
- Origem: R6; regra do gestor ("A última fatia atualiza `docs/ROADMAP.md`, `README.md` e `CHANGELOG.md`").
- Seções: "Provas com o exemplo `orders`" (linha C), "Apêndice B".
- Arquivos: `test/lang-orders.test.ts`, `src/cli/commands/spec.test.ts`, `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md` (alterar).
- `test/lang-orders.test.ts`: hoje `schemaShape` devolve `{ properties: [nome, tipo][] ordenado por nome, required: string[] ordenado }`. Passa a devolver, para uma propriedade com `type` `array` cujo `items` tem `properties`, a entrada `[nome, 'array', schemaShape(items)]`, e para uma com `type` `object` e `properties`, `[nome, 'object', schemaShape(propriedade)]`; as outras continuam `[nome, tipo]`. Acrescentar a guarda explícita: na IR do texto normalizada, `create_order.inputSchema.properties` contém `['items', 'array', { properties: [['quantity', 'number'], ['sku', 'string'], ['unit_price', 'number']], required: ['quantity', 'sku', 'unit_price'] }]`.
- `spec.test.ts`: `--packet usecase:create_order` tem `"sku"`, `"quantity"` e `"unit_price"`.
- `README.md`, `CHANGELOG.md` e `docs/ROADMAP.md`: os textos do Apêndice B, com os números das sub-issues da tabela "Fatias".
- Critério: `bun test src/cli test/lang-orders.test.ts` passa; `grep -c "ADR-0011" docs/ROADMAP.md` dá 1 ou mais; `bun run lint` passa.

### Conferência final de cada fatia (ponta a ponta)

1. `bun run typecheck` e `bun run lint`.
2. `bun test --path-ignore-patterns='test/evals-*'`.
3. `bun run agentic spec examples/orders/orders.agentic` e `--ir` saem 0; a partir da fatia A, `--graph` e `--next`; a partir da B, `--packet` e `--brief` de um item de cada camada (`entity:Order`, `method:Order.cancel`, `usecase:create_order`, `operator:order-operator`, `valueobject:OrderItem`).
4. `bun run agentic compile --check`, `bun run agentic verify 0001` (`done`), `bun run build`, `bun run test:package`, `bun run skills:install --check`, `bun test test/evals-verification-scope.test.ts`.
5. O job `evals` fica para o CI de cada PR.

## Execução

1. **Decisões.** O Fable fecha A a H. Escolha diferente da recomendada muda as tarefas como cada decisão diz.
2. **Sub-issues.** Já criadas e ligadas à #215 (#232, #233, #234, tabela "Fatias"). Se o Fable fechar A ou E diferente da recomendação, editar a #234 (e a #233, para F ou G).
2a. **Base.** As citações e medições são de `cc7fecd` (`origin/main` em 2026-12-01). Antes da Task 1, atualizar `origin/main` e, se ela andou, conferir de novo as citações das tarefas da fatia (`git diff cc7fecd origin/main --stat -- src test examples`).
3. **Local de trabalho.** Worktree por fatia em `.claude/worktrees/`, a da fatia A criada de `origin/main` atualizada pelo fetch HTTPS; cada fatia seguinte, da branch da anterior.
4. **SDD** com este plano (tarefas com título `### Task N:`), uma tarefa por subagente, modelo explícito no despacho, revisão depois de cada uma.
5. **Ao fechar cada fatia:** conferência final; `crapper`, `dryer` e `mutator` nos arquivos do diff, um por vez e sob `flock /tmp/agentic-ddd-medicao.lock` (apagar `coverage/`, `.metrics/` e `target/` antes do commit); `security-audit` focada no diff (a fatia B muda a regra de caminho e o que o brief manda o executor mudar); `code-review` local no diff. PR com base na branch da fatia anterior (a fatia A contra a `main`), com "empilhada sobre #N", requisitos atendidos, o que vai além deles e a seção "ub-mode".
6. **Depois de cada PR:** acompanhar CI e revisões. Merge só com pedido do usuário, de baixo para cima.
7. **No fim:** comentário "Decisões para revisão" na #215; `claude-md-management:revise-claude-md`.

## Revisão do plano

Revisão EGM em 2026-12-01, duas rodadas, revisores em paralelo e sem o contexto da sessão: zoom-out e design (opus); comprehension, implementation-readiness e codebase-details (sonnet).

Rodada 1 (os cinco): 1 bloqueio (implementation-readiness); zoom-out deu GO, os outros quatro NO-GO por achados maiores.

- **Bloqueio (corrigido):** o texto do ADR dependia das escolhas do Fable e o operário teria de inventá-lo. Agora o Apêndice A traz as oito linhas para as recomendações, e a Task 1 diz como trocar uma linha se a escolha for outra.
- **Mudanças de desenho aceitas** (zoom-out e design, cada um por conta própria):
  - A recomendação da decisão A passou de definições com nome (`$defs`) para expansão por extenso (A1), porque `$defs` quebrava de vez a igualdade de `specHash` com os decorators, que escrevem por extenso (`src/contracts/ir.ts:224`);
  - a decisão E passou de E2 para E1, porque a chave `schema` só no texto mudaria o `specHash` de todo item que contém ou referencia o objeto de valor (`item-spec.ts:146-153`);
  - as tabelas A e E ganharam a coluna "Igualdade de `specHash`";
  - o brief do texto diz "a `*.ts` file under …" e proíbe `*.agentic` (antes, "the file under …" também descrevia o próprio texto);
  - o Contexto passou a dizer que, sem código, o pacote é prévia e o `verify` não passa.
- **Precisão aceita:** termos definidos (Fable, gestor, Delta, lock, `irHash`, ub-mode, SDD, EGM); teste de aceite de R5 escrito uma vez, no começo; exemplo do esquema antes e depois; assinaturas da expansão (`zodOf`, `shapeOf`, `fieldsSchema`, o mapa de objetos de valor); ajudantes das provas e quem os escreve; ordem dos passos do `spec` e onde fica a checagem de opções exclusivas; uso do CLI só com as opções que a fatia entrega; texto exato do `README.md`, do `CHANGELOG.md` e do `docs/ROADMAP.md` (Apêndice B); citações corrigidas (`graph.ts:31-111`, `implementation.ts:9`, `neutral.ts:317`); `textGraph` removida (seria outro nome de `workItems`); recusa de arquivo fora da pasta só em `--packet` e `--brief`, sem mudar `spec` e `--ir`; recusa com `rel === '..' || rel.startsWith('../')`.
- **Rejeitados, com o motivo:**
  - atualizar a skill `skills/agentic-ddd` com os modos novos: ela ensina o fluxo sobre o código, a #215 não pede, e volta na etapa 4 (ficou em "Não objetivos");
  - importar `renderPacket` de um módulo sem `project-state.ts`, para R5 valer pela estrutura: mexe em `packet.ts` sem necessidade, e o teste de aceite prova;
  - tratar a pasta do módulo `.` no brief: só acontece com o arquivo na raiz, e o texto `under \`.\`` é correto.

Rodada 2 (reexecutados o implementation-readiness, que bloqueou, e, porque o desenho mudou, o design e o codebase-details): os três deram GO, sem bloqueio.

- **Corrigidos:** o texto do módulo `shop` dos testes (Apêndice C, conferido no `checkLang`); os valores exatos do esquema da Task 6, medidos no zod; a forma nova de `schemaShape`; o erro do brief passou a `lang.brief-invalid` (genérico, como o `bundle.brief-invalid`), para não rotular outra falha de `renderBrief` como teto; a linha do `README.md` no fim (lista "Roadmap"); testes dos dois códigos novos em `tokens.test.ts`;
  - a igualdade de `specHash` vale só sem proposta aberta nem obrigação do lock no item (o `verify` usa `stateContext`, `verify/item.ts:173`); dito no Contexto, em G, no ADR e no `README.md`, e a prova da fatia B compara com o `packet()` real (conferido em `cc7fecd`: igual em `entity:Order`, `method:Order.cancel`, `method:Order.confirm`; diferente em `usecase:create_order` e `operator:order-operator`);
  - teto de tamanho na expansão (100 campos por esquema), porque só a profundidade deixava cerca de 100^5 nós possíveis, e a expansão roda em todo modo do `spec`;
  - brief do operator medido com o `items` expandido: 13253 caracteres, cerca de 3314 tokens;
  - teste de aceite de R5 também para `--packet` e `--brief`; F2 supõe o texto na pasta do módulo; H2 sugerida para a etapa 4.

Comprehension, reexecutado depois das correções da rodada 2: GO, sem bloqueio. Corrigidos: a linha "May change" escrita por inteiro; frase de abertura no Contexto, ponto 2; sub-issues já criadas (Execução, passo 2); passo de conferir a base antes da Task 1; "gate" e "regra do gestor" definidos; G1 diz que a igualdade pede A1 e a #216; formato da resposta do Fable. Rejeitado: tirar esta seção do meio do plano (o molde da etapa 2 a mantém aqui); o "`main` atual `34af0f9`" que ele citou é o `main` local atrasado; a base é `origin/main` `cc7fecd`.

O que não conferi: a expansão recursiva e o teto de tamanho rodando no `langIR` (a Task 6 tem os testes); o tamanho de um brief de módulo grande; os números de linha depois de `cc7fecd`.

## Apêndice A: texto do ADR-0011 (para as recomendações)

Context (um parágrafo): phase 3 (#215) compiles the work graph, waves, packets and briefs from the business language text. The IR already comes from the text (ADR-0010 D1). Every one of the four outputs is a function of the IR once the state is "nothing implemented"; only that state needed the configuration, the domain code, the tests, the proposals and the lock.

| ID | Decision | Rejected alternatives |
|---|---|---|
| D1 | **Value objects are expanded inline in field schemas built from the text**, the shape the decorators write; the expansion stops at a value object already open on the path (cycle), after 5 open value objects, and once a schema has expanded 100 value object fields; there the field becomes "any value" as before. Keeps `specHash` parity with the decorators. | Named definitions (`$defs`/`$ref`): parity with the inline decorator schemas is lost for good. Fields on the IR value object with a reference in the field: changes the decorator IR, the lock and every `specHash` with a value object. The packet reading the Delta: a contract only the text has. |
| D2 | **The printed spec stays without operators and relations**; they show in `spec --ir`, in the waves and in the packets. | Adding them to the neutral model: changes every bundle's neutral model and its snapshots. |
| D3 | **`source` and the module path are relative to the current folder**; `--packet` and `--brief` refuse a file outside it (`lang.file-outside-root`). | A `--root` option: one more argument. The folder of the nearest `agentic.config.ts`: the printed `verify` command is relative to the current folder. |
| D4 | **The text outputs are options of `spec`**: `--graph`, `--next`, `--packet <item>`, `--brief <item>`, one at a time. | A `--text` option on `next` and `packet`: two modes with flags that do not combine. A new `text` command. |
| D5 | **Value objects declared only in the text stay work items**, and their packet has no fields, as the decorators' packet. | A `schema` key on the text IR value object: breaks `specHash` parity for every item that contains or references it. Leaving them out of the graph. |
| D6 | **The text brief lets the executor change "a `*.ts` file under `<module path>` that declares `<id>`"** and forbids `*.agentic` files; the module path is the folder of the text file, so the text must sit in the module folder. | The text file as the file to change. No text brief before phase 4. |
| D7 | **The text packet keeps the `verify` command**, with `--config agentic.config.ts`; it passes only when the code exists, says the same as the text, and no open proposal or lock addition adds obligations to the item (the text path has neither). | Dropping the line: the brief parser requires it, and the item could not be proved. |
| D8 | **Rule examples stay out of the text packet and brief in this phase.** | A brief section with the examples. Examples as packet criteria: new test obligations and no `specHash` parity. |

Consequences:
- Every text item is `declared`; the text outputs never certify anything.
- No team rules and the default token budget in the text brief; a brief over it fails with `lang.brief-invalid`.
- In `orders`, the text and decorator packets have the same `specHash` for `entity:Order`, `method:Order.cancel` and `method:Order.confirm`; the use cases and the operator differ until field constraints reach the text (#216).
- The role cores still speak of bodies and `source` coordinates; revisit in phase 4.
- The expansion is capped per schema (cycle, depth 5, 100 expanded fields); the input size limits stay in #218.

## Apêndice B: textos dos documentos (fatia C)

`README.md`, seção "Linguagem de negócio", depois do bloco do `spec --ir`:

````md
O mesmo arquivo dá o trabalho que o texto cria, sem ler código TypeScript do domínio:

```bash
bun run agentic spec examples/orders/orders.agentic --graph      # itens de trabalho e dependências (JSON)
bun run agentic spec examples/orders/orders.agentic --next       # ondas: a ordem do trabalho
bun run agentic spec examples/orders/orders.agentic --packet method:Order.cancel
bun run agentic spec examples/orders/orders.agentic --brief method:Order.cancel
```

Todo item sai como `declared`: o texto não diz o que já foi implementado. Quando o código já existe e diz o mesmo que o texto, e nem uma proposta aberta nem uma mudança já aplicada (registrada no lock) acrescenta obrigação ao item, o pacote tem o mesmo `specHash` do pacote dos decorators, e o `verify` impresso nele aceita o código. Num módulo sem código, pacote e brief são uma prévia. `--packet` e `--brief` recusam arquivo fora da pasta atual. Ver [ADR-0011](docs/adr/ADR-0011.md).
````

`CHANGELOG.md`, em `## [Não lançado]`, no topo, três itens (`#A`, `#B`, `#C` são #232, #233 e #234):

```md
- Value objects in field schemas built from the business language are expanded inline, the shape the decorators write, so packets from the text show the fields of `items` and keep the same `specHash` as the decorators where both say the same; expansion stops at a cycle, after 5 nested value objects and after 100 expanded fields per schema (#C).

- `agentic-ddd spec <file.agentic> --packet <item>` and `--brief <item>` print the packet and the executor brief of an item from the text, with no TypeScript loaded; the brief points the executor at a `*.ts` file under the module folder and forbids `*.agentic` files. Both refuse a file outside the current folder (`lang.file-outside-root`) (#B).

- `agentic-ddd spec <file.agentic> --graph` and `--next` print the work items and the waves of a module written in the business language, without loading `agentic.config.ts` or the domain code; every item is `declared` ([ADR-0011](docs/adr/ADR-0011.md)) (#A).
```

`README.md`, lista "Roadmap" do fim, item **Linguagem de negócio**: trocar "(etapas 1 e 2 entregues; as seguintes são proposta)" por "(etapas 1 a 3 entregues; as seguintes são proposta)" e, depois do link do ADR-0010, acrescentar ", o [ADR-0011](docs/adr/ADR-0011.md)".

`docs/ROADMAP.md`, seção "Frente proposta — Linguagem de negócio", parágrafo abaixo da tabela: trocar "As etapas 1 e 2 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md)). As etapas 3 a 6 são direção" por "As etapas 1, 2 e 3 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md), a 3 no [ADR-0011](adr/ADR-0011.md)). As etapas 4 a 6 são direção".

## Apêndice C: o módulo `shop` dos testes

Conferido em `cc7fecd`: passa no `checkLang` e dá as ondas da Task 2.

```
module shop

entity Cart "Um carrinho." {
  states open | closed
  static open(id: string): Cart "Abre um carrinho."
  close() "Fecha o carrinho." {
    open -> closed
  }
}

usecase close_cart "Fecha um carrinho." {
  when "Quando o cliente termina."
  uses Cart.close
}

operator cart-operator "Opera carrinhos." {
  instructions "Feche carrinhos."
  can close_cart
}
```

Variante `shop-money` (Task 6), também conferida em `cc7fecd`:

```
module shop

entity Cart "Um carrinho." {
  states open | closed
  static open(id: string): Cart "Abre um carrinho."
  close() "Fecha o carrinho." {
    open -> closed
  }
}

value Money "Um valor." {
  amount: number
  note?: string
}

event CartClosed of Cart "Fechado." {
  items: Money[]
}

usecase close_cart "Fecha um carrinho." {
  when "Quando o cliente termina."
  input {
    items: Money[]
  }
  output {
    items: Money[]
  }
  uses Cart.close
}

operator cart-operator "Opera carrinhos." {
  instructions "Feche carrinhos."
  can close_cart
}
```
