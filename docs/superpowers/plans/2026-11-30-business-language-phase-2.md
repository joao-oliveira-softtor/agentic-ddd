> Situação: entregue nas PRs #226, #227, #228 e #229 (merge em 2026-12-01). Este é o plano aprovado em 2026-11-30, guardado como registro; o que mudou na execução está nas descrições das PRs e no comentário final da #214.

# Plano: linguagem de negócio, etapa 2 (vocabulário completo, IR a partir do texto, língua do negócio)

## Contexto

A etapa 1 (issue #213, PR #220, já na `main`) entregou o comando `agentic-ddd spec <arquivo.agentic>`: ele lê um módulo escrito em texto, valida sem executar TypeScript e imprime a spec. O texto cobre só entidades, objetos de valor e eventos, os tipos são os do programador (`string`, `T[]`) e os erros falam "Delta" e "PascalCase".

A etapa 2 (issue #214) completa o vocabulário (casos de uso, ports, operators e relações entre entidades) e troca tipos e mensagens de erro por palavras que uma pessoa de negócio entende. Três decisões suas, de 30/11/2026, mudam o desenho que o roteiro previa:

1. O texto passa a montar a **IR direto** (a mesma estrutura que os decorators produzem), em vez de guardar operators e relações à parte.
2. As palavras novas são as **curtas** (`quando`, `exceto`, `pode`, `aprovação`).
3. As mensagens de erro da linguagem saem em **inglês e em português**.

Este plano substitui o da etapa 1 neste arquivo. O que a etapa 1 decidiu está no ADR-0009, na issue #213, no código de `src/compiler/lang/` e na seção "Linguagem de negócio" do `README.md`.

## Termos usados neste plano

- **IR**: a representação intermediária do domínio, um JSON com módulos, entidades, objetos de valor, eventos, ports, casos de uso e operators. Tipos em `src/contracts/ir.ts`. Hoje só nasce dos decorators (função `buildIR`).
- **Operator**: o agente de IA de um módulo. Tem instruções, a lista de casos de uso que pode executar e a lista dos que pedem aprovação humana.
- **Delta**: o JSON de uma proposta de mudança (`src/compiler/delta/schema.ts`). Já cobre entidades, objetos de valor, eventos, **ports e casos de uso**. Não cobre operators nem relações.
- **base**: a IR do commit sobre o qual um Delta se aplica. A linguagem valida sempre sem base (o arquivo descreve o módulo inteiro).
- **`validateDelta`**: valida um Delta sem TypeScript e devolve erros com `path` (ex.: `useCases[0].uses[1]`).
- **`validate`** (`src/compiler/validate.ts`): as regras da IR (operator, relações, raiz de port). Recebe a IR e um registro dos decorators; com um registro vazio, só as regras da IR rodam.
- **Modelo neutro**: a spec impressa pelo `spec` (`neutralModel` em `src/compiler/bundle/neutral.ts`).
- **Mapa de posições**: o que o parser devolve, de caminho (`entities[0].states[1]`) para linha e coluna.
- **Mensagem canônica**: a mensagem em inglês que o léxico, o parser, o `validateDelta` e o `validate` produzem hoje. A troca para a língua do negócio é feita depois, numa tabela só.
- **Relações**: `contains` (uma entidade contém outra entidade ou um objeto de valor; a entidade contida deixa de ser raiz) e `references` (uma entidade cita outra entidade).
- **Fatia**: uma PR pequena com a própria sub-issue. A etapa 2 tem quatro, empilhadas.
- **D13 do ADR-0007** e **D3 do ADR-0009**: texto gerado pelo framework só em inglês. A decisão 3 acima abre uma exceção só para as mensagens de erro da linguagem.
- **`agentic verify 0001`**: confere a mudança `0001` (a que criou o `orders`); faz parte do CI e tem de devolver `done`.
- **scratchpad**: a pasta temporária da sessão, fora do repositório.

## Requisitos (com a origem)

| # | Requisito | Origem |
|---|---|---|
| R1 | Casos de uso, ports, operators e relações na linguagem | issue #214: "Full vocabulary in the business language: use-cases, ports, operators and relations between entities" |
| R2 | Nomes de tipo na língua do negócio | issue #214: "Type names and error messages in business wording, so a business person writing alone is not stopped by programmer vocabulary" |
| R3 | Mensagens de erro na língua do negócio | a mesma frase da issue #214 |
| R4 | O texto monta a IR direto | sua resposta "Montar a IR direto do texto", 30/11/2026 |
| R5 | Palavras curtas: `caso-de-uso`, `quando`, `exceto`, `entrada`, `saída`, `usa`, `emite`, `operador`, `instruções`, `pode`, `aprovação`, `contém`, `referencia` | sua resposta "Curtas (Recomendado)", 30/11/2026, com o exemplo que você viu |
| R6 | Mensagens em português quando o arquivo começa com a palavra em português, em inglês quando começa com `module` | sua resposta "Inglês e português", 30/11/2026 |
| R7 | Aceitar marcas combinantes em nomes (`\p{M}`) | comentário da issue #214, nota (1) |
| R8 | Conferir a ordem dos erros que caem na mesma posição, agora com os caminhos novos | comentário da issue #214, nota (2) |

A issue #214 diz "Direction only": ela não lista exclusões. As exclusões abaixo são minhas, cada uma com o motivo.

## Objetivos

1. Escrever casos de uso, ports, operators e relações num arquivo `.agentic`, nas duas línguas.
2. Montar a IR a partir do texto e provar, com o `orders`, que ela é igual à dos decorators no que o texto consegue dizer.
3. Aceitar tipos amigáveis (`text`, `list of OrderItem`, `texto`, `lista de OrderItem`).
4. Mensagens de erro sem termo de programador, em inglês ou português conforme a primeira palavra do arquivo.
5. Registrar as decisões num ADR novo (ADR-0010).

## Não objetivos

- Grafo, ondas, pacotes e briefs a partir do texto (etapa 3, #215). Gerar TypeScript (etapa 4, #216). Texto no servidor MCP e limites de tamanho (etapa 6, #218).
- Mostrar operators e relações na spec impressa sem `--ir`: eles aparecem na IR. Se a spec deve mostrá-los, é assunto da etapa 3.
- Dizer qual lista estourou o limite. Era um achado adiado da revisão da etapa 1, mas não está escrito na #214; fica uma mensagem genérica e eu anoto o pedido na #218.
- Mostrar o código do caractere invisível na mensagem `unknown character` (anotado na #218).
- Regras (`rule`) em caso de uso e em objeto de valor, e adapters. A IR tem lugar para eles, mas a #214 não os cita.
- `limits` e `model` do operator: saem com os padrões do framework (`DEFAULT_LIMITS`, `'default'`).
- Mudar o `validateDelta`, o `validate`, o gerador de código, o servidor MCP ou o exemplo `orders` em TypeScript.
- Traduzir qualquer outro texto do framework: a spec, os briefs e a mensagem de arquivo ilegível continuam em inglês.
- Trocar os tipos do `orders.agentic` pelos amigáveis.

## Limites conhecidos

- **Regras de entrada não cabem no texto.** Um campo tem só nome, tipo e se é opcional. `min(1)`, valor fixo e descrição de campo, que o `orders` tem hoje, ficam de fora. Anotado na #216, porque pesa quando o código for gerado do texto.
- **A IR do texto tem objetos de valor que a dos decorators não tem.** `OrderItem`, `CreateOrderProps` e `OrderItemInput` são `interface` sem decorator no código; o texto precisa declará-los como `value`. A prova tira essa chave antes de comparar, e o ADR-0010 diz isso.
- **Tipo que é nome de entidade ou de objeto de valor vira "qualquer valor" no esquema da IR** (`{}`), como o gerador de código já faz (`z.unknown()`). `Date` vira texto no formato de data e hora.
- O Delta só acrescenta e os nomes são ASCII (limites da etapa 1). R7 muda só o léxico: um estado pode ter marca combinante; nome de entidade, método e campo continua ASCII.
- Erros que vêm das regras da IR (passo 3 da validação) apontam para a linha da declaração (a palavra `operator`, `entity` ou `port`). Com duas declarações na mesma linha, apontam para a primeira palavra da linha.
- `source` e `modules[].path` da IR do texto são relativos à pasta em que o comando roda. A etapa 3 decide a raiz.
- O tipo de retorno `void` é impresso como `nothing` na spec, e o texto não tem como escrevê-lo: basta omitir o tipo.

## Fatias (uma PR e uma sub-issue cada)

| Fatia | Entrega | Requisitos | Tarefas | Depende de | Sub-issue |
|---|---|---|---|---|---|
| A | IR a partir do texto para o vocabulário da etapa 1; `spec --ir`; prova IR contra IR; ADR-0010 | R4 | 1, 2, 3 | nada | #222 |
| B | Casos de uso e ports no texto | R1 (parte), R5, R8 | 4, 5 | A | #223 |
| C | Operators e relações no texto | R1 (resto), R5 | 6, 7, 8 | B | #224 |
| D | Tipos amigáveis e mensagens na língua do negócio | R2, R3, R6, R7 | 9, 10, 11 | C | #225 |

Motivo dos cortes: regra sua de PR pequena com um assunto. A ordem segue a dependência: o operator cita casos de uso, e a tabela de mensagens precisa conhecer todas as mensagens das fatias anteriores. A fatia D tem um assunto só, a língua do negócio: R2 e R3 vêm da mesma frase da issue. As PRs são empilhadas (a base de cada uma é a branch da anterior). O CI roda em toda PR (`on: pull_request` sem filtro de branch).

## Plano técnico

### O que já existe e é reaproveitado

- `tokenize`, `parseLang`, `checkLang`, `positionOf`, `KEYWORDS` em `src/compiler/lang/`.
- No `Parser` de `src/compiler/lang/parse.ts`: `keywordList` e `nameList` (palavra seguida de nomes com separador, com a mensagem de repetição e as posições `caminho` e `caminho[n]`), `phrase` (palavra e texto), `declared` (palavra e nome da declaração), `fields` (campos entre chaves), `field`, `type`, `params`.
- `validateDelta`, `parseType` e `splitOptional` em `src/compiler/delta/schema.ts`: o Delta já aceita `ports` e `useCases`; o parser de hoje é que os deixa vazios.
- `neutralModel` e `PRIMITIVE_NAMES` em `src/compiler/bundle/neutral.ts`.
- `validate(ir, registry, root)` em `src/compiler/validate.ts` e `Registry` de `@agentic-ddd/decorators`: com `new Registry()` os laços sobre o registro não rodam e sobram as regras da IR.
- `z.toJSONSchema` do zod, chamado como a função interna `schema()` de `src/contracts/ir.ts` chama (tirando a chave `$schema`), e o mapa de tipos do gerador (`zodOf` em `src/compiler/delta/render.ts`).
- `DEFAULT_LIMITS` de `@agentic-ddd/decorators`; `byId`, `compareStrings` e `stableStringify` de `src/compiler/canonical.ts`; `toPosix` de `src/contracts/ir.ts`.
- `analyzeProject` de `src/compiler/compile.ts` (a IR dos decorators, usada na prova).

Conferido em 30/11/2026, rodando só em memória: os Deltas dos Apêndices A e B passam no `validateDelta`; `validate` com registro vazio devolve lista vazia para a IR do `orders` e para uma IR com port e relações escrita à mão, e acusa raiz de port contida e aprovação fora da lista quando devia; mensagens do zod 4.6 para lista e texto grandes demais (`Too big: expected array to have <=N items`, `Too big: expected string to have <=N characters`). O `spec` já carrega o `validate.ts` e a biblioteca `typescript` hoje, porque `delta/schema.ts` importa `KEBAB` e `PASCAL` dele.

### Desenho

```
arquivo .agentic
   │ tokenize, parseLang          (fatias B, C e D estendem)
   ▼
 Delta candidato + extras (relações, operators) + mapa de posições
   │ validateDelta                (já existe; não muda)
   │ checkExtras                  (fatia C: nomes citados que não existem ou repetidos)
   ▼
 Delta válido e extras válidos
   │ langIR                       (fatia A: novo)
   ▼
 IR ── validate(ir, registro vazio)   (fatia C: regras de operator, relação e raiz de port)
   │
   ├─► spec: o modelo neutro (como na etapa 1)
   └─► spec --ir: a IR

 Em qualquer erro: localize(erro, língua do arquivo)   (fatia D)
```

O Delta continua sendo o validador do que ele cobre e a fonte do modelo neutro. Ele deixa de ser o caminho até a IR. Motivo de manter: são cerca de 40 conferências prontas (nomes, tipos, referências, eventos de caso de uso) que eu teria de reescrever.

`validate` só roda depois que o Delta e os extras passam. Nesse ponto ele só pode acusar o que os dois não conferem: operator, relações e raiz de port contida. Assim nenhum erro sai duas vezes.

### Gramática

A da etapa 1, que não muda (implementada em `parse.ts`):

```
arquivo    = modulo declaracao*
modulo     = MODULE NOME
entidade   = ENTITY NOME TEXTO "{" membro* "}"
estados    = STATES NOME ("|" NOME)*
regra      = RULE NOME TEXTO exemplo+
exemplo    = EXAMPLE GIVEN TEXTO WHEN TEXTO THEN TEXTO
metodo     = [STATIC] NOME "(" [param ("," param)*] ")" [":" TIPO] TEXTO ["{" clausula* "}"]
clausula   = transicao | emite | regra
param      = NOME ["?"] ":" TIPO
valor      = VALUE NOME TEXTO "{" campo* "}"
evento     = EVENT NOME OF NOME TEXTO "{" campo* "}"
campo      = NOME ["?"] ":" TIPO
```

O que a etapa 2 acrescenta ou troca:

```
declaracao = entidade | valor | evento | porta | casodeuso | operador

membro     = metodo | estados | regra | contem | referencia            (fatia C)
contem     = CONTAINS NOME ("," NOME)*
referencia = REFERENCES NOME ("," NOME)*

porta      = PORT NOME OF NOME TEXTO "{" assinatura* "}"               (fatia B)
assinatura = NOME "(" [param ("," param)*] ")" [":" TIPO] TEXTO

casodeuso  = USECASE NOME TEXTO "{" parte* "}"                          (fatia B)
parte      = WHEN TEXTO | UNLESS TEXTO
           | INPUT "{" campo* "}" | OUTPUT "{" campo* "}"
           | USES metodoref ("," metodoref)*
           | EMITS NOME ("," NOME)* | NEEDS NOME ("," NOME)*
metodoref  = NOME "." NOME

operador   = OPERATOR NOME TEXTO "{" opparte* "}"                       (fatia C)
opparte    = INSTRUCTIONS TEXTO | CAN NOME ("," NOME)* | APPROVAL NOME ("," NOME)*

TIPO       = LIST OF TIPO | NOME ("[" "]")*                             (fatia D)
```

- O léxico ganha o sinal `.` (fatia B). Hoje `.` dá `unknown character`.
- **Cada parte aparece no máximo uma vez** por caso de uso, e cada `opparte` por operator; `contains` e `references`, uma vez por entidade.
- **Obrigatórias:** `when` no caso de uso; `instructions` e `can` no operator. As outras são opcionais.
- **Ordem livre** entre as partes.

Como o parser decide (as palavras continuam não reservadas):

- **Declaração:** pela primeira palavra: `ENTITY`, `VALUE`, `EVENT`, `PORT`, `USECASE`, `OPERATOR`.
- **Membro da entidade**, nesta ordem: (1) `NOME` seguido de `(` é método; (2) `STATIC NOME (` é método estático; (3) `STATES`; (4) `RULE`; (5) `CONTAINS`; (6) `REFERENCES`; (7) `}` fecha. Um método chamado `contains` continua sendo método, pela regra 1.
- **Dentro das chaves do port:** `NOME` seguido de `(` é assinatura; `}` fecha; senão, erro. Assinatura não tem `static` nem corpo.
- **Parte do caso de uso:** pela palavra: `WHEN`, `UNLESS`, `INPUT`, `OUTPUT`, `USES`, `EMITS`, `NEEDS`; `}` fecha.
- **Parte do operator:** `INSTRUCTIONS`, `CAN`, `APPROVAL`; `}` fecha.
- **Tipo:** se a palavra atual é `LIST` e a seguinte é `OF`, é lista; senão é `NOME` com `[]` opcionais.

Cuidado ao reaproveitar `keywordList`: ele acusa repetição quando a lista "já tomada" é verdadeira, e `[]` é verdadeiro em JavaScript. As listas opcionais (`uses`, `emits`, `ports`, `contains`, `references`, `requiresApproval`) ficam `undefined` enquanto o bloco é lido; o valor padrão `[]` só é posto depois do `}`.

### Palavras fixas novas

A chave de `KEYWORDS` é o símbolo em minúsculas (`port`, `usecase`, …). A primeira grafia é a inglesa. As portuguesas marcadas com R5 são as que você aprovou; as demais são escolha minha (ver "Sem pedido por trás").

| Símbolo | Inglês | Português | Fatia |
|---|---|---|---|
| PORT | `port` | `porta` | B |
| USECASE | `usecase` | `caso-de-uso` (R5) | B |
| UNLESS | `unless` | `exceto` (R5) | B |
| INPUT | `input` | `entrada` (R5) | B |
| OUTPUT | `output` | `saída` (R5), `saida` | B |
| USES | `uses` | `usa` (R5) | B |
| NEEDS | `needs` | `precisa` | B |
| CONTAINS | `contains` | `contém` (R5), `contem` | C |
| REFERENCES | `references` | `referencia` (R5) | C |
| OPERATOR | `operator` | `operador` (R5) | C |
| INSTRUCTIONS | `instructions` | `instruções` (R5), `instrucoes` | C |
| CAN | `can` | `pode` (R5) | C |
| APPROVAL | `approval` | `aprovação` (R5), `aprovacao` | C |
| LIST | `list` | `lista` | D |

`KEYWORDS` tem 13 linhas hoje; passa a 20 na fatia B, 26 na C e 27 na D (o teste em `tokens.test.ts` que confere a contagem muda junto). `WHEN` (`when`, `quando`), `EMITS` (`emits`, `emite`) e `OF` (`of`, `de`) já existem e são reaproveitadas. `caso-de-uso` é um nome só para o léxico, porque o hífen entre letras continua o nome.

Palavras de tipo (fatia D), numa tabela à parte (`TYPE_WORDS`), porque não são palavras da gramática. A grafia inglesa vem de `PRIMITIVE_NAMES` (que passa a ser exportado), para o que a spec imprime e o que o texto aceita não divergirem:

| Tipo do Delta | Inglês (de `PRIMITIVE_NAMES`) | Português |
|---|---|---|
| `string` | `text` | `texto` |
| `number` | `number` | `número`, `numero` |
| `boolean` | `boolean` | `booleano` |
| `Date` | `timestamp` | `data-hora` |

### Erros do parser (mensagens canônicas, código `lang.syntax`)

O formato da etapa 1 continua: `expected <o que>, found <o que>`, na posição da palavra encontrada. Esta tabela e a de posições são dados de teste: os testes conferem o texto exato. Rótulos que mudam ou entram:

| Ponto | Esperado | Fatia |
|---|---|---|
| Depois do nome do módulo e de cada declaração, se não for o fim (troca `entity, value or event`) | `entity, value, event, port or usecase` | B |
| O mesmo ponto, a partir da fatia C | `entity, value, event, port, usecase or operator` | C |
| Depois de `PORT`, `USECASE`, `USES`, `NEEDS`; depois de `,` nessas listas; depois do `.` | `a name` | B |
| Depois do nome da entidade numa referência a método (`Order` em `uses Order.cancel`) | `"."` | B |
| Depois do nome do port | `of` | B |
| Depois da entidade do port, do nome do caso de uso, de `WHEN` e de `UNLESS`; depois do tipo de retorno de uma assinatura | `a text in double quotes` | B |
| Depois da descrição do port e do caso de uso; depois de `INPUT` e de `OUTPUT` | `"{"` | B |
| Dentro das chaves do port, quando não é assinatura nem `}` | `a method or "}"` | B |
| Depois do `)` de uma assinatura | `":" or a text in double quotes` | B |
| Parte do caso de uso, quando nenhuma palavra casa | `when, unless, input, output, uses, emits or needs` | B |
| No `}` de um caso de uso sem `when` | `when` | B |
| Membro da entidade, quando nada casa (troca `states, rule or a method`) | `states, rule, contains, references or a method` | C |
| Depois de `CONTAINS`, `REFERENCES`, `OPERATOR`, `CAN`, `APPROVAL`; depois de `,` nessas listas | `a name` | C |
| Depois do nome do operator e de `INSTRUCTIONS` | `a text in double quotes` | C |
| Depois da descrição do operator | `"{"` | C |
| Parte do operator, quando nenhuma palavra casa | `instructions, can or approval` | C |
| No `}` de um operator sem `instructions` | `instructions` | C |
| No `}` de um operator com `instructions` e sem `can` | `can` | C |
| Depois de `LIST OF` | `a name` | D |

Repetição: `<palavra inglesa> is declared twice`, na posição da segunda ocorrência, para `when`, `unless`, `input`, `output`, `uses`, `emits`, `needs` (fatia B) e `contains`, `references`, `instructions`, `can`, `approval` (fatia C).

### Do texto para o Delta e para os extras

| Texto | Destino |
|---|---|
| `port N of E "d" { assinatura* }` | `ports[i]`: `name`, `root` (`E`), `description`, `methods` |
| assinatura | `ports[i].methods[k]`: `name`, `description`, `params`, `returns` (`"void"` se omitido) |
| `usecase N "d" { … }` | `useCases[i]`: `name`, `description`, `whenToUse`, `input`, `output`, `uses`, `emits`; `whenNotToUse` só com `unless`; `ports` só com `needs` |
| `input { }`, `output { }` ausentes | `input: []`, `output: []` |
| `uses A.b, C.d` | `uses: ["method:A.b", "method:C.d"]`; ausente: `[]` |
| `emits X` no caso de uso | `emits: ["X"]`; ausente: `[]` |
| `contains A, B` na entidade de índice `i` | `extras.relations[i].contains: ["A", "B"]` |
| `references A` na entidade de índice `i` | `extras.relations[i].references: ["A"]` |
| `operator N "d" { … }` | `extras.operators[j]`: `name`, `description`, `instructions`, `useCases` (de `can`), `requiresApproval` (de `approval`; `[]` se ausente) |
| `list of T` | o tipo de `T` seguido de `[]` |
| palavra de tipo (`text`, `texto`, …) | o tipo do Delta da tabela `TYPE_WORDS`; qualquer outro nome fica como foi escrito |

`extras.relations` tem uma entrada por entidade, no mesmo índice de `delta.entities`, com `contains: []` e `references: []` quando a entidade não declara relação. O Delta não recebe nenhuma chave nova (ele é `strictObject` e recusaria). `extras` é um campo a mais no resultado de `parseLang`: quem já usa `delta` e `positions` não muda.

Exemplos de tipo: `list of text` vira `string[]`; `lista de lista de OrderItem` vira `OrderItem[][]`; `list of number[]` vira `number[][]`; `string` continua `string`; `Texto` continua `Texto` (e o Delta diz que não está declarado).

### Posições novas

Mesma grafia de caminho do `validateDelta`. `P` é `ports[i]`, `U` é `useCases[i]`, `O` é `operators[j]`, `E` é `entities[i]`. As chaves `E.contains`, `E.references` e `O…` não existem no Delta; ficam no mesmo mapa.

| Caminho | Palavra que dá a posição |
|---|---|
| `P`, `P.name`, `P.root`, `P.description` | a palavra `port`; o nome; a entidade; o texto |
| `P.methods[k]`, `.name`, `.params`, `.params[p]`, `.params[p].name`, `.params[p].type`, `.returns`, `.description` | como no método da entidade hoje: o nome da assinatura (duas vezes); o `(`; o nome do parâmetro (duas vezes); a primeira palavra do tipo; a primeira palavra do tipo de retorno (só se escrito); o texto |
| `U`, `U.name`, `U.description` | a palavra `usecase`; o nome; o texto |
| `U.whenToUse`, `U.whenNotToUse` | o texto de `when`; o texto de `unless` |
| `U.input`, `U.output` | o `{` |
| `U.input[f]`, `.name`, `.type` (igual para `output`) | o nome do campo (duas vezes); a primeira palavra do tipo |
| `U.uses`, `U.uses[n]` | a palavra `uses`; o nome da entidade de cada referência |
| `U.emits`, `U.emits[n]`, `U.ports`, `U.ports[n]` | a palavra (`emits`, `needs`); cada nome |
| `E.contains`, `E.contains[n]`, `E.references`, `E.references[n]` | a palavra; cada nome |
| `O`, `O.name`, `O.description`, `O.instructions` | a palavra `operator`; o nome; os textos |
| `O.useCases`, `O.useCases[n]`, `O.requiresApproval`, `O.requiresApproval[n]` | a palavra (`can`, `approval`); cada nome |
| qualquer `.type` ou `.returns` escrito como `list of T` | a palavra `list` |

### Do texto para a IR (`langIR`)

Entrada: o Delta válido, os extras, o mapa de posições e o caminho do arquivo (`file`, com barras `/`). Saída: uma IR, com os mesmos nomes de campo e a mesma ordenação que `buildIR` usa.

- `source` de cada elemento: `<file>:<linha>`, com a linha de `positionOf(positions, caminho)`. O caminho de cada elemento está na coluna "Vem de".
- `module` de todo elemento: `delta.module`.
- `irVersion: 1`; `modules: [{ name: delta.module, path: posix.dirname(file) }]`.

| Elemento da IR | Vem de | Campos |
|---|---|---|
| `entities[]`, ordenado por `id` | `delta.entities[i]` | `id` `entity:<name>`, `name`, `module`, `description`, `states` (os do Delta, na ordem do arquivo; `[]` se ausente), `invariants`, `methods`, `source`; `contains` e `references` só se não vazios |
| `entities[].invariants[]`, ordenado por `id` | `delta.entities[i].invariants[j]` e `delta.entities[i].methods[k].invariants[j]`, todos na mesma lista | `id` `invariant:<entidade>/<id do Delta>`, `text`, `on` (`null` para o da entidade; `method:<entidade>.<método>` para o do método), `source`. Os exemplos não vão para a IR |
| `entities[].methods[]`, ordenado por `id` | `delta.entities[i].methods[k]` | `id` `method:<entidade>.<name>`, `name`, `static` (`false` se ausente), `description`, `transition` (`{ from, to }` do Delta, `from` na ordem do arquivo; `null` se ausente), `emits` (`event:<X>`, ordenado), `source`. O método não tem chave `invariants` |
| `contains`, `references` | `extras.relations[i]` | cada nome vira `entity:<X>` se `X` é entidade do arquivo, senão `valueobject:<X>`; ordenado |
| `valueObjects[]`, ordenado por `id` (a chave só existe se houver algum) | `delta.valueObjects[i]` | `id` `valueobject:<name>`, `name`, `module`, `description`, `invariants: []`, `source` |
| `events[]`, ordenado por `id` | `delta.events[i]` | `id` `event:<name>`, `name`, `module`, `description`, `payloadSchema` (esquema de saída de `payload`), `source` |
| `ports[]`, ordenado por `id` (a chave só existe se houver algum) | `delta.ports[i]` | `id` `port:<name>`, `name`, `module`, `description`, `root` `entity:<root>`, `methods` (`{ name, description }`, ordenado por `name`), `source` |
| `useCases[]`, ordenado por `id` | `delta.useCases[i]` | `id` `usecase:<name>`, `name`, `module`, `description`, `whenToUse`, `whenNotToUse` (`null` se ausente), `inputSchema` (esquema de entrada de `input`), `outputSchema` (esquema de saída de `output`), `uses` (ordenado), `emits` (`event:<X>`, ordenado), `source`; `ports` (`port:<X>`, ordenado) só se não vazio; sem a chave `invariants` |
| `operators[]`, ordenado por `id` | `extras.operators[j]` | `id` `operator:<name>`, `name`, `module`, `description`, `instructions`, `useCases` (`usecase:<x>`, ordenado), `requiresApproval` (igual), `limits: { ...DEFAULT_LIMITS }`, `model: 'default'`, `source` |

Esquema de uma lista de campos: monta um objeto zod e chama `z.toJSONSchema(objeto, { io })`, tirando a chave `$schema`, como a função `schema()` de `src/contracts/ir.ts` faz. `io` é `'output'` para payload e `outputSchema`, `'input'` para `inputSchema`. O nome do campo e o opcional saem de `splitOptional`; campo opcional leva `.optional()`. O tipo, lido com `parseType`, segue o mapa do gerador (`zodOf`):

| Tipo | zod |
|---|---|
| `string`, `number`, `boolean` | `z.string()`, `z.number()`, `z.boolean()` |
| `Date` | `z.iso.datetime()` |
| `T[]` | `z.array(<zod de T>)` |
| nome de entidade ou de objeto de valor | `z.unknown()` |

O formato do JSON (chave `required`, `additionalProperties`) é o que o zod devolver; os testes conferem o resultado, não o reescrevem à mão.

### Validação (`checkLang`)

`checkLang(source, { file })`, com `file` padrão `'module.agentic'`. Passos:

1. `parseLang`. Com erro de sintaxe, para aqui.
2. `validateDelta(delta)`, sem base, e `checkExtras` (fatia C). Os dois rodam sempre, e os erros dos dois são juntados. Com algum erro, para aqui.
   - Erros do `validateDelta`: posição por `positionOf(positions, path)`.
   - `checkExtras`, código `delta.reference-unknown`, na posição do nome: nome em `contains` ou `references` que não é entidade nem objeto de valor do arquivo dá `"<X>" is not an entity or value declared in this file`; nome em `can` que não é caso de uso do arquivo dá `use case "<x>" is not declared in this file`.
   - `checkExtras`, código `delta.name-collision`, na posição da segunda ocorrência: nome repetido em `contains`, `references`, `can` ou `approval` dá `"<x>" is listed twice`.
3. `langIR`, depois `validate(ir, new Registry(), '')` (fatia C). Cada erro vira erro da linguagem com o mesmo código e a mesma mensagem. Posição: a linha é o número depois do último `:` do `source` do erro; a coluna é a menor coluna entre as posições do mapa nessa linha. Erro com `source` nulo, ou linha sem posição no mapa, sai em 1:1.
4. Sucesso: `{ ok: true, delta, ir }`.

Ordem dos erros, em todo passo: por linha, depois por coluna; a ordenação é estável, então erros na mesma posição ficam na ordem em que foram produzidos (passo 2: os do `validateDelta` na ordem dele, que é caminho, código e mensagem, e depois os do `checkExtras`, relações na ordem das entidades e depois operators; passo 3: a ordem que o `validate` devolve).

Erros que o passo 3 pode dar para um texto que passou no passo 2, com a linha para a qual apontam:

| Código | Aponta para |
|---|---|
| `validate.operator-name-format`, `validate.required-empty` (descrição ou instruções vazias), `validate.operator-approval-unknown` | a palavra `operator` daquele operator |
| `validate.duplicate-id` (dois operators com o mesmo nome) | a palavra `operator` do segundo |
| `validate.references-value-object` | a palavra `entity` da entidade que referencia |
| `validate.contains-multiple-owners` | a palavra `entity` do primeiro dono na ordem dos ids (não na do arquivo) |
| `validate.contains-cycle` | a palavra `entity` da entidade que fecha o ciclo: com `A contains B` e `B contains A`, é `B` |
| `validate.port-root-not-aggregate` | a palavra `port` |

### Mensagens na língua do negócio (fatia D)

- **Língua do arquivo** (`languageOf(source)`): uma expressão regular ancorada no início, sobre o texto normalizado em NFC, pula BOM, espaços e comentários `//` e pega a primeira palavra. Se essa palavra, em minúsculas, é uma grafia portuguesa de qualquer linha de `KEYWORDS` (toda grafia que não é a primeira da linha), a língua é `'pt'`. Qualquer outro caso, inclusive arquivo vazio, é `'en'`. Assim `módulo`, `Módulo` e um arquivo que esqueceu o módulo e começa com `entidade` recebem o erro em português. Um arquivo pode misturar as duas línguas; vale a primeira palavra.
- **Troca da mensagem** (`localize(error, language)`): recebe `{ code, message }` e devolve a mensagem final. Percorre a tabela do Apêndice C de cima para baixo (vale a posição da linha, não o número); a primeira linha cujo código e padrão casam com a mensagem canônica dá o texto, na coluna da língua. Sem linha que case, devolve a mensagem canônica nas duas línguas.
- Nas linhas de código `delta.*` e `validate.*`, o texto de cada grupo (`$1`, `$2`) perde os prefixos de tipo **antes** de entrar na frase: `entity:`, `valueobject:`, `usecase:`, `method:`, `invariant:`, `event:`, `port:`, `operator:`, em toda ocorrência dentro do grupo (`"usecase:create_order"` vira `"create_order"`; `entity:A, entity:B` vira `A, B`). A retirada nunca é aplicada à frase pronta, que tem trechos como `this entity: start…`.
- Os padrões são compilados com a opção `s` (o ponto casa quebra de linha) e ancorados em `^…$`.
- O léxico, o parser, o `validateDelta` e o `validate` não mudam: continuam produzindo a mensagem canônica. Só o `checkLang` chama `localize`, em todo erro que devolve, depois de ordenar. `parseLang` e `tokenize` continuam devolvendo a canônica.
- O código entre colchetes e o formato `<arquivo>:<linha>:<coluna>: <mensagem> [<código>]` não mudam.
- `<arquivo>: cannot read the file [lang.file-unreadable]` continua em inglês: sem conteúdo, não há língua para escolher.

### Comando `spec`

- `agentic-ddd spec <arquivo.agentic> [--ir]`.
- `file` passado ao `checkLang`: `toPosix(relative(process.cwd(), resolve(arquivo)))`.
- Sem `--ir`: imprime o modelo neutro, como na etapa 1 (agora com ports e casos de uso preenchidos).
- Com `--ir`: imprime `stableStringify(ir)`, como o comando `ir` faz para os decorators, com a mesma espera do `process.stdout.write` que o `spec` já tem.
- Códigos de saída e saída de erro: como na etapa 1 (0 sem erro; 1 com erro de sintaxe, de validação ou de leitura; 2 com argumento errado).

### Prova com o exemplo `orders`

`test/lang-orders.test.ts` passa a comparar IR com IR:

- a do texto: `checkLang(texto, { file: 'examples/orders/orders.agentic' })`, que tem de devolver `ok: true`; a IR é `result.ir`;
- a dos decorators: `await analyzeProject({ configPath: join(ROOT, 'agentic.config.ts') })` devolve `{ ir, errors }`; `errors` tem de ser `[]`.

As duas passam por `normalize` e são comparadas com `toEqual`. `normalize(ir)`:

1. tira toda chave `source`, em qualquer nível;
2. tira a chave `valueObjects`;
3. troca cada `payloadSchema`, `inputSchema` e `outputSchema` por `{ properties: [[nome, tipo]…] ordenado por nome, required: [...] ordenado }`. `tipo` é o campo `type` da propriedade, com `integer` contado como `number` e `'any'` quando a propriedade não tem `type`. `required` é `[]` quando a chave não existe.

O que cada fatia compara:

| Fatia | Chaves comparadas |
|---|---|
| A | `irVersion`, `modules`, `entities`, `events` (o texto ainda não tem casos de uso nem operator) |
| B | as da fatia A mais `useCases` |
| C | a IR inteira normalizada |

O que a prova não cobre, e por quê:

- `source`: os arquivos e as linhas são outros.
- Objetos de valor (ver "Limites conhecidos").
- Restrições e descrições dos campos (`minLength`, `const`, `description`, `integer`) e o formato de dentro de `items`.
- Ports e relações: o `orders` em TypeScript não tem `@AgentPort` nem `contains`. Eles são provados por textos pequenos embutidos nos testes de `langIR`, com o resultado esperado escrito à mão a partir das regras do `buildIR`.

## Alternativas descartadas

| Alternativa | Por que não |
|---|---|
| Operators e relações só na camada da linguagem, sem IR | Era a minha recomendação; você escolheu a IR direta (R4). |
| Estender o Delta com operators e relações | O servidor MCP passaria a aceitá-los, e o gerador de código teria de gerá-los ou recusá-los. Muda um contrato usado por agentes sem pedido por trás. |
| Abandonar o `validateDelta` e validar só pela IR | A IR não guarda parâmetros, tipos nem campos; eu reescreveria cerca de 40 conferências. |
| Reescrever as regras de operator e de relação dentro da linguagem | `validate` com registro vazio já as aplica; uma regra nova da IR passa a valer para o texto sem código novo. |
| Escrever o esquema JSON dos campos à mão | Copiaria o comportamento do zod e criaria um segundo mapa de tipos, diferente do gerador. Chamar o zod dá o mesmo formato dos decorators e não precisa de regra para ciclo. |
| Mostrar relações e operators também na spec impressa | Seriam duas vistas públicas da mesma coisa (a spec e a IR). Fica a IR; a spec é decidida na etapa 3. |
| Mensagens escritas em português dentro do parser e do validador | Espalha a troca por quatro arquivos e muda mensagens que o servidor MCP compartilha. A tabela única troca depois. |
| O parser devolver o erro como dado (`esperado`, `encontrado`) em vez de frase | Mudaria o resultado de `parseLang` e os testes da etapa 1. A tabela sobre a frase canônica cobre o mesmo, com um teste por linha. |
| Língua escolhida por opção de linha de comando | Mais um argumento para a pessoa de negócio lembrar. A primeira palavra do arquivo já diz a língua (R6). |
| Testar ports e relações contra os fixtures `pedido.ts` e `ports.ts` | Exigiria manter um gêmeo em texto de cada fixture. Na etapa 4 o texto vira a fonte e essa prova sai de graça. |
| Uma PR só, ou tipos amigáveis numa quinta PR | Uma só junta quatro assuntos. Tipos e mensagens vêm da mesma frase da issue e são um assunto. |

## Riscos

| Risco | Tratamento |
|---|---|
| `validate` com registro vazio acusa erro num texto correto | Rodei em memória e não acusa. Teste na Task 7: `orders.agentic` e os textos do Apêndice B passam sem erro. |
| Uma mensagem canônica muda no `schema.ts`, no `validate.ts` ou no zod e a linha da tabela deixa de casar | A mensagem canônica sai sem troca (nada se perde). A Task 11 dispara cada linha por um texto pequeno e confere que nenhuma sai canônica em português. |
| Texto em português mal escrito | A tabela inteira está no Apêndice C para você ler. |
| Mudar rótulos do parser quebra testes da etapa 1 | As tarefas 4 e 6 dizem quais mensagens e qual contagem trocam. |
| Acrescentar ao `orders.agentic` desloca posições conferidas nos testes | Tudo que entra vai no fim do arquivo, depois do último evento. |
| Quatro PRs empilhadas | Cada fatia passa o gate inteiro sozinha; merge de baixo para cima, só quando você pedir. |
| A Task 11 reescreve mensagens que as Tasks 5 e 7 fixaram em inglês canônico | É esperado: a troca entra por último. A Task 11 lista os arquivos de teste. |

## Sem pedido por trás (escolhas minhas, para você vetar)

1. Palavras que você não viu no exemplo: as inglesas novas (`port`, `usecase`, `unless`, `input`, `output`, `uses`, `needs`, `contains`, `references`, `operator`, `instructions`, `can`, `approval`, `list`), `porta`, `precisa`, `lista` e as formas sem acento (`saida`, `contem`, `instrucoes`, `aprovacao`).
2. Palavras de tipo em português: `texto`, `número`/`numero`, `booleano`, `data-hora`. As inglesas são as que a spec já imprime.
3. `spec --ir`: um jeito de ver a IR que o texto monta. Sem ele, a IR só aparece nos testes.
4. O texto exato de cada mensagem, em inglês e em português (Apêndice C).
5. A língua vale para qualquer primeira palavra portuguesa (`entidade`, `Módulo`), não só `módulo`. Você decidiu "começa com a palavra em português"; estendi para o arquivo que esquece a linha do módulo.
6. O objeto de valor `OrderItemInput` e a descrição dele no `orders.agentic` (o código tem esse formato embutido no esquema do caso de uso, sem nome).
7. Nome repetido em `contains`, `references`, `can` e `approval` é erro, como o Delta já faz com `emits`.
8. `ts-pattern` continua fora de `src/` (regra do `AGENTS.md`): ramificação com `switch` e `default` que lança.

## Implementação

Caminhos relativos à raiz do repositório. Código, testes, mensagens canônicas e o ADR em inglês. `README.md` e `docs/ROADMAP.md` em português. `CHANGELOG.md`: o título da seção é `## [Não lançado]` e os itens são em inglês, no formato dos vizinhos.

Todo despacho de tarefa leva: a tarefa; as seções da linha "Seções" dela; "Termos usados neste plano"; "Regras que valem em toda tarefa de código"; as entradas de "Arquivos e assinaturas" dos arquivos da tarefa; e o número da sub-issue da fatia (tabela "Fatias").

### Regras que valem em toda tarefa de código

- Testes primeiro (ub-mode). Solução mínima; não ampliar o escopo; não redesenhar.
- Toda chave literal `then` num objeto leva, na linha de cima, `// eslint-disable-next-line unicorn/no-thenable`.
- Import de arquivo, nunca de pasta (`'../../compiler/lang/index'`), em `src/` e em `test/`: import de pasta quebra o `test:package`.
- Nada de `ts-pattern` em `src/`.
- Tarefa de lote paralelo roda só os testes dos próprios arquivos; `typecheck` e `lint` do repositório inteiro ficam com a sessão, depois do lote.

### Arquivos e assinaturas

**`src/compiler/lang/parse.ts`** (alterar, fatias A, B, C e D)
- Fatia A: recebe `positionOf` e as duas constantes dele, movidos de `check.ts`, para `build-ir.ts` e `check.ts` não importarem um ao outro.
- Fatia C: `interface LangOperator { name: string; description: string; instructions: string; useCases: string[]; requiresApproval: string[] }`; `interface LangExtras { relations: { contains: string[]; references: string[] }[]; operators: LangOperator[] }`; o resultado de sucesso de `parseLang` ganha `extras: LangExtras`.

**`src/compiler/lang/build-ir.ts`** (novo, fatia A; cresce em B e C)
- `interface LangIRInput { readonly delta: Delta; readonly extras?: LangExtras; readonly positions: Positions; readonly file: string }` (o campo `extras` entra na fatia C).
- `langIR(input: LangIRInput): IR`.

**`src/compiler/lang/check.ts`** (alterar, fatias A, C e D)
- `checkLang(source: string, options?: { readonly file?: string }): CheckResult`.
- `CheckResult` de sucesso: `{ ok: true; delta: Delta; ir: IR }`.
- Fatia C: função interna `checkExtras(delta: Delta, extras: LangExtras, positions: Positions): LangError[]`.

**`src/compiler/lang/wording.ts`** (novo, fatia D)
- `type Language = 'en' | 'pt'`.
- `languageOf(source: string): Language`.
- `localize(error: { readonly code: ErrorCode; readonly message: string }, language: Language): string`.

**`src/compiler/lang/keywords.ts`** (alterar, fatias B, C e D): chaves novas em `Keyword` e `KEYWORDS`, em minúsculas: `port`, `usecase`, `unless`, `input`, `output`, `uses`, `needs` (B); `contains`, `references`, `operator`, `instructions`, `can`, `approval` (C); `list` (D). Fatia D: `TYPE_WORDS: Readonly<Record<'string' | 'number' | 'boolean' | 'Date', readonly string[]>>`, com a primeira grafia vinda de `PRIMITIVE_NAMES`.

**`src/compiler/lang/tokens.ts`** (alterar): fatia B, `.` em `SIGN`; fatia D, `\p{M}` em `LETTER_OR_DIGIT`.

**`src/compiler/lang/index.ts`** (alterar): fatia A, `positionOf` passa a vir de `./parse` e entra `langIR`; fatia C, os tipos `LangExtras` e `LangOperator`; fatia D, `languageOf`, `localize`, `TYPE_WORDS`.

**`src/compiler/bundle/neutral.ts`** (alterar, fatia D): `PRIMITIVE_NAMES` passa a ser exportado. Nada mais muda.

**`src/cli/commands/spec.ts`**, **`src/cli/usage.ts`** (alterar, fatia A): `--ir`.

**`examples/orders/orders.agentic`** (alterar, fatias B e C): Apêndice A.

Testes: `build-ir.test.ts` e `wording.test.ts` (novos, ao lado da fonte); `parse.test.ts`, `tokens.test.ts`, `check.test.ts`, `src/cli/commands/spec.test.ts` e `test/lang-orders.test.ts` (alterar). Nenhum arquivo novo em `test/`, então `agentic.config.ts` não muda. Nenhum código de erro novo, então `src/contracts/codes.ts` não muda.

Documentos: `docs/adr/ADR-0010.md` (novo); `docs/agents/domain.md`, `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md` (alterar).

### Fatia A: a IR a partir do texto

### Task 1: ADR-0010 e documentos de decisão

- Modelo: sonnet. Depende de: nada.
- Seções: "Contexto", "Requisitos (com a origem)", "Limites conhecidos", "Alternativas descartadas", "Palavras fixas novas".
- Arquivos: `docs/adr/ADR-0010.md`, `docs/agents/domain.md`, `docs/ROADMAP.md`.
- ADR em inglês, no formato do `ADR-0009.md` (título `# ADR-0010 — …`; itens Status, Date, Related; seções Context, Decisions com a tabela `| ID | Decision | Rejected alternatives |`, Consequences). Status: Accepted (decided with the user on 2026-11-30). Related: ADR-0007, ADR-0009, issue #214.
- Decisões: **D1** the business language builds the IR directly from the text; rejected: keeping operators and relations only in the language layer, extending the Delta (R4). **D2** the Delta stays as the validator of what it covers and as the source of the neutral model; it is no longer the path to the IR; the IR rules are reused by calling `validate` with an empty registry; field schemas are produced by zod with the same type mapping the code generator uses. **D3** the new fixed words (the table "Palavras fixas novas", R5). **D4** error messages of business language files use business wording and come in Portuguese when the first word of the file is a Portuguese fixed word, in English otherwise; this narrows ADR-0007 D13 and ADR-0009 D3 for these messages only; every other generated text stays English (R3, R6). **D5** friendly type names are accepted beside the programmer ones (R2).
- Consequences: the IR built from the text has value objects the decorator IR of the same domain may not have, because the text must declare every type it cites; input constraints of use-cases cannot be written in the text (see #216); `source` and the module path of that IR are relative to the working directory, to be settled in phase 3; phase 3 no longer has to choose how to reach the IR; the `spec` command already loaded `validate.ts` (and the `typescript` library) through `delta/schema.ts`, and now also calls it.
- `docs/agents/domain.md`: na frase "the next one is `ADR-0010.md`", trocar por `ADR-0011.md`.
- `docs/ROADMAP.md`, seção "Frente proposta — Linguagem de negócio": na linha da etapa 3 da tabela, trocar a frase que começa com "A decidir lá:" por "A IR já vem do texto desde a etapa 2 ([ADR-0010](adr/ADR-0010.md))". No parágrafo abaixo da tabela, trocar "Só a etapa 1 tem escopo fechado. As etapas 2 a 6 são direção" por "As etapas 1 e 2 têm escopo fechado (a 2 no [ADR-0010](adr/ADR-0010.md)). As etapas 3 a 6 são direção".
- Critério: `docs/adr/ADR-0010.md` existe; `grep -c "ADR-0011.md" docs/agents/domain.md` dá 1; `grep -c "A decidir lá" docs/ROADMAP.md` dá 0.

### Task 2: `langIR` para entidades, objetos de valor e eventos

- Modelo: sonnet. Depende de: nada.
- Seções: "Do texto para a IR (`langIR`)", "O que já existe e é reaproveitado".
- Arquivos: `src/compiler/lang/build-ir.ts`, `src/compiler/lang/build-ir.test.ts`, `src/compiler/lang/parse.ts`, `src/compiler/lang/check.ts`, `src/compiler/lang/index.ts` (os três últimos só para mover `positionOf`).
- Primeiro, mover `positionOf` (e `LAST_SEGMENT`, `START`) de `check.ts` para `parse.ts`, sem mudar o comportamento; `check.ts` passa a importá-lo e `index.ts` a exportá-lo de `./parse`. Os testes de `positionOf` em `check.test.ts` continuam passando sem mudança (eles importam do `index` ou de `check`; ajustar o import se for de `check`).
- Implementa as linhas `modules`, `entities` (sem `contains` nem `references`), `invariants`, `methods`, `valueObjects` e `events` da tabela, e devolve `useCases: []` e `operators: []`. Inclui a função de esquema de campos (as tarefas 5 e 7 a reaproveitam).
- Os testes montam a entrada com `parseLang` e `validateDelta` sobre textos pequenos embutidos.
- Casos: ids e `on` de invariante de entidade e de método, os dois em `entities[].invariants`; `states` ausente vira `[]`; método sem transição tem `transition: null`; `emits` vira `event:<X>` ordenado; entidades e métodos saem ordenados por id mesmo fora de ordem no texto; `valueObjects` não existe como chave quando o texto não declara nenhum; `source` é `<file>:<linha>` da palavra que abre a declaração (para método e regra, o nome do método e a palavra `rule`); `modules[0].path` é a pasta de `file` (`a/b/x.agentic` dá `a/b`; `x.agentic` dá `.`); o payload `a: string  b?: number` dá `properties` com `a` e `b`, `required` só com `a` e `additionalProperties: false`; payload com `d: Date` dá `type` `string` e `format` `date-time`; payload com `xs: Money[]` (objeto de valor) dá `type` `array` com `items` igual a `{}`; o resultado não tem a chave `$schema`.
- Critério: `bun test src/compiler/lang/build-ir.test.ts src/compiler/lang/check.test.ts` passa.

### Task 3: `checkLang` devolve a IR, `spec --ir` e a prova IR contra IR

- Modelo: sonnet. Depende de: Task 2.
- Seções: "Validação (`checkLang`)" (só os passos 1, 2 sem `checkExtras`, e a chamada de `langIR`), "Comando `spec`", "Prova com o exemplo `orders`".
- Arquivos: `src/compiler/lang/check.ts`, `src/compiler/lang/check.test.ts`, `src/cli/commands/spec.ts`, `src/cli/commands/spec.test.ts`, `src/cli/usage.ts`, `test/lang-orders.test.ts`, `README.md`, `CHANGELOG.md`.
- `checkLang` ganha `options.file` e devolve `ir` no sucesso.
- `spec`: `booleans: ['--ir']`; passa `file` como em "Comando `spec`"; com `--ir` imprime `stableStringify(ir)`.
- `usage.ts`: a linha vira `  agentic-ddd spec <file.agentic> [--ir]`. O teste que cita essa linha usa `toContain` com o trecho antigo e continua passando.
- `test/lang-orders.test.ts`: reescrito como na seção da prova, comparando as chaves da fatia A; o import passa a ser `'../src/compiler/lang/index'`.
- Casos novos: `checkLang` de `orders.agentic` devolve `ir.entities[0].id` `entity:Order` e `ir.modules[0].path` `examples/orders` quando `file` é `examples/orders/orders.agentic`; `spec --ir` devolve 0 e o stdout é JSON com `irVersion` 1 e `modules[0].name` `orders`; `spec` sem `--ir` continua imprimindo o modelo neutro; `spec --ir` com arquivo inválido devolve 1.
- `README.md`, seção "Linguagem de negócio": depois do comando `spec`, uma frase e o comando `bun run agentic spec examples/orders/orders.agentic --ir`, dizendo que ele imprime a IR, a mesma estrutura que `bun run agentic ir` imprime a partir dos decorators.
- `CHANGELOG.md`: um item em `## [Não lançado]`, com o número da sub-issue da fatia A.
- Critério: `bun test src/compiler/lang src/cli test/lang-orders.test.ts` passa.

Lote paralelo: **Task 1 e Task 2** (sem dependência e sem arquivo em comum). A Task 3 vai depois da Task 2.

### Fatia B: casos de uso e ports

### Task 4: parser de port e de caso de uso

- Modelo: sonnet. Depende de: fatia A.
- Seções: "Gramática", "Palavras fixas novas" (linhas da fatia B), "Erros do parser" (linhas da fatia B), "Do texto para o Delta e para os extras", "Posições novas", "Apêndice B".
- Arquivos: `src/compiler/lang/keywords.ts`, `src/compiler/lang/tokens.ts`, `src/compiler/lang/tokens.test.ts`, `src/compiler/lang/parse.ts`, `src/compiler/lang/parse.test.ts`.
- Implementa, para `port` e `usecase`: as palavras da fatia B, o sinal `.`, a gramática, as linhas da fatia B da tabela de erros, as repetições, o destino no Delta e as posições. Reaproveita `keywordList`, `nameList`, `phrase`, `declared`, `fields` e `params`, com o cuidado sobre `[]` descrito em "Gramática".
- Testes que mudam: os que fixam `entity, value or event` passam a `entity, value, event, port or usecase` (em `parse.test.ts`); a contagem de linhas de `KEYWORDS` em `tokens.test.ts` passa de 13 para 20.
- Casos do léxico: `.` é um sinal; `Order.cancel` são três palavras; `caso-de-uso` é um nome só; toda grafia nova casa com `isKeyword` e nenhuma aparece em duas linhas de `KEYWORDS`.
- Casos do parser:
  - o primeiro texto do Apêndice B: `delta.ports` e `delta.useCases` são iguais (`toEqual`) aos descritos nele; o mesmo texto com as palavras fixas em português dá os mesmos dois;
  - caso de uso só com `when` tem `input: []`, `output: []`, `uses: []`, `emits: []` e não tem as chaves `whenNotToUse` nem `ports`;
  - partes em outra ordem dão o mesmo Delta;
  - assinatura de port sem `: TIPO` tem `returns: "void"`; port sem assinatura tem `methods: []`;
  - cada repetição da fatia B dá `<palavra> is declared twice` na posição da segunda;
  - um caso por linha da fatia B na tabela de erros, com o texto exato e a posição; inclui `uses Order` (falta o `.`), `uses Order.` (falta o nome) e caso de uso sem `when`;
  - posições de `ports[0]`, `ports[0].root`, `ports[0].methods[0].name`, `useCases[0]`, `useCases[0].whenToUse`, `useCases[0].input[0].type`, `useCases[0].uses[0]`, `useCases[0].emits[0]`, `useCases[0].ports[0]`, com linha e coluna exatas;
  - um método de entidade chamado `uses`, um campo chamado `input` e um caso de uso chamado `when` continuam válidos.
- Critério: `bun test src/compiler/lang/tokens.test.ts src/compiler/lang/parse.test.ts` passa.

### Task 5: IR de port e de caso de uso, exemplo e prova

- Modelo: sonnet. Depende de: Task 4.
- Seções: "Do texto para a IR (`langIR`)", "Validação (`checkLang`)" (a ordem dos erros), "Prova com o exemplo `orders`", "Apêndice A" (fatia B), "Apêndice B" (primeiro texto).
- Arquivos: `src/compiler/lang/build-ir.ts`, `src/compiler/lang/build-ir.test.ts`, `src/compiler/lang/check.test.ts`, `src/compiler/lang/parse.test.ts`, `src/cli/commands/spec.test.ts`, `examples/orders/orders.agentic`, `test/lang-orders.test.ts`, `README.md`, `CHANGELOG.md`.
- `langIR`: linhas `ports[]` e `useCases[]` da tabela.
- `orders.agentic`: acrescentar no fim o bloco da fatia B do Apêndice A, sem mudar uma letra do que já existe.
- `parse.test.ts`: o teste que compara `orders.agentic` com o Delta esperado ganha `valueObjects[2]` e os três `useCases` (Apêndice A, "Delta esperado").
- Casos de `langIR`, com o primeiro texto do Apêndice B: `ports[0]` tem `root` `entity:Product` e métodos na ordem `findById`, `save`; `useCases[0]` tem `uses` `["method:Product.create"]`, `emits` `["event:ProductCreated"]` e `ports` `["port:ProductRepository"]`; `inputSchema` não tem `additionalProperties` e `outputSchema` tem; `note` está fora de `required` em `inputSchema`. Com textos pequenos: caso de uso sem `unless` tem `whenNotToUse: null`; caso de uso sem `needs` não tem a chave `ports`; texto sem port não tem a chave `ports` na IR.
- R8, em `check.test.ts`: um caso de uso sem `emits` que usa dois métodos, `Order.a` (emite `EvA`) e `Order.b` (emite `EvB`), dá exatamente dois erros, os dois na posição da palavra `usecase`, nesta ordem: primeiro a mensagem que cita `"method:Order.a"`, depois a que cita `"method:Order.b"`. O teste confere a sequência das mensagens.
- `test/lang-orders.test.ts`: passa a comparar também `useCases`.
- `spec.test.ts`: `orders.agentic` imprime 3 itens em `useCases`.
- `README.md`, seção "Linguagem de negócio": um trecho de exemplo com um caso de uso do `orders.agentic`; as palavras da fatia B na tabela de palavras.
- `CHANGELOG.md`: um item, com o número da sub-issue da fatia B.
- Critério: `bun test src/compiler/lang src/cli test/lang-orders.test.ts` passa; `bun run agentic spec examples/orders/orders.agentic` devolve 0.

Fila: Task 4, depois Task 5.

### Fatia C: operators e relações

### Task 6: parser de relações e de operator

- Modelo: sonnet. Depende de: fatia B.
- Seções: "Gramática", "Palavras fixas novas" (linhas da fatia C), "Erros do parser" (linhas da fatia C), "Do texto para o Delta e para os extras", "Posições novas", "Apêndice B" (segundo texto).
- Arquivos: `src/compiler/lang/keywords.ts`, `src/compiler/lang/tokens.test.ts`, `src/compiler/lang/parse.ts`, `src/compiler/lang/parse.test.ts`, `src/compiler/lang/index.ts`.
- Implementa: as palavras da fatia C, `contains`, `references`, `operator`, os `extras`, as linhas da fatia C da tabela de erros, as repetições e as posições. `extras` é um campo a mais no resultado; nenhum outro arquivo precisa mudar.
- Testes que mudam: `entity, value, event, port or usecase` passa a `entity, value, event, port, usecase or operator`; `states, rule or a method` passa a `states, rule, contains, references or a method`; a contagem de `KEYWORDS` passa de 20 para 26.
- Casos:
  - o segundo texto do Apêndice B devolve os `extras` descritos nele, e o `delta` passa no `validateDelta` (não ganhou chave nova);
  - o mesmo texto com as palavras fixas em português dá os mesmos `extras`;
  - `extras.relations` tem uma entrada por entidade, vazia para a que não declara relação;
  - operator sem `approval` tem `requiresApproval: []`;
  - método chamado `contains` e método chamado `references` continuam sendo métodos;
  - cada repetição da fatia C; um caso por linha da fatia C na tabela de erros, inclusive operator sem `instructions` e operator sem `can`;
  - posições, no segundo texto do Apêndice B, de `entities[0].contains`, `entities[0].contains[1]`, `entities[0].references[0]`, `operators[0]`, `operators[0].name`, `operators[0].instructions`, `operators[0].useCases[0]`, `operators[0].requiresApproval[0]`.
- Critério: `bun test src/compiler/lang` passa.

### Task 7: nomes citados, IR de relações e de operator, regras da IR

- Modelo: sonnet. Depende de: Task 6.
- Seções: "Do texto para a IR (`langIR`)", "Validação (`checkLang`)" inteira, "Apêndice B", "Apêndice C" (linhas C37 a C47, só a coluna "Padrão", que é a mensagem canônica).
- Arquivos: `src/compiler/lang/build-ir.ts`, `src/compiler/lang/build-ir.test.ts`, `src/compiler/lang/check.ts`, `src/compiler/lang/check.test.ts`.
- `langIR`: `contains`, `references` e `operators[]` da tabela.
- `checkLang`: `checkExtras` no passo 2 e o passo 3 inteiro, com a ordem dos erros descrita na seção.
- Casos de `langIR`: no segundo texto do Apêndice B, `entity:Product` tem `contains` `["entity:Variant", "valueobject:Price"]` e `references` `["entity:Supplier"]`; entidade sem relação não tem as chaves; o operator tem `limits` igual a `DEFAULT_LIMITS`, `model` `'default'`, `useCases` e `requiresApproval` com prefixo `usecase:` e ordenados.
- Casos de `checkLang`, cada um conferindo código, mensagem canônica, linha e coluna:
  - `contains Ghost` dá `delta.reference-unknown` na posição de `Ghost`;
  - `can ghost_case` dá `delta.reference-unknown` na posição do nome;
  - `contains A, A` e `can x, x` dão `delta.name-collision` na segunda ocorrência;
  - um texto com um estado inexistente e `contains Ghost` devolve os dois erros, ordenados por linha;
  - os oito códigos do passo 3, cada um com o texto que o dispara e a linha da tabela "Aponta para": `approval` com caso de uso fora de `can`; operator chamado `Order_Operator`; instruções `""`; dois operators com o mesmo nome; `references` a um objeto de valor; duas entidades contendo a mesma; `A contains B` com `B contains A`; port de uma entidade que outra contém;
  - um operator com descrição `""`, instruções `""` e `approval` fora de `can` dá três erros na mesma posição, na ordem que o `validate` devolve; o teste confere a sequência dos códigos;
  - `orders.agentic` e os dois textos do Apêndice B passam sem erro;
  - um erro do passo 2 impede o passo 3 (um texto com `contains Ghost` e `approval` fora de `can` devolve só o erro do `contains`).
- Critério: `bun test src/compiler/lang` passa.

### Task 8: operator no exemplo e prova completa

- Modelo: sonnet. Depende de: Task 7.
- Seções: "Prova com o exemplo `orders`", "Apêndice A" (fatia C).
- Arquivos: `examples/orders/orders.agentic`, `src/compiler/lang/parse.test.ts`, `src/cli/commands/spec.test.ts`, `test/lang-orders.test.ts`, `README.md`, `CHANGELOG.md`.
- `orders.agentic`: acrescentar no fim o bloco da fatia C do Apêndice A.
- `parse.test.ts`: o teste do `orders.agentic` confere também `extras.operators` (Apêndice A).
- `test/lang-orders.test.ts`: compara a IR inteira normalizada.
- `spec.test.ts`: `spec --ir` de `orders.agentic` imprime `operators` com um item de `id` `operator:order-operator`.
- `README.md`, seção "Linguagem de negócio": um exemplo com `contains` e outro com o operator; as palavras da fatia C na tabela; a frase dizendo que relações e operators aparecem na IR (`--ir`), não na spec.
- `CHANGELOG.md`: um item, com o número da sub-issue da fatia C.
- Critério: `bun test src/compiler/lang src/cli test/lang-orders.test.ts` passa.

Fila: Task 6, Task 7, Task 8.

### Fatia D: língua do negócio

### Task 9: tipos amigáveis e marcas combinantes

- Modelo: sonnet. Depende de: fatia C (mexe em `parse.ts` e `keywords.ts`, que a fatia C mudou).
- Seções: "Gramática" (a regra `TIPO`), "Palavras fixas novas" (linha `LIST` e a tabela de tipos), "Erros do parser" (linha da fatia D), "Do texto para o Delta e para os extras" (as duas últimas linhas e os exemplos), "Posições novas" (a última linha).
- Arquivos: `src/compiler/bundle/neutral.ts` (só a palavra `export`), `src/compiler/lang/keywords.ts`, `src/compiler/lang/tokens.ts`, `src/compiler/lang/tokens.test.ts`, `src/compiler/lang/parse.ts`, `src/compiler/lang/parse.test.ts`.
- Implementa `LIST`, `TYPE_WORDS`, a regra `TIPO` nova e `\p{M}` em `LETTER_OR_DIGIT` (a marca continua um nome, não o começa).
- Teste que muda: a contagem de `KEYWORDS` passa de 26 para 27.
- Casos: os cinco exemplos de tipo; cada palavra de `TYPE_WORDS`, nas duas línguas, em campo, em parâmetro e em retorno; a primeira grafia de cada linha de `TYPE_WORDS` é a de `PRIMITIVE_NAMES`; `list of` sem nome dá `expected a name, found …`; a posição de `.type` de `list of text` é a da palavra `list`; um campo chamado `list` e um campo chamado `text` continuam válidos; nenhuma palavra de `TYPE_WORDS` aparece em duas linhas; o Delta de `orders.agentic` não muda; R7: `states ẹ́gbẹ́ | x`, escrito com `e`, U+0323 e U+0301, é lido como dois estados, e um nome que começa com U+0301 dá `unknown character`.
- Critério: `bun test src/compiler/lang/tokens.test.ts src/compiler/lang/parse.test.ts` passa.

### Task 10: tabela de mensagens e língua do arquivo

- Modelo: sonnet. Depende de: fatia C.
- Seções: "Mensagens na língua do negócio (fatia D)", "Apêndice C" inteiro.
- Arquivos: `src/compiler/lang/wording.ts`, `src/compiler/lang/wording.test.ts`.
- Implementa `languageOf` e `localize`, com a tabela e os dicionários do Apêndice C. Os textos em inglês e em português são copiados letra por letra; nos padrões, `\|` dentro das tabelas deste plano quer dizer `|` (a barra só escapa o separador de coluna). Esta tarefa não toca o `check.ts`.
- Casos de `languageOf`: `módulo x`, `modulo x`, `Módulo x` e `entidade X` dão `'pt'`; `module x` e `entity X` dão `'en'`; com BOM, com linhas em branco e com comentário `//` antes, o resultado é o mesmo; arquivo vazio e `modulox y` dão `'en'`.
- Casos de `localize`: para cada linha do Apêndice C, a mensagem da coluna "Exemplo canônico" e o resultado exato nas duas línguas; a retirada dos prefixos de tipo só nos grupos (`entity:A, entity:B` em C43 vira `A, B`), conferindo que `this entity: start` e `this method: the framework` continuam inteiros na frase; mensagem sem linha que case volta igual nas duas línguas; `"x" is declared twice in the Delta` com código `delta.name-collision` não cai na linha C5; um caso por rótulo dos dicionários de "esperado" e de "encontrado".
- Critério: `bun test src/compiler/lang/wording.test.ts` passa.

### Task 11: ligar a troca das mensagens, atualizar testes e documentos

- Modelo: sonnet. Depende de: Task 9 e Task 10.
- Seções: "Mensagens na língua do negócio (fatia D)", "Validação (`checkLang`)", "Apêndice C" inteiro.
- Arquivos: `src/compiler/lang/check.ts`, `src/compiler/lang/check.test.ts`, `src/compiler/lang/index.ts`, `src/cli/commands/spec.test.ts`, `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md`.
- `checkLang`: calcula `languageOf(source)` uma vez e passa todo erro devolvido por `localize`, depois de ordenar.
- Atualizar os testes de `check.test.ts` e `spec.test.ts` que fixam mensagem canônica para a mensagem em inglês do Apêndice C.
- Casos novos em `check.test.ts`, de ponta a ponta: para cada linha do Apêndice C, o texto da coluna "Dispara com", começando com `module`, confere a coluna inglesa; o mesmo texto começando com `módulo` confere a portuguesa. Um teste extra percorre todos esses textos em português e confere que nenhuma mensagem saiu igual à canônica (guarda contra linha que deixou de casar).
- Caso em `spec.test.ts`: arquivo temporário começando com `módulo` e com um estado inexistente imprime `o estado "shipped" não está nos estados desta entidade [delta.reference-unknown]`.
- `README.md`, seção "Linguagem de negócio": trocar a frase "A etapa 1, já entregue, só lê esse texto e o transforma em spec (o modelo neutro em JSON que o framework já usa)." por "As etapas 1 e 2, já entregues, leem esse texto, validam, transformam em spec e montam a IR, a mesma estrutura que os decorators produzem."; acrescentar a tabela de palavras de tipo; a regra da língua das mensagens com um exemplo em cada língua; trocar a lista de limites pelos de "Limites conhecidos". Na lista "Roadmap" do fim do `README.md`, no item **Linguagem de negócio**, trocar "(etapa 1 entregue; as etapas seguintes são proposta)" por "(etapas 1 e 2 entregues; as seguintes são proposta)" e acrescentar o link do ADR-0010 ao lado do ADR-0009.
- `CHANGELOG.md`: um item, com o número da sub-issue da fatia D.
- `docs/ROADMAP.md`: no parágrafo que a Task 1 escreveu, trocar "As etapas 1 e 2 têm escopo fechado" por "As etapas 1 e 2 estão entregues".
- Critério: `bun test src/compiler/lang src/cli test/lang-orders.test.ts` e `bun run lint` passam.

Lote paralelo: **Task 9 e Task 10** (sem dependência e sem arquivo em comum). A Task 11 vai depois das duas.

### Conferência final de cada fatia (ponta a ponta)

1. `bun run typecheck` e `bun run lint`.
2. `bun test --path-ignore-patterns='test/evals-*'`.
3. `bun run agentic spec examples/orders/orders.agentic` devolve 0; a partir da fatia A, também com `--ir`.
4. Fatia C: uma cópia do arquivo no scratchpad com `approval ghost_case` devolve 1 e a linha da palavra `operator`.
5. Fatia D: uma cópia começando com `módulo` e com `pending -> shipped` devolve 1 e a mensagem em português; a mesma cópia com `module`, a inglesa.
6. `bun run agentic compile --check`, `bun run agentic verify 0001` (`done`), `bun run build`, `bun run test:package`, `bun run skills:install --check`, `bun test test/evals-verification-scope.test.ts`.
7. O job `evals` (cerca de 27 minutos) fica para o CI de cada PR.

## Execução

Referências: **ub-mode** (`~/.claude/skills/ub-mode/SKILL.md`: fazer funcionar, depois acertar com medição, depois praticar); **`crapper`, `dryer`, `mutator`** (risco por função abaixo de 10, duplicação de 0,8 ou mais sai, teste de mutação; o resultado vai numa seção "ub-mode" da descrição da PR); **Ponytail** (a menor mudança que resolve tudo); **SDD** (`superpowers:subagent-driven-development`: uma tarefa por subagente, com revisão depois de cada uma); **gate** (as conferências do CI em `.github/workflows/ci.yml`); **comandos desta máquina** (push, fetch, edição de PR e `crapper` com Bun) no `CLAUDE.local.md` da raiz. O repositório é `joao-oliveira-softtor/nestjs-agentic-ddd-architecture`; o e-mail esperado em `git config user.email` é o da Softtor.

1. **Revisão do plano.** Feita por mim com os cinco revisores EGM (resultado em "Revisão do plano"), porque a saída do modo de plano foi interrompida e não trouxe o veredito do workbench.
2. **Sub-issues.** Criar quatro sub-issues da #214 (uma por fatia), cada uma com a entrega, os requisitos e os critérios das tarefas dela, copiados deste plano com a fonte. Ligar com `gh api --method POST repos/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/214/sub_issues -F sub_issue_id=<id numérico da issue criada>`. Gravar os quatro números na tabela "Fatias". Anotar na #218 o pedido de dizer qual lista estourou o limite.
3. **Local de trabalho.** A worktree da fatia A já existe (`.claude/worktrees/lang-214-a`, branch `feat/lang-ir-214`, criada de `origin/main` em `2878e94`, com a suíte de linha de base passando: 2017 testes). Remover a worktree `docs-agents-213`, que ficou da PR #221. Cada fatia seguinte ganha a própria worktree e a própria branch, criadas a partir da branch da fatia anterior.
4. **Setup do SDD** com este plano (as tarefas têm o título `### Task N:`), para o progresso sobreviver a uma compactação.
5. **Tarefas.** As 11, na ordem das fatias, pela ub-mode e pelo Ponytail. Não redesenhar: divergência e motivo vão para a descrição da PR. Todo prompt de subagente leva o que a seção "Implementação" lista, manda seguir a ub-mode, pede a solução mínima, proíbe ampliar o escopo e informa objetivo, arquivos, formato da resposta (até 15 linhas) e o que não fazer.
6. **Lotes paralelos** (Task 1 com Task 2; Task 9 com Task 10): carregar `superpowers:dispatching-parallel-agents` e lançar um subagente por tarefa numa mensagem só. Esses implementadores não fazem commit, não usam `git stash` e rodam só os testes da própria tarefa. Ao fim do lote, a sessão roda `typecheck`, `lint` e a suíte do CI, faz um commit por tarefa só com os arquivos dela, roda o revisor de tarefa do SDD em cada uma e grava o progresso. É a exceção declarada à regra do SDD de um implementador por vez.
7. **Fila** (as outras tarefas): pelo SDD, uma por subagente, com revisão depois de cada uma.
8. **Modelos**, explícitos em cada despacho: `sonnet` para todas as tarefas deste plano; `opus` para a revisão final de cada fatia e para causa raiz difícil; `haiku` só para mudança mecânica com brief completo. Arquitetura nunca no Haiku.
9. **Commits** pequenos, um por tarefa, dizendo por quê, o que mudou e como foi provado. Sem atribuição ao Claude. Conferir `git config user.email` antes do primeiro commit.
10. **Ao fechar cada fatia:** conferência final; `crapper`, `dryer` e `mutator` nos arquivos do diff (apagar `coverage/`, `.metrics/` e `target/` antes do commit); revisão de segurança focada pela skill `security-audit` (o comando lê um arquivo local e não executa nada dele; na fatia C, conferir que o `validate` não lê arquivo com o registro vazio); skill `code-review` no diff. Push da branch e PR com base na branch da fatia anterior (a fatia A, contra a `main`). A descrição diz "empilhada sobre #N", a ordem de merge, os requisitos atendidos, o que a PR faz além deles (os itens de "Sem pedido por trás" daquela fatia), a seção "ub-mode" e o resultado das revisões. Edição da descrição com `gh api -X PATCH`.
11. **Depois de cada PR:** acompanhar CI e revisões pela skill `babysit-pr:babysit-pr`, enquanto a fatia seguinte começa. Push novo numa fatia de baixo: rebase das de cima e o gate de novo nelas.
12. **Merge:** nunca sem você pedir. Quando pedir, de baixo para cima: antes de mergear uma fatia, trocar a base da PR de cima para a `main`; depois do merge, conferir o CI da de cima contra a `main`.
13. **No fim:** `claude-md-management:revise-claude-md`, quando o gate da última fatia fechar.

## Revisão do plano

Você aprovou o plano em 30/11/2026. A saída do modo de plano foi interrompida antes de eu receber o veredito da revisão do workbench, então rodei os cinco revisores EGM (zoom-out, comprehension, design, implementation-readiness, codebase-details).

Rodada 1: 1 bloqueio e 30 achados maiores; 4 revisores deram GO e 1 deu NO-GO.

- **Bloqueio (corrigido):** o plano dizia que o `spec` "passa a carregar" a biblioteca do TypeScript. Ele já carrega hoje. Corrigi o texto do ADR e tirei o risco.
- **Mudanças de desenho aceitas, todas para menos:**
  - o esquema dos campos sai do próprio zod, com o mapa de tipos do gerador (somem duas tabelas, a regra de ciclo e o risco de expansão sem limite);
  - a spec impressa não ganha `relations` nem `operators` (ficam na IR, vista por `--ir`);
  - "qual lista estourou" saiu do escopo (não está escrito na #214);
  - nenhum código de erro novo;
  - só `usecase` em inglês;
  - `TYPE_WORDS` nasce de `PRIMITIVE_NAMES`;
  - `--ir` imprime com `stableStringify`, como o comando `ir`.
- **Precisão aceita:** linha "Seções" em cada tarefa e a lista do que todo despacho leva; a gramática da etapa 1 dentro do plano; coluna "Vem de" na tabela da IR e a ordem de cada lista; ordem dos erros em todo passo e teste que fixa a sequência; linha apontada por cada erro do `validate`; os ajudantes do parser pelo nome e o cuidado com `[]`; a contagem de `KEYWORDS` por fatia; critérios de tarefa de lote paralelo sem `typecheck` nem `lint` do repositório; textos exatos para o `README.md` e o `docs/ROADMAP.md`; colunas "Exemplo canônico" e "Dispara com" no Apêndice C, com C27 e C28 testadas de ponta a ponta; `positionOf` movido para não haver import em círculo; língua do arquivo por qualquer primeira palavra portuguesa, sem diferenciar maiúscula; C21 reescrita (a mensagem antiga apontava o dono errado); C23 sem `[]`; duplicata em `contains`, `references`, `can` e `approval` é erro; `checkExtras` roda junto com o `validateDelta`.
- **Rejeitados, com o motivo:**
  - testar ports e relações contra os fixtures `pedido.ts` e `ports.ts`: exigiria um gêmeo em texto de cada fixture; na etapa 4 a prova sai de graça. A diferença de objetos de valor que o revisor apontou ficou escrita em "Limites conhecidos" e vai para o ADR;
  - separar tipos amigáveis numa quinta PR: tipos e mensagens vêm da mesma frase da issue e são um assunto;
  - limites de tamanho para os extras: o arquivo é local; os limites entram na #218, quando o texto vier de fora;
  - conferir `approval` contra `can` dentro do `checkExtras`, para apontar a palavra exata: duplicaria uma regra que o `validate` já tem.

Não rodei uma segunda rodada: o bloqueio era uma frase, e a regra pede nova rodada só para quem bloqueou. Se você quiser, rodo o codebase-details de novo antes do primeiro código.

O que eu fiz antes de perceber que o modo de plano ainda estava ativo, depois do seu "aprovado": criei a worktree da fatia A e rodei a suíte de linha de base nela, e comentei na #216 a nota sobre regras de entrada. Nenhum arquivo do repositório foi alterado.

O que não conferi:

- O caminho inteiro (texto, `langIR`, `validate`), porque `langIR` ainda não existe. A Task 7 tem o teste.
- O formato exato que o zod devolve para `z.unknown()` dentro de um objeto (se entra em `required`). Os testes conferem o resultado.
- A mensagem exata de cada linha do Apêndice C foi lida no código em 30/11/2026 e conferida pelo revisor codebase-details; os testes de ponta a ponta da Task 11 conferem de novo.

## Apêndice A: o que entra no fim de `examples/orders/orders.agentic`

Fatia B (depois do último evento):

```

value OrderItemInput "Item informado ao criar um pedido." {
  sku: string
  quantity: number
  unit_price: number
}

usecase create_order "Cria um pedido pendente para um cliente com os itens informados." {
  when "Quando o cliente quer abrir um novo pedido."
  unless "Para alterar itens de um pedido que já existe."
  input {
    order_id: string
    customer_id: string
    items: OrderItemInput[]
  }
  output {
    order_id: string
    status: string
    total: number
  }
  uses Order.create
  emits OrderCreated
}

usecase confirm_order "Confirma um pedido pendente." {
  when "Quando o cliente ou o atendente confirmar um pedido pendente."
  unless "Para pedidos já confirmados ou cancelados."
  input {
    order_id: string
  }
  output {
    order_id: string
    status: string
  }
  uses Order.confirm
  emits OrderConfirmed
}

usecase cancel_order "Cancela um pedido pendente ou confirmado." {
  when "Quando o cliente desistir de um pedido que ainda não foi cancelado."
  unless "Para pedidos já cancelados."
  input {
    order_id: string
    reason: string
  }
  output {
    order_id: string
    status: string
  }
  uses Order.cancel
  emits OrderCancelled
}
```

Fatia C (depois do último caso de uso):

```

operator order-operator "Opera o ciclo de vida de pedidos de compra: criar, confirmar e cancelar. Use quando a mensagem pedir uma ação sobre um pedido." {
  instructions "Você opera pedidos de compra. Use apenas as tools disponíveis. Identifique o pedido pelo id antes de agir e responda em português."
  can create_order, confirm_order, cancel_order
  approval cancel_order
}
```

Nomes, descrições, `when`, `unless`, `uses`, `emits`, nomes dos campos e o operator inteiro são cópia de `examples/orders/application/*.ts` e de `examples/orders/operators/order.operator.ts` (conferido letra por letra pelo revisor). `OrderItemInput` e a descrição dele são escolha minha.

Delta esperado para o que entra (campos são `{ name, type }`, na ordem do arquivo):

- `valueObjects[2]`: `name` `"OrderItemInput"`, a descrição, `fields` `sku: string`, `quantity: number`, `unit_price: number`.
- `useCases[0]`: `name` `"create_order"`, a descrição, `whenToUse`, `whenNotToUse`, `input` `order_id: string`, `customer_id: string`, `items: OrderItemInput[]`, `output` `order_id: string`, `status: string`, `total: number`, `uses` `["method:Order.create"]`, `emits` `["OrderCreated"]`. Sem a chave `ports`.
- `useCases[1]`: `"confirm_order"`, `input` `order_id: string`, `output` `order_id: string`, `status: string`, `uses` `["method:Order.confirm"]`, `emits` `["OrderConfirmed"]`.
- `useCases[2]`: `"cancel_order"`, `input` `order_id: string`, `reason: string`, `output` `order_id: string`, `status: string`, `uses` `["method:Order.cancel"]`, `emits` `["OrderCancelled"]`.
- `extras.operators[0]` (fatia C): `name` `"order-operator"`, a descrição, as instruções, `useCases` `["create_order", "confirm_order", "cancel_order"]`, `requiresApproval` `["cancel_order"]`. `extras.relations` tem uma entrada, com as duas listas vazias.

## Apêndice B: textos pequenos para os testes

Primeiro texto (fatia B: port e caso de uso):

```
module shop

entity Product "A product." {
  states draft | published

  static create(id: string): Product "Creates a draft product." {
    emits ProductCreated
  }

  publish() "Publishes a draft." {
    draft -> published
  }
}

event ProductCreated of Product "A product was created." {
  productId: string
}

port ProductRepository of Product "Stores products." {
  save(product: Product) "Saves a product."
  findById(id: string): Product "Finds a product by id."
}

usecase create_product "Creates a product." {
  when "When a new product arrives."
  unless "For a product that already exists."
  input {
    product_id: string
    note?: string
  }
  output {
    product_id: string
  }
  uses Product.create
  emits ProductCreated
  needs ProductRepository
}
```

Delta esperado para o port e o caso de uso:

- `ports[0]`: `name` `"ProductRepository"`, `root` `"Product"`, `description` `"Stores products."`, `methods` com `save` (`params` `product: Product`, `returns` `"void"`, `description` `"Saves a product."`) e `findById` (`params` `id: string`, `returns` `"Product"`, `description` `"Finds a product by id."`), nessa ordem.
- `useCases[0]`: `name` `"create_product"`, `description` `"Creates a product."`, `whenToUse` `"When a new product arrives."`, `whenNotToUse` `"For a product that already exists."`, `input` `product_id: string`, `note?: string`, `output` `product_id: string`, `uses` `["method:Product.create"]`, `emits` `["ProductCreated"]`, `ports` `["ProductRepository"]`.

A versão em português troca só as palavras fixas, palavra por palavra, nunca dentro dos textos entre aspas: `module` → `módulo`, `entity` → `entidade`, `states` → `estados`, `static` → `estático`, `emits` → `emite`, `event` → `evento`, `of` → `de`, `port` → `porta`, `usecase` → `caso-de-uso`, `when` → `quando`, `unless` → `exceto`, `input` → `entrada`, `output` → `saída`, `uses` → `usa`, `needs` → `precisa`.

Segundo texto (fatia C: relações e operator). É o primeiro texto mais o que segue; a entidade `Product` ganha as duas linhas de relação logo depois da linha `states`:

```
  contains Price, Variant
  references Supplier
```

e, depois do caso de uso:

```
value Price "A price." {
  amount: number
}

entity Variant "A variant of a product." {
}

entity Supplier "A supplier." {
}

operator shop-operator "Operates the shop." {
  instructions "Create products when asked."
  can create_product
  approval create_product
}
```

`extras` esperados: `relations` com três entradas, na ordem `Product`, `Variant`, `Supplier`: a primeira `{ contains: ["Price", "Variant"], references: ["Supplier"] }`, as outras duas com as listas vazias; `operators[0]`: `name` `"shop-operator"`, `description` `"Operates the shop."`, `instructions` `"Create products when asked."`, `useCases` `["create_product"]`, `requiresApproval` `["create_product"]`.

Em português, as palavras novas são `contains` → `contém`, `references` → `referencia`, `value` → `valor`, `operator` → `operador`, `instructions` → `instruções`, `can` → `pode`, `approval` → `aprovação`.

## Apêndice C: tabela de mensagens (fatia D)

"Padrão" é uma expressão regular sobre a mensagem canônica inteira (`^…$`, opção `s`). `$1` e `$2` são os grupos. A ordem de busca é a ordem das linhas na tabela, de cima para baixo; o número é só um nome. "igual" quer dizer a mensagem canônica sem mudança. Dentro das tabelas, `\|` quer dizer `|`.

### Léxico e parser (código `lang.syntax`)

| # | Padrão | Inglês | Português |
|---|---|---|---|
| C1 | `unknown character (".*")` | igual | `caractere desconhecido $1` |
| C2 | `text is not closed on the same line` | igual | `o texto não foi fechado na mesma linha` |
| C3 | `unknown escape (".*")` | igual | `escape desconhecido $1` |
| C4 | `expected (.+), found (.+)` | igual | `esperava <esperado>, encontrou <encontrado>` (dicionários abaixo) |
| C5 | `(.+) is declared twice` | igual | `"<palavra>" aparece duas vezes` (dicionário abaixo) |

Dicionário de "esperado" (rótulo que não está aqui fica como está):

| Inglês | Português |
|---|---|
| `module` | `módulo` |
| `entity, value, event, port, usecase or operator` | `entidade, valor, evento, porta, caso-de-uso ou operador` |
| `a name` | `um nome` |
| `a text in double quotes` | `um texto entre aspas` |
| `of` | `de` |
| `states, rule, contains, references or a method` | `estados, regra, contém, referencia ou um método` |
| `example` | `exemplo` |
| `given` | `dado` |
| `when` | `quando` |
| `then` | `então` |
| `a name or ")"` | `um nome ou ")"` |
| `"," or ")"` | `"," ou ")"` |
| `":" or a text in double quotes` | `":" ou um texto entre aspas` |
| `a transition, emits or rule` | `uma transição, emite ou regra` |
| `"\|" or "->"` | `"\|" ou "->"` |
| `a name or "}"` | `um nome ou "}"` |
| `a method or "}"` | `um método ou "}"` |
| `when, unless, input, output, uses, emits or needs` | `quando, exceto, entrada, saída, usa, emite ou precisa` |
| `instructions, can or approval` | `instruções, pode ou aprovação` |
| `instructions` | `instruções` |
| `can` | `pode` |

Dicionário de "encontrado": `a text` vira `um texto`; `the end of the file` vira `o fim do arquivo`; o que vem entre aspas fica igual.

Dicionário de C5: `states` → `estados`; `the transition` → `a transição`; `emits` → `emite`; `contains` → `contém`; `references` → `referencia`; `when` → `quando`; `unless` → `exceto`; `input` → `entrada`; `output` → `saída`; `uses` → `usa`; `needs` → `precisa`; `instructions` → `instruções`; `can` → `pode`; `approval` → `aprovação`. Palavra fora do dicionário fica como está.

### Validação do Delta

O texto dos grupos perde os prefixos de tipo antes de entrar na frase; a frase pronta não é alterada.

| # | Código | Padrão | Inglês | Português |
|---|---|---|---|---|
| C6 | `delta.invalid-identifier` | `(".*") is not a valid kebab-case module name` | `$1 cannot name the module: use unaccented lowercase letters and digits, with a single hyphen between words (for example: orders, customer-care)` | `$1 não pode ser o nome do módulo: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras (por exemplo: orders, customer-care)` |
| C7 | idem | `(".*") is not a valid PascalCase entity name` | `$1 cannot name this entity: start with a capital letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as Date or Map (for example: Order, OrderItem)` | `$1 não pode ser o nome desta entidade: comece com letra maiúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como Date ou Map (por exemplo: Order, OrderItem)` |
| C8 | idem | `(".*") is not a valid PascalCase value object name` | `$1 cannot name this value: start with a capital letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as Date or Map (for example: Order, OrderItem)` | `$1 não pode ser o nome deste valor: comece com letra maiúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como Date ou Map (por exemplo: Order, OrderItem)` |
| C9 | idem | `(".*") is not a valid PascalCase port name` | `$1 cannot name this port: start with a capital letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as Date or Map (for example: Order, OrderItem)` | `$1 não pode ser o nome desta porta: comece com letra maiúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como Date ou Map (por exemplo: Order, OrderItem)` |
| C10 | idem | `(".*") is not a valid PascalCase event name` | `$1 cannot name this event: start with a capital letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as Date or Map (for example: Order, OrderItem)` | `$1 não pode ser o nome deste evento: comece com letra maiúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como Date ou Map (por exemplo: Order, OrderItem)` |
| C11 | idem | `(".*") is not a valid snake_case use-case name` | `$1 cannot name this use case: use unaccented lowercase letters and digits, with a single underscore between words, at most 64 characters (for example: cancel_order)` | `$1 não pode ser o nome deste caso de uso: use letras minúsculas sem acento e dígitos, com um sublinhado entre as palavras, até 64 caracteres (por exemplo: cancel_order)` |
| C12 | idem | `(".*") is not a valid camelCase method name` | `$1 cannot name this method: start with a lowercase letter and use only unaccented letters and digits (for example: cancel, addItem)` | `$1 não pode ser o nome deste método: comece com letra minúscula e use só letras sem acento e dígitos (por exemplo: cancel, addItem)` |
| C13 | idem | `(".*") is not a valid camelCase parameter name` | `$1 cannot name this parameter: start with a lowercase letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as class or new (for example: reason, orderId)` | `$1 não pode ser o nome deste parâmetro: comece com letra minúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como class ou new (por exemplo: reason, orderId)` |
| C14 | idem | `(".*") is not a valid field name` | `$1 cannot name this field: start with a lowercase letter and use only unaccented letters, digits and underscores (for example: total, unit_price)` | `$1 não pode ser o nome deste campo: comece com letra minúscula e use só letras sem acento, dígitos e sublinhados (por exemplo: total, unit_price)` |
| C15 | idem | `(".*") is not a valid kebab-case invariant id` | `$1 cannot identify this rule: use unaccented lowercase letters and digits, with a single hyphen between words (for example: total-not-negative)` | `$1 não pode ser o identificador desta regra: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras (por exemplo: total-nao-negativo)` |
| C16 | idem | `(".*") clashes with a built-in or inherited member` | `$1 cannot name this method: the framework already uses that name` | `$1 não pode ser o nome deste método: o framework já usa esse nome` |
| C17 | idem | `(".*") is a reserved Windows device name and cannot be a file name` | `$1 cannot be used as a name: Windows reserves it` | `$1 não pode ser usado como nome: o Windows reserva essa palavra` |
| C18 | idem | `class (".*") would shadow a name the generated file uses` | `this use case cannot have this name: written without underscores ($1) it is a word the programming language already uses` | `este caso de uso não pode ter este nome: sem os sublinhados ($1) ele vira uma palavra que a linguagem de programação já usa` |
| C19 | idem | `port (".*") would give a constructor parameter named after a reserved word` | `port $1 cannot be needed under this name: with a lowercase first letter it is a word the programming language already uses` | `a porta $1 não pode ser usada com este nome: com a primeira letra minúscula ele vira uma palavra que a linguagem de programação já usa` |
| C48 | idem | `"method:(.*)" must look like method:Entity.method` | `"$1" does not name a method: write the entity, a dot and the method, with the entity starting with a capital letter and the method with a lowercase letter, both with unaccented letters and digits only (for example: Order.cancel)` | `"$1" não indica um método: escreva a entidade, um ponto e o método, a entidade começando com maiúscula e o método com minúscula, os dois só com letras sem acento e dígitos (por exemplo: Order.cancel)` |
| C20 | `delta.name-collision` | `(".*") is declared twice in the Delta` | `$1 is declared twice in this file` | `$1 foi declarado duas vezes neste arquivo` |
| C21 | idem | `class (".*") \(".*"\) is already declared in this Delta` | `the name $1 is used by more than one declaration in this file: entities, values, ports, events and use cases share one set of names, and a value or a use case also reserves names made from its own (for example: OrderItemProps, CancelOrderInput)` | `o nome $1 é usado por mais de uma declaração neste arquivo: entidades, valores, portas, eventos e casos de uso dividem os mesmos nomes, e um valor ou um caso de uso também reserva nomes feitos a partir do seu (por exemplo: OrderItemProps, CancelOrderInput)` |
| C22 | idem | `(".*") is listed twice` | `$1 is listed twice` | `$1 aparece duas vezes na lista` |
| C23 | `delta.type-invalid` | `"(.*?)(?:\[\])*" is not an allowed type` | `"$1" is not a type: use text, number, boolean, timestamp, the name of an entity or value declared in this file, or "list of" one of them` | `"$1" não é um tipo: use texto, número, booleano, data-hora, o nome de uma entidade ou de um valor declarado neste arquivo, ou "lista de" um deles` |
| C24 | `delta.reference-unknown` | `type (".*") is not declared` | `type $1 is not declared in this file: declare it as an entity or a value` | `o tipo $1 não está declarado neste arquivo: declare-o como entidade ou valor` |
| C25 | idem | `event (".*") is not declared in module ".*"` | `event $1 is not declared in this file` | `o evento $1 não está declarado neste arquivo` |
| C26 | idem | `state (".*") is not declared` | `state $1 is not in the states of this entity` | `o estado $1 não está nos estados desta entidade` |
| C29 | idem | `entity (".*") is not declared in (?:module\|this Delta or in module) ".*"(?: of the base)?` | `entity $1 is not declared in this file` | `a entidade $1 não está declarada neste arquivo` |
| C30 | idem | `"method:(.*)" is not declared in module ".*"` | `"$1" is not a method declared in this file` | `"$1" não é um método declarado neste arquivo` |
| C31 | idem | `"method:(.*)" emits (".*"), which is missing from emits` | `"$1" emits $2, so this use case must list $2 in emits` | `"$1" emite $2, então este caso de uso precisa listar $2 em emite` |
| C32 | idem | `event (".*") is not emitted by any method in uses` | `event $1 is not emitted by any method this use case uses` | `o evento $1 não é emitido por nenhum método que este caso de uso usa` |
| C33 | idem | `port (".*") is not declared in module ".*"` | `port $1 is not declared in this file` | `a porta $1 não está declarada neste arquivo` |
| C46 | idem | `(".*") is not an entity or value declared in this file` | igual | `$1 não é uma entidade nem um valor declarado neste arquivo` |
| C47 | idem | `use case (".*") is not declared in this file` | igual | `o caso de uso $1 não está declarado neste arquivo` |
| C34 | `delta.schema-invalid` | `must not be empty or whitespace only` | `this text cannot be empty` | `este texto não pode ficar vazio` |
| C35 | idem | `a required parameter cannot follow an optional one` | igual | `um parâmetro obrigatório não pode vir depois de um opcional` |
| C36 | idem | `must have at most (\d+) characters` | `this text is too long: the limit is $1 characters` | `este texto é longo demais: o limite é de $1 caracteres` |
| C27 | idem | `Too big: expected string to have <=(\d+) characters` | `this name or text is too long: the limit is $1 characters` | `este nome ou texto é longo demais: o limite é de $1 caracteres` |
| C28 | idem | `Too big: expected array to have <=(\d+) items` | `too many items in this list: the limit is $1` | `há itens demais nesta lista: o limite é $1` |

### Regras da IR

O texto dos grupos perde os prefixos de tipo antes de entrar na frase.

| # | Código | Padrão | Inglês | Português |
|---|---|---|---|---|
| C37 | `validate.operator-name-format` | `operator:(.*): name must be kebab-case with up to 64 characters` | `"$1" cannot name this operator: use unaccented lowercase letters and digits, with a single hyphen between words, at most 64 characters (for example: order-operator)` | `"$1" não pode ser o nome deste operador: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras, até 64 caracteres (por exemplo: order-operator)` |
| C38 | `validate.operator-approval-unknown` | `operator:(.*): requiresApproval cites usecase:(.*), which is not in useCases` | `approval lists "$2", which is not in the can list of this operator` | `aprovação lista "$2", que não está na lista pode deste operador` |
| C39 | `validate.required-empty` | `operator:(.*): description is required and cannot be empty` | `the description of operator "$1" cannot be empty` | `a descrição do operador "$1" não pode ficar vazia` |
| C40 | idem | `operator:(.*): instructions is required and cannot be empty` | `the instructions of operator "$1" cannot be empty` | `as instruções do operador "$1" não podem ficar vazias` |
| C41 | `validate.duplicate-id` | `duplicate ID operator:(.*) \(also declared in .*\)` | `operator "$1" is declared twice in this file` | `o operador "$1" foi declarado duas vezes neste arquivo` |
| C42 | `validate.references-value-object` | `entity:(.*): references can only point to an entity, not to valueobject:(.*)` | `"$1" references "$2", which is a value: references accepts only entities (for a value, use contains)` | `"$1" referencia "$2", que é um valor: referencia só aceita entidade (para um valor, use contém)` |
| C43 | `validate.contains-multiple-owners` | `entity:(.*) is in the contains of more than one owner \((.*)\)` | `"$1" is contained by more than one entity ($2): only one entity can contain it` | `"$1" está contido em mais de uma entidade ($2): só uma entidade pode contê-lo` |
| C44 | `validate.contains-cycle` | `entity:(.*): contains cycle between entities` | `"$1" is part of a contains loop: an entity cannot contain itself, directly or through other entities` | `"$1" faz parte de um ciclo de contém: uma entidade não pode conter a si mesma, nem direto nem por outras entidades` |
| C45 | `validate.port-root-not-aggregate` | `port:(.*): root cites entity:(.*), which is not an aggregate root` | `port "$1" is of "$2", which another entity contains: a port can only be of an entity that no other entity contains` | `a porta "$1" é de "$2", que outra entidade contém: uma porta só pode ser de uma entidade que nenhuma outra contém` |

### Exemplo canônico e texto que dispara cada linha

"Exemplo canônico" é a entrada do teste da Task 10. "Dispara com" é o trecho do teste de ponta a ponta da Task 11: ele entra num arquivo que começa com `module m` (ou `módulo m`) e, quando o trecho precisa, tem a entidade base `entity Order "An order." { states pending | done  create() "Creates." { emits Made }  }` e o evento `event Made of Order "Made." { id: string }`.

| # | Exemplo canônico | Dispara com |
|---|---|---|
| C1 | `unknown character "@"` | `module m @` |
| C2 | `text is not closed on the same line` | `entity A "x` no fim de uma linha |
| C3 | `unknown escape "\q"` | `entity A "a\q" { }` |
| C4 | `expected entity, value, event, port, usecase or operator, found "x"` | `module m x` |
| C5 | `states is declared twice` | uma entidade com duas linhas `states a` |
| C6 | `"Orders" is not a valid kebab-case module name` | `module Orders` |
| C7 | `"order" is not a valid PascalCase entity name` | `entity order "x" { }` |
| C8 | `"item" is not a valid PascalCase value object name` | `value item "x" { }` |
| C9 | `"repo" is not a valid PascalCase port name` | `port repo of Order "x" { }` |
| C10 | `"made" is not a valid PascalCase event name` | `event made of Order "x" { }` |
| C11 | `"Cancel" is not a valid snake_case use-case name` | `usecase Cancel "x" { when "w" }` |
| C12 | `"Cancel" is not a valid camelCase method name` | na entidade, `Cancel() "x"` |
| C13 | `"Reason" is not a valid camelCase parameter name` | na entidade, `cancel(Reason: string) "x"` |
| C14 | `"Total" is not a valid field name` | `value Money "x" { Total: number }` |
| C15 | `"Bad_Id" is not a valid kebab-case invariant id` | na entidade, `rule Bad_Id "t" example given "a" when "b" then "c"` |
| C16 | `"<nome>" clashes with a built-in or inherited member` | na entidade, um método com o primeiro nome de `INSTANCE_MEMBERS` em `src/compiler/delta/names.ts` |
| C17 | `"con" is a reserved Windows device name and cannot be a file name` | `entity Con "x" { }` |
| C18 | `class "Date" would shadow a name the generated file uses` | `usecase date "x" { when "w" }` |
| C19 | `port "Class" would give a constructor parameter named after a reserved word` | `port Class of Order "x" { }` e `usecase u "x" { when "w" needs Class }` |
| C48 | `"method:order.create" must look like method:Entity.method` | `usecase u "x" { when "w" uses order.create }` |
| C20 | `"invariant:Order/r" is declared twice in the Delta` | na entidade, duas regras com o id `r` |
| C21 | `class "Order" ("entity:Order") is already declared in this Delta` | duas entidades chamadas `Order` |
| C22 | `"Made" is listed twice` | no método `create`, `emits Made, Made` |
| C23 | `"money[]" is not an allowed type` | `value V "x" { a: money[] }` |
| C24 | `type "Money" is not declared` | `value V "x" { a: Money }` |
| C25 | `event "Ghost" is not declared in module "m"` | na entidade, `go() "x" { emits Ghost }` |
| C26 | `state "shipped" is not declared` | na entidade, `go() "x" { pending -> shipped }` |
| C29 | `entity "Ghost" is not declared in this Delta or in module "m" of the base` | `event E of Ghost "x" { }` |
| C30 | `"method:Order.ghost" is not declared in module "m"` | `usecase u "x" { when "w" uses Order.ghost }` |
| C31 | `"method:Order.create" emits "Made", which is missing from emits` | `usecase u "x" { when "w" uses Order.create }` |
| C32 | `event "Made" is not emitted by any method in uses` | `usecase u "x" { when "w" emits Made }` |
| C33 | `port "Ghost" is not declared in module "m"` | `usecase u "x" { when "w" needs Ghost }` |
| C46 | `"Ghost" is not an entity or value declared in this file` | na entidade, `contains Ghost` |
| C47 | `use case "ghost_case" is not declared in this file` | `operator op "x" { instructions "i" can ghost_case }` |
| C34 | `must not be empty or whitespace only` | `entity A "" { }` |
| C35 | `a required parameter cannot follow an optional one` | na entidade, `go(a?: string, b: string) "x"` |
| C36 | `must have at most 1000 characters` | uma regra cujo `given` tem 1001 letras (gerado no teste) |
| C27 | `Too big: expected string to have <=200 characters` | uma entidade com nome de 201 letras (gerado no teste) |
| C28 | `Too big: expected array to have <=20 items` | um método com 21 parâmetros (gerado no teste) |
| C37 | `operator:Order_Op: name must be kebab-case with up to 64 characters` | `operator Order_Op "x" { instructions "i" can u }`, com o caso de uso `u` declarado |
| C38 | `operator:op: requiresApproval cites usecase:v, which is not in useCases` | dois casos de uso `u` e `v`; `operator op "x" { instructions "i" can u approval v }` |
| C39 | `operator:op: description is required and cannot be empty` | `operator op "" { instructions "i" can u }` |
| C40 | `operator:op: instructions is required and cannot be empty` | `operator op "x" { instructions "" can u }` |
| C41 | `duplicate ID operator:op (also declared in m.agentic:9)` | dois operators chamados `op` |
| C42 | `entity:Order: references can only point to an entity, not to valueobject:Money` | `value Money "x" { a: number }` e, na entidade, `references Money` |
| C43 | `entity:C is in the contains of more than one owner (entity:A, entity:B)` | entidades `A` e `B`, as duas com `contains C`, e a entidade `C` |
| C44 | `entity:B: contains cycle between entities` | `A` com `contains B` e `B` com `contains A` |
| C45 | `port:Repo: root cites entity:B, which is not an aggregate root` | `A` com `contains B` e `port Repo of B "x" { }` |

Casos de uso `u` e `v` usados acima: `usecase u "x" { when "w" }` e `usecase v "x" { when "w" }`.
