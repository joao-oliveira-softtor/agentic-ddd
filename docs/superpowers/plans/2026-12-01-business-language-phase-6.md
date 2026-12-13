> Situação: plano revisado pela EGM; decisões fechadas pelo Fable em 2026-12-01 (F2 A1 B1 C1 Da1 Db1 Dc1 Dd1 De1 E1 G1 H1, e as escolhas do gestor). Nenhum código desta etapa foi escrito. Sub-issues: #245, #246, #247.

# Plano: linguagem de negócio, etapa 6 (o Domain MCP aceita o texto)

## Contexto

As etapas 1 e 2 (issues #213 e #214, na `main`) leem um módulo escrito em texto (`.agentic`), validam e montam o Delta e a IR. A etapa 3 (#215, em execução) tira do texto o grafo, as ondas, os pacotes e os briefs.

Hoje o Domain MCP (o servidor que um agente de fora usa para ler o domínio e propor mudanças) só recebe uma proposta como JSON: a ferramenta `propose_change` recebe um Delta, monta o esqueleto, compila numa worktree temporária e devolve o bundle. A etapa 6 faz a mesma ferramenta aceitar o texto no lugar do JSON, com limites para o texto que vem de fora.

**O achado que muda o tamanho da etapa** (medido em `cc7fecd`, ver "Levantamento"): o texto descreve um módulo inteiro e só valida o que ele mesmo declara. Por isso, hoje, um texto só passa pelo `propose_change` quando **tudo o que ele declara é novo na base e nada cita um item que já existe nela**:

- o `orders.agentic` inteiro, mandado contra o próprio `orders`, dá 7 erros `delta.name-collision` ("already exists in the base");
- um texto parcial que cita `Order.cancel` falha no `checkLang` (`delta.reference-unknown`: "is not a method declared in this file");
- o texto não tem como escrever o que o JSON escreve com `entityAdditions` e `useCaseAdditions` (método novo numa entidade que já existe);
- um texto com itens novos e autossuficientes (uma entidade nova, o evento e o caso de uso dela) passa no `checkLang`, na validação contra a base e no `renderDelta`.

Mandar o texto inteiro e deixar o servidor calcular a diferença é a etapa 5 (#217); remover e renomear é a etapa 4 (#216). A decisão F fecha o que esta etapa aceita: o Fable escolheu a F2 (o trecho pode citar itens da base, sem alterar item existente).

O segundo achado: o texto declara operators e relações (`contains`, `references`), e o Delta não os carrega ([ADR-0010](../../adr/ADR-0010.md) D1). Sem cuidado, o `propose_change` descartaria essa parte do texto em silêncio (medido: `checkLang` de um texto com operator dá um Delta sem operator). A decisão F também fecha isso.

## Termos usados neste plano

- **Fable**: quem decide nesta etapa (o orquestrador que lançou o gestor). **Gestor**: o agente que escreveu este plano e coordena a execução. **Operário**: o subagente que implementa uma tarefa.
- **Domain MCP**: o servidor de `src/mcp/index.ts` (`createDomainServer`, `src/mcp/index.ts:257`), por stdio (local, sem autenticação) ou HTTP (OAuth, escopo por módulo). As duas formas registram as mesmas ferramentas.
- **Delta**: o JSON de uma proposta (`src/compiler/delta/schema.ts`), validado por `validateDelta`. **`LIMITS`**: os tetos do Delta (`schema.ts:20-38`). **Bundle**: o que `propose_change` devolve (manifesto, hash e arquivos). **Base**: o projeto no commit `HEAD` contra o qual o bundle é validado e compilado.
- **IR**: a representação do domínio (`src/contracts/ir.ts`); a do texto sai de `langIR`. Uma entidade da IR tem `contains?` e `references?` (`ir.ts:58-59`); a IR tem `operators`. `baseIR()` (`src/compiler/delta/additions-fixture.ts`) é a IR de teste do módulo `shop`.
- **`checkLang`**: a função que lê o texto e devolve `{ ok: true, delta, ir }` ou `{ ok: false, errors }`, cada erro `{ code, message, line, column }` (`src/compiler/lang/check.ts:92`). Mensagens em inglês ou português pela primeira palavra do arquivo (ADR-0010 D4); a tradução acontece num lugar só, dentro de `checkLang` (`check.ts:91`).
- **Extras**: o que o texto declara e o Delta não tem: operators e relações (`checkExtras`, `check.ts:23-71`).
- **Lock publicado**: o modo do servidor que serve um lock fixo, sem cópia de trabalho (`--published`); nele `propose_change` é sempre recusado (`'published' in source`, `mcp/index.ts:143`), sem olhar o módulo. **Vaga**: a regra de uma proposta por vez por servidor (`withProposeSlot`, `index.ts:60-79`, `mcp.propose-busy`).
- **`AgenticError`**: o erro com código estável (`src/contracts/codes.ts`); `formatCoded` (`codes.ts:466`) escreve `mensagem [código]`.
- **Nota N1 a N5**: os cinco comentários da #218, na ordem (tabela "Requisitos").
- **Fatia**: uma PR pequena com a própria sub-issue (filha da #218). **Gate**: as conferências do CI (`.github/workflows/ci.yml`).
- **ub-mode**: testes primeiro, depois `crapper` (risco por função abaixo de 10), `dryer` (duplicação de 0,8 ou mais sai) e `mutator`, com o resultado numa seção "ub-mode" da PR. **Ponytail**: a menor mudança que resolve tudo. **SDD**: `superpowers:subagent-driven-development`. **EGM**: os cinco revisores do plano.

## Requisitos (com a origem)

| # | Requisito | Origem (citação literal) |
|---|---|---|
| R1 | O Domain MCP aceita o texto no lugar do Delta em JSON | #218: "The Domain MCP accepts business language text in place of the JSON Delta" |
| R2 | O texto é lido, nunca executado | #218: "(the text is read, never executed)" |
| R3 | Limite de tamanho para a entrada que vem de fora | #218: "with a size limit for input that comes from outside" |
| R4 | Suporte de editor só se uma medição pedir | #218: "Editor support (highlighting, completion) only if a measurement asks for it." |
| N1a | Tamanho do arquivo e número de erros impressos | comentário 1 (2026-11-29): "there is no limit on file size or on the number of errors printed (a file with 200,000 entities printed 200,001 lines)" |
| N1b | Cortar o nome em `found "…"` | comentário 1: "the parser's `found "…"` repeats the whole token in the message, while the Delta's `show()` cuts at 80 characters" |
| N1c | Caracteres invisíveis nas mensagens | comentário 1: "invisible characters are echoed as they are, so a no-break space shows as `unknown character " "`" |
| N2 | Dizer qual lista estourou | comentário 2 (2026-12-01): "when a list goes over a limit, the message should say which list" |
| N3.1 | Tamanho da saída e profundidade de `[]` | comentário 3: "Cap the input bytes before parsing and the array depth (5 to 10), or the output size." |
| N3.2 | Caminho do módulo preso à raiz | comentário 3: "If a later phase writes under that path or lets a client pick it, confine it to the project root." |
| N3.3 | Busca de campo por nome com `Object.hasOwn` | comentário 3: "Code that later looks a field up by name must use an own-key check (`Object.hasOwn`)." |
| N4a | Teto nas listas de operator e de relação | comentário 4: "The `extras` lists have no size cap: the `approval` and `can` lists of an operator, the number of `operator` blocks, and `contains`/`references`. The Delta caps its arrays at 200. Apply the same cap in `checkExtras`." |
| N4b | DFS recursiva e `find` O(n²) do `validate` | comentário 4: "both are safe today only because the Delta caps entities at 200" |
| N5a | `Object.hasOwn` nos dicionários de mensagem | comentário 5: "`Object.hasOwn` would close it if `localize` ever takes other input" |
| N5b | Cortar o nome nas mensagens de sintaxe | comentário 5: "`lang.syntax` messages print the found name whole (a 100,000-character name is echoed in full). Cap it, as the Delta messages already do at 80 characters." |

Já decidido, não reaberto: texto em inglês ou português e mensagens na língua do arquivo (ADR-0009 D3, ADR-0010 D4); o servidor nunca compila código do cliente e escreve toda string do cliente como literal escapado (ADR-0007 D8 e D9); a raiz dos caminhos do CLI é a pasta atual, com recusa de arquivo fora dela em `--packet` e `--brief` (etapa 3, decisão C1, [comentário na #215](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/215#issuecomment-7315760432)).

## Não objetivos

- Mandar o módulo inteiro e o servidor calcular a diferença contra a base: é a etapa 5 (#217).
- Acrescentar método ou regra a entidade que já existe, remover, renomear: o texto não tem sintaxe para isso; é a etapa 4 (#216).
- Levar operators e relações pelo `propose_change`: o Delta não os tem (ADR-0010 D1, que recusou estender o Delta). O texto que os declara é recusado (decisão F).
- Texto nas outras ferramentas (`publish_change` recebe o bundle, não um Delta) e no CLI `apply`.
- Guardar o `.agentic` dentro do bundle: a #218 não pede.
- Suporte de editor (realce, completar): R4 condiciona a uma medição; a decisão E registra qual e não a roda.
- Reescrever a DFS e o `find` do `validate` (N4b): continuam seguros porque o Delta limita as entidades a 200 e esta etapa limita as listas de relação; a Task 3 tem um teste que prova isso com a cadeia mais longa possível.
- Teto de saída separado (N3.1 diz "or the output size"): com o teto de bytes na entrada e o de profundidade, a saída fica limitada (decisão B).

## Levantamento

Lido em `cc7fecd` (`origin/main` de 2026-12-01) por dois scouts (sonnet) e conferido por mim. Caminhos relativos a `src/`.

### Ferramentas do Domain MCP

| Ferramenta | Escopo | Recebe o Delta? | Onde |
|---|---|---|---|
| `domain_source`, `domain_overview`, `domain_element`, `domain_changes`, `rules_for_path` | `domain:read` (a primeira sem escopo) | não | `mcp/index.ts:401-465` |
| `authoring_guide` | `skill:read` | não; serve `SKILL.md` e `references/*.md` da skill autoral, descobertos por `readdir` | `mcp/index.ts:514`, `mcp/skills.ts:33-38` |
| **`propose_change`** | `change:propose`, por módulo | **sim**: `z.strictObject({ delta: z.record(…), proposal: { slug, markdown } })` | `mcp/index.ts:550-570`, handler `proposeChange` em `:132-158` |
| `publish_change` | `change:publish` | não: recebe o bundle | `mcp/index.ts:572` |

Caminho do Delta: `proposeChange` confere o escopo do módulo do Delta (`index.ts:137`, `coversModule(access, args.delta.module)`), o tamanho (`:142`), recusa lock publicado (`:143`) e chama `compileBundle` dentro de `withProposeSlot` (`:150`). `compileBundle` (`compiler/bundle/index.ts:646`) carrega a base no commit `HEAD` (`loadBase`, `:275`; o módulo tem de estar no `agentic.config.ts` da base, `cli/commands/bundleBase.ts:14-18`, `bundle.module-unknown`) e chama `renderOnBase` (`:337`), que roda `validateDelta(delta, { base })` (`:338`), `renderDelta`, escreve e compila.

**Por onde o texto entra** (desenho final, depois da F2): em `proposeChange`, `parseProposal` lê o texto e dá o módulo, sem a base, para conferir o escopo; dentro de `compileBundle`, em `renderOnBase`, `checkProposal` valida o texto contra o lock do `HEAD` e devolve o Delta, que segue pelo mesmo caminho. O bundle não usa a IR do texto, só o Delta; o `file` que o `checkLang` recebe só entra na IR do texto (`build-ir.ts:259`, `:270`), que o bundle descarta.

### Limites que já valem e o que falta no caminho do texto

| Limite | Delta (JSON) hoje | Texto hoje | Falta |
|---|---|---|---|
| Bytes da entrada | `MAX_INPUT_BYTES` 256 KiB sobre `JSON.stringify(args)` (`mcp/index.ts:51-52`, `assertInputSize` `:96-102`, `mcp.input-too-large`), conferido depois do escopo (`:137-142`); corpo HTTP 1 MiB (`:53`, `:728`, `:735`) | CLI `spec` lê o arquivo inteiro, sem teto (`cli/commands/spec.ts:23`) | no MCP, o teto já cobre o texto se for conferido **antes** do parser (hoje o escopo vem antes, e com texto o módulo só se sabe depois de ler) |
| Tamanho das listas | `LIMITS` com zod (`schema.ts:20-38`): entidades, objetos de valor, casos de uso 200; eventos 400; ports, campos, regras, métodos 100 | as listas do Delta herdam; os extras não têm teto (`check.ts:23-71`) | N4a: `can`, `approval`, número de operators, `contains`, `references` |
| Qual lista estourou | a mensagem do bundle traz o caminho (`bundle/index.ts:342-345`, `` `${e.path}: ${e.message}` ``) | "too many items in this list" (`wording.ts:326-331`): o caminho vira só linha e coluna (`check.ts:117-120`) | N2 |
| Profundidade de `[]` | sem teto: `parseType` tira `[]` sem limite (`schema.ts:204-219`); o nome de 200 caracteres deixa ~97 níveis | o parser junta `[]` e `list of` sem teto (`parse.ts:368-382`) | N3.1 |
| Corte do nome na mensagem | `show()` corta em 80 caracteres (`schema.ts:279-280`) | `found "…"` inteiro (`parse.ts:83-95`); medido: token de 100.000 caracteres dá mensagem de 100.066 | N1b, N5b |
| Invisíveis na mensagem | `JSON.stringify` escapa só controle (`\u0000`-`\u001f`) | `unknown character " "` com o caractere cru (`tokens.ts:108`); medido com U+00A0 | N1c |
| Invisíveis em nomes | nomes ASCII | estados aceitam marcas (`tokens.ts:21-25`, `\p{M}`), inclusive U+FE0F (escolha 4 herdada da etapa 2) | decisão D |
| Número de erros | o bundle mostra os 10 primeiros (`bundle/index.ts:342-345`) | `checkLang` devolve todos; o `spec` imprime todos (`spec.ts:36-38`); medido: lista `can` com 100.000 nomes repetidos dá 99.999 erros | N1a |
| Chave do protótipo | — | `EXPECTED`, `FOUND`, `TWICE` lidos com colchete e `??` (`wording.ts:140`, `:146`) | N5a |
| Caminho do módulo | o módulo vem da base (`loadBase`) | `modules[0].path = posix.dirname(file)` e `source = file:linha` (`build-ir.ts:259`, `:270`); `file` vem de quem chama | N3.2 |
| Tempo e concorrência | 120 s por proposta (`bundle/candidate.ts:6`), uma por vez (`mcp/index.ts:60-79`) | — | herda |

### Medições (em memória, `cc7fecd`, sem mudar arquivo)

- Texto autossuficiente no módulo `shop` da base de teste (entidade `Refund`, evento e caso de uso, Apêndice C): `checkLang` passa, `validateDelta` contra `baseIR()` passa, `renderDelta` gera `application/complete-refund.ts`, `domain/refund.events.ts`, `domain/refund.ts`. O mesmo vale para uma entidade `Invoice` nova contra o lock real do `orders`.
- `compileBundle` de ponta a ponta não rodou aqui: a worktree temporária não achou o `zod` (a minha worktree liga `node_modules` por link relativo). Fica para o teste da Task 8, que usa o `shopRepo` do `test/mcp.test.ts`, onde o `propose_change` já roda.
- Campo de evento com 97 `[]`: `checkLang` passa; `--ir` desse módulo de uma linha tem 35.299 bytes.
- 500 operators válidos: passa em 9 ms. Lista `can` de 100.000 nomes (1,2 MB): 99.999 erros em 371 ms.
- 2.000 entidades (75 KB): 1 erro (teto de 200), 17 ms. 200 entidades mínimas: 7.289 bytes.
- Pior caso de erros em 256 KiB (achado da revisão de design): 3.340 entidades, cada uma com `contains Q, Q, …` (10 nomes) dão **63.461 erros em 150 ms**, porque `checkExtras` roda mesmo quando o Delta já falhou (`check.ts:122-123`) e cada nome repetido ou desconhecido vira um erro. Com nomes distintos (200 entidades, cada uma com `contains` de 200 nomes desconhecidos, 227 KB) são 40.000 erros em 136 ms; esse caso sobra mesmo com os tetos de lista. A Task 3 corta o primeiro; o segundo fica limitado pelo tempo medido e pela vaga, que faz o MCP ler um texto por vez (Task 7).

## Decisões abertas (o Fable fecha antes da execução)

**Fechadas pelo Fable em 2026-12-01: F2 A1 B1 C1 Da1 Db1 Dc1 Dd1 De1 E1 G1 H1**, e as escolhas de "Decisões que tomei sem pedido por trás". A F2 foi contra a recomendação inicial (F1), pelo motivo dado na decisão F. As tarefas seguem essas escolhas.

Resposta que era esperada (o Fable só escolhe a opção; o resto é para decidir): uma opção por decisão, nesta ordem: "F1 A1 B1 C1 Da1 Db1 Dc1 Dd1 De1 E1 G1 H1" (as recomendações), ou "aceito as recomendações". Para cada uma: o que muda para (a) quem escreve o domínio em texto e (b) um agente ou modelo menor que manda o texto pelo MCP, o custo de desfazer e a recomendação. As tarefas seguem as recomendações. O texto do ADR está no Apêndice A.

O que muda nas tarefas se a escolha for outra:

| Decisão | Tarefas afetadas | Outra escolha |
|---|---|---|
| F | 6, 7, 8, 9, 10, Apêndices A e B | F2 ou F3: o plano volta ao gestor antes do despacho da fatia C (F2 muda `check.ts` e colide com a etapa 4; F3 é a etapa 5). F4: a Task 7 troca a recusa por um aviso na resposta. |
| A | 7, 8, 9, Apêndice B | A2: a Task 7 registra uma ferramenta `propose_text` com o mesmo handler; A3/A4: o plano volta ao gestor. |
| B | 2, 3 | Só as constantes e os casos de teste mudam. |
| C | 3, 10 | C2: a Task 3 ganha o teto de 256 KiB e de 10 erros no `spec` (`cli/commands/spec.ts`); C3: os tetos da linguagem passam a ser uma opção do `checkLang` que só o MCP liga. |
| D | 3, 4, 5, 6, 7 | Cada item diz o que deixa de ser feito. |
| E | 1, 10 | E2: tarefa nova de medição, com pré-registro; E3: o plano volta ao gestor. |
| G | 6 | G2: `checkProposal` não traduz. |
| H | 9, 10, Apêndices A e B | H2: a Task 9 só escreve o exemplo na descrição da ferramenta; H3: a Task 9 sai, e as menções a `references/business-language.md` saem do ADR, do `README.md` e do `CHANGELOG.md`. |

### F (a primeira a fechar). O que o texto pode propor pelo MCP

| Opção | (a) Quem escreve | (b) Agente pelo MCP | Custo de desfazer |
|---|---|---|---|
| F1. Só itens novos e autossuficientes; texto com `operator`, `contains` ou `references` é recusado (`lang.not-proposable`), antes de qualquer outro erro de validação | escreve um trecho só com o que é novo; para mexer no que existe, continua o JSON | manda o trecho; colisão com a base volta como hoje (`delta.name-collision … already exists in the base`); nada some em silêncio | baixo, **com uma condição registrada no ADR**: `text` fica para sempre como "trecho que só acrescenta". Um trecho e um módulo inteiro começam igual (`module shop`); se a etapa 5 recebesse o módulo inteiro pelo mesmo `text`, um trecho antigo passaria a significar "remova tudo o que não escrevi". O módulo inteiro da etapa 5 entra por outro parâmetro ou outro modo. |
| **F2 (escolhida). F1 mais referência à base**: a leitura do texto para proposta recebe a IR da base (a do `HEAD`, dentro do bundle) e aceita citar `Order.cancel`; continua sem alterar item existente, e operator e relação continuam recusados | escreve um caso de uso novo que usa um método existente | mais casos passam | médio: muda `check.ts` (colide com a etapa 4) e cria um terceiro modelo de texto (trecho que cita a base) que a etapa 5 substitui pelo módulo inteiro |
| F3. O servidor recebe o módulo inteiro e calcula a diferença | escreve o módulo inteiro | manda o arquivo todo | alto: é a etapa 5 (#217) |
| F4. Como F1, mas operators e relações são descartados com aviso na resposta | — | o aviso pode ser ignorado e a intenção se perde | baixo |

**Recomendação inicial: F1**, por ser o que funciona hoje sem mudar o validador. **Fechada: F2**, pelo Fable: um caso de uso novo quase sempre usa uma entidade que já existe, e sem citar a base o texto faz bem menos que o JSON; o Fable pesa mais o valor para quem escreve o texto que o tamanho da etapa. Com `text` fixado como trecho que só acrescenta (ADR D1), a F2 não cria uma terceira forma de texto. Custo a mais: uma tarefa (Task 6) e casos na Task 8. A igualdade de hash com o JSON não muda: `uses Order.cancel` vira o mesmo `method:Order.cancel` do JSON. Conferido em `cc7fecd`: o texto "settle" do Apêndice C passa em `validateDelta` contra `baseIR()` e o `renderDelta` gera `application/settle-order.ts`; sem a base, falha com `delta.reference-unknown`.

### A. Superfície

| Opção | (a) | (b) | Custo de desfazer |
|---|---|---|---|
| **A1. Parâmetro `text` novo em `propose_change`**, exatamente um de `delta` ou `text`; o JSON continua aceito | — | uma ferramenta; a descrição mostra as duas formas; mandar os dois ou nenhum dá `mcp.propose-input-invalid` | médio depois de publicado (superfície do MCP); antes, renomear |
| A2. Ferramenta nova `propose_text` | — | esquema de entrada mais simples, mas duas ferramentas que fazem o mesmo; escopo, tamanho e vaga repetidos | médio |
| A3. Detectar pelo conteúdo (`delta` aceita string) | — | o tipo de `delta` fica ambíguo para o modelo | médio |
| A4. Só texto, JSON sai | — | quebra todo cliente atual | alto |

**Recomendo A1.** O JSON fica porque a #218 diz "in place of" (no lugar de, como alternativa) e o JSON ainda faz o que o texto não faz (F).

### B. Limites (números e origem)

| Limite | Valor proposto | Origem |
|---|---|---|
| Bytes da entrada no MCP | 256 KiB, o `MAX_INPUT_BYTES` atual, conferido sobre `JSON.stringify(args)` antes de ler o texto | `mcp/index.ts:51-52` (já existe) |
| Profundidade de `[]` e `list of` | 5 níveis, no Delta (vale para JSON e texto) | N3.1 "(5 to 10)"; 5 é escolha minha (o menor da faixa; o `orders` usa 1) |
| Listas `can`, `approval`, `contains`, `references` e número de operators | 200 cada | N4a: "The Delta caps its arrays at 200" |
| Erros devolvidos pelo MCP | os 10 primeiros, sem sufixo | `bundle/index.ts:342-345` (o mesmo corte, no mesmo formato, que o Delta já tem na mesma ferramenta) |
| Erros produzidos pelos extras | nenhum quando o Delta já falhou; um por nome distinto em cada lista | escolha minha, pelo pior caso medido (63.461 erros em 256 KiB, "Medições") |
| Corte de nome nas mensagens | 80 caracteres, pela mesma `show()` | N1b e N5b; `schema.ts:279-280` |
| Tamanho da saída | sem teto próprio | escolha minha: a entrada (256 KiB) e a profundidade (5) já a limitam; N3.1 aceita "or" |

| Opção | O que muda |
|---|---|
| **B1. Os valores da tabela** | — |
| B2. Profundidade 10 (o maior da faixa) | a saída de `--ir` cresce, mas segue limitada |
| B3. Profundidade só no parser do texto | o JSON continua sem teto |

Para (a) e (b), B só muda o que é recusado: um tipo com 6 níveis de lista, uma lista de 201 nomes, a 11ª mensagem de erro; nenhum texto válido do repositório chega perto. **Recomendo B1.** Custo de desfazer: baixo (constantes).

### C. Onde os limites valem

| Opção | (a) | (b) |
|---|---|---|
| **C1. Os da linguagem (profundidade, listas, qual lista, corte, invisíveis) valem no CLI e no MCP; os de entrada (bytes, 10 erros) só no MCP** | o `spec` dá o mesmo veredito que o MCP; continua lendo arquivo grande e mostrando todos os erros do próprio arquivo | recebe resposta limitada |
| C2. Tudo também no CLI (256 KiB e 10 erros no `spec`) | um módulo real com descrições longas pode passar de 256 KiB (200 entidades com descrição de 10.000 caracteres cabem no Delta) | igual |
| C3. Tudo só no MCP | o `spec` e o MCP podem divergir sobre o mesmo texto | igual |

**Recomendo C1.** O arquivo local é do próprio usuário (N1 a N5 dizem "once the text comes from outside"); o veredito igual nos dois lados evita "passa no `spec`, falha no MCP". Custo de desfazer: baixo.

### D. Mensagens e nomes

| Item | Opções | Recomendação |
|---|---|---|
| D-a. Qual lista estourou (N2) | **Da1**: a mensagem diz a palavra do texto, `too many items in the "field" list: the limit is 100` / `há itens demais na lista "campo": o limite é 100`, pela tabela do Apêndice D (as palavras fixas vêm de `KEYWORDS`); Da2: diz a chave do Delta (`fields`), que quem escreve o texto não vê | Da1 |
| D-b. `Object.hasOwn` (N3.3, N5a) | **Db1**: nos três dicionários de `wording.ts`, em linha, como `mcp/tools.ts:128` faz; nenhum código desta etapa procura campo por nome, então N3.3 fica registrada sem código; Db2: também procurar e trocar todo acesso por nome em `src/compiler` | Db1 (mínimo; Db2 sai do escopo da linguagem) |
| D-c. Invisíveis e nomes longos nas mensagens (N1b, N1c, N5b) | **Dc1**: em toda mensagem do texto que cita um nome (`found "…"`, `unknown character`, e as três de `checkExtras`, `check.ts:49`, `:56`, `:66`), o nome passa pela `show()` (80 caracteres) e cada caractere de controle, de formatação, separador (fora o espaço comum) ou ignorável aparece como `U+XXXX` (`unknown character "U+00A0"`); Dc2: escapar também dentro de `show()` do Delta (muda mensagens do JSON e pode mexer em testes de render) | Dc1 |
| D-d. Invisíveis em nomes (endurecimento a mais: não está na #218; é a escolha 4 herdada da etapa 2, que o contexto do goal pede para fechar) | **Dd1**: recusar caractere ignorável (`\p{Default_Ignorable_Code_Point}`, como U+FE0F e U+200B) dentro de nome; acentos e marcas visíveis continuam; Dd2: manter aceito (só as mensagens escapam, por Dc1) | Dd1: num texto de fora, `pending` e `pending` + U+FE0F parecem iguais e são estados diferentes. Não cobre letras parecidas de outro alfabeto (ver "Riscos"). |
| D-e. Caminho do módulo preso à raiz (N3.2) | **De1**: o MCP não recebe caminho nenhum; o servidor chama `checkLang` sem `file` (usa o padrão `module.agentic`), e o esquema estrito recusa uma chave `file`; o caminho do módulo do bundle vem da base (`loadBase`); o CLI já recusa fora da raiz onde entrega caminhos (etapa 3, decisão C1); De2: aceitar `file` e confinar | De1: fecha por construção, sem código de caminho |

Custo de desfazer de todas: baixo. Para (a), as mensagens ficam mais claras; para (b), a resposta fica curta e sem caracteres que enganam.

### E. Suporte de editor (R4)

| Opção | O que é |
|---|---|
| **E1. Não fazer nesta etapa; registrar no ADR-0013 e no `docs/ROADMAP.md` qual medição pediria** | Medição proposta: com pessoas escrevendo `.agentic` à mão num editor, contar, por arquivo, quantos erros `lang.syntax` cada um precisou corrigir até o `spec` passar, e quantos deles um realce ou um completar evitaria (palavra fixa errada, chave faltando). Os limiares ficam para o pré-registro, como no ADR-0007 D14. Hoje não há quem escreva o texto à mão fora deste repositório, então a medição não tem a quem medir. |
| E2. Medir agora com um modelo escrevendo texto pelo MCP | Mede o modelo, não o editor: realce e completar servem a quem digita num editor. |
| E3. Fazer uma gramática TextMate já | Contraria "only if a measurement asks for it". |

Para (a): nada muda (sem realce, como hoje). Para (b): nada muda (o agente não usa editor). **Recomendo E1.** Custo de desfazer: nenhum.

### G. Língua dos erros do texto pelo MCP

| Opção | (a) | (b) |
|---|---|---|
| **G1. A mesma do `spec`**: português quando a primeira palavra do texto é portuguesa, inglês nos outros casos, sempre com o código entre colchetes | lê na língua em que escreveu | o código é estável; a descrição da ferramenta já manda responder na língua do usuário (`LANGUAGE_RULE`, `mcp/skills.ts:29`) |
| G2. Sempre inglês pelo MCP (ADR-0007 D13) | lê em inglês o erro de um texto em português | igual |

**Recomendo G1.** ADR-0010 D4 já estreitou D13 para as mensagens do texto; G2 exigiria exportar a mensagem canônica e duas saídas para o mesmo erro. Custo de desfazer: baixo.

### H. Como o agente de fora aprende a escrever o texto

Hoje nada que o MCP serve ensina a sintaxe do `.agentic` (a skill autoral fala do Delta e dos decorators; a seção do `README.md` não é servida).

| Opção | (b) Agente pelo MCP | Custo |
|---|---|---|
| **H1. Uma referência curta `skills/agentic-ddd/references/business-language.md`**, servida pelo `authoring_guide` (que já descobre `references/*.md`, `mcp/skills.ts:33-38`), com as construções, o exemplo do Apêndice C, o que F1 aceita e os limites | lê antes de propor, como já faz com `references/authoring.md` | baixo; uma linha no índice do `SKILL.md` |
| H2. Só a descrição da ferramenta, com um exemplo curto | aprende pelo exemplo e pelos erros | nenhum arquivo novo; descrição longa |
| H3. Nada | aprende só pelos erros | nenhum |

**Recomendo H1.** Sem ela, R1 vale no papel, mas um modelo menor não acerta a sintaxe. Não há pedido literal na #218: está aqui para o Fable vetar. Risco: a referência envelhece quando as etapas 4 e 5 mudarem a sintaxe; quem mudar `keywords.ts` atualiza a referência (fica nas Consequences do ADR).

## Decisões que tomei sem pedido por trás (para vetar)

1. Ordem das conferências em `proposeChange` (diagrama em "Desenho"): tamanho; exatamente um de `delta` ou `text`; escopo (com JSON, o do módulo do Delta, como hoje; com texto, algum `change:propose`); recusa de lock publicado (não depende do módulo); e, já dentro da vaga, com texto: `parseProposal` (sintaxe e recusa de operator e relação, sem a base), escopo do módulo que o texto declarou, `compileBundle` com o texto, que o valida contra a base do `HEAD` (`checkProposal` em `renderOnBase`). Com JSON, o tamanho passa a vir antes do escopo (hoje vem depois); nada mais muda no caminho do JSON. Ler o texto dentro da vaga faz o pior caso (150 ms medidos) rodar um por vez por servidor.
1a. Revisão de design da F2 (2026-12-01): a primeira versão da F2 validava o texto contra o snapshot da cópia servida antes do escopo do módulo; isso deixava um cliente sem escopo descobrir o que existe num módulo e criava uma segunda base. Trocado por `parseProposal` antes do escopo e validação no `HEAD`, dentro do bundle.
2. Códigos novos: `lang.not-proposable` (F1) e `mcp.propose-input-invalid` (A1). Profundidade usa o código que já existe, `delta.type-invalid`; listas dos extras usam `delta.schema-invalid`, o mesmo do estouro das listas do Delta, para um só código dizer "lista grande demais".
3. Formato do erro do texto pelo MCP: `` `${line}:${column}: ${formatCoded(e)}` `` por erro (o formato do `spec`, `cli/commands/spec.ts:37`, sem o nome do arquivo), separados por `; `, os 10 primeiros; o código do `AgenticError` é o do primeiro erro, como `renderOnBase` faz (`bundle/index.ts:342-345`).
3a. Duas funções novas em `check.ts` (só o MCP e o bundle chamam; `checkLang` e o `spec` não mudam). `parseProposal(text)` lê o texto, recusa operator ou relação logo depois do parser (`lang.not-proposable` na linha do primeiro) e devolve o módulo, sem olhar a base: o MCP confere o escopo desse módulo antes de qualquer validação contra a base, para um cliente sem escopo num módulo não descobrir o que existe nele pelas mensagens. `checkProposal(text, base)` faz o mesmo e valida o Delta **contra a base**, sem montar a IR do texto (ela não tem os itens da base e reprovaria a referência). A base é uma só, a do `HEAD`: `compileBundle` recebe o `text` e chama `checkProposal` dentro de `renderOnBase`, com o lock que ele já carrega (`bundle/index.ts:337-338`); assim o texto não depende do snapshot da cópia servida e os erros contra a base saem com linha. As mensagens saem traduzidas pelo mesmo caminho de `checkLang` (`check.ts:91-106`). A recusa vem antes dos outros erros (o agente não corrige 15 erros para depois ser recusado). Custo: um texto que cita algo que não existe só é recusado depois de a base ser carregada (alguns segundos), como já acontece com o JSON; a vaga faz isso um por vez.
3b. `checkExtras` não roda quando `validateDelta` já falhou, e cada nome repetido ou desconhecido dá um erro por nome distinto em cada lista (pior caso medido: 63.461 erros).
4. Formato `U+XXXX` (hexadecimal maiúsculo, quatro dígitos ou mais) para invisíveis.
5. Os testes novos ficam ao lado da fonte (`src/**`) ou nos arquivos de `test/` que já existem (`test/mcp.test.ts`, `test/mcp-http.test.ts`); nenhum arquivo novo em `test/`, então `agentic.config.ts` não muda.
6. Mensagens novas do MCP (`mcp.propose-input-invalid`, `lang.not-proposable`) em inglês; `lang.not-proposable` também em português pela tabela de mensagens, porque fala do texto.
7. `docs/agents/domain.md` não muda (como na etapa 3): o Fable atualiza o ponteiro "próximo ADR" quando a última etapa criar o seu.

## Fatias (uma PR e uma sub-issue cada)

| Fatia | Entrega | Requisitos | Tarefas | Depende de | Sub-issue |
|---|---|---|---|---|---|
| A | Limites da linguagem: profundidade de `[]`, teto dos extras, qual lista estourou; ADR-0013 | N1a (texto), N2, N3.1, N4a, N4b | 1, 2, 3 | etapa 3, fatia C | #245 |
| B | Mensagens e nomes: corte em 80, invisíveis como `U+XXXX`, `Object.hasOwn`, nome sem ignorável | N1b, N1c, N3.3, N5a, N5b; D-d | 4, 5 | A | #246 |
| C | O MCP aceita o texto; referência da sintaxe; documentos da etapa | R1, R2, R3, R4, N1a, N3.2 | 6, 7, 8, 9, 10 | B | #247 |

(Sub-issues criadas e ligadas à #218 em 2026-12-01.)

Motivo dos cortes: regra de PR pequena com um assunto e uma sub-issue (CLAUDE.md global, "Trabalho em stack"). A e B endurecem a linguagem; C abre a porta, e só depois de A e B, para que o texto de fora nunca chegue a um parser sem teto. A e B ficam separadas porque uma trata de limites e a outra de mensagens; vão empilhadas porque mexem em `wording.ts` e `tokens.ts`. `docs/ROADMAP.md`, `README.md` e `CHANGELOG.md` só mudam na fatia C (regra do gestor).

### Base da pilha

A pilha nasce da **última branch da etapa 3 (fatia C, sub-issue #234)**. Em 2026-12-01 ela já existe como `feat/lang-value-shape-234` (worktree `lang-215-c` de outro gestor); confirmar pela PR aberta da #234 quando a execução começar.

Por quê, já que o caminho do MCP não chama grafo, ondas, pacote nem brief da etapa 3:

1. O texto que vem de fora passa pelo `checkLang`, que monta a IR do texto; na fatia C da etapa 3, essa montagem passa a expandir objetos de valor com tetos próprios (`build-ir.ts`, `zodOf`, `fieldsSchema`). Os testes de ataque desta etapa precisam rodar sobre essa versão.
2. A fatia B da etapa 3 acrescenta códigos `lang.*` em `contracts/codes.ts` e testes em `compiler/lang/tokens.test.ts`, que esta etapa também muda (mesmo bloco, em ordem alfabética), e muda `cli/commands/spec.ts`.
3. A #218 e o `docs/ROADMAP.md` dizem "Depends on: Phase 3".

Se a etapa 3 travar, a fatia A pode sair de `origin/main` com conflito só em `codes.ts` e `tokens.test.ts`; o gestor decide e registra.

## Colisões com a etapa 4 (#216), que roda em paralelo

A etapa 4 ainda não tem plano. Pela issue dela (remover e renomear, restrições de campo, ordem dos campos), estes arquivos devem ser tocados pelas duas:

| Arquivo | Esta etapa | A etapa 4 (provável, pela #216) |
|---|---|---|
| `src/compiler/delta/schema.ts` | teto de profundidade em `type()`, `export` de `show` | remover e renomear no Delta |
| `src/compiler/lang/parse.ts` | `found()` usa `shown()` | sintaxe de restrição de campo e de remover/renomear |
| `src/compiler/lang/tokens.ts` | `shown()`, nome sem ignorável | palavras novas |
| `src/compiler/lang/check.ts` | teto dos extras, palavra da lista | validação das construções novas |
| `src/compiler/lang/wording.ts` | linhas novas, `Object.hasOwn` | mensagens das construções novas |
| `src/compiler/lang/keywords.ts` | nada (só leitura) | palavras novas |
| `src/compiler/lang/build-ir.ts` | nada | ordenar campos (nota da #216) |
| `src/compiler/delta/render-valid.test.ts` | uma linha na tabela de casos hostis (Task 6) | casos do render |
| `src/contracts/codes.ts` | dois códigos | códigos novos |
| `CHANGELOG.md`, `README.md`, `docs/ROADMAP.md` | só na fatia C | na última fatia dela |

Para encolher a colisão, as mudanças nesses arquivos são pontuais (uma função ou uma linha de tabela), e nada é reorganizado. Quem chegar depois faz `rebase` e resolve; conflito em `CHANGELOG.md` é tarefa mecânica (haiku).

## Plano técnico

### O que já existe e é reaproveitado

`checkLang`; `validateDelta`, `parseType` (devolve `TypeExpr`: `{ kind: 'primitive' | 'ref', … }` ou `{ kind: 'array', of: TypeExpr }`, `schema.ts:198-219`), `show`, `LIMITS` (`compiler/delta/schema.ts`); `localize` e as linhas de `wording.ts`; `KEYWORDS` (`compiler/lang/keywords.ts:33-62`); `assertInputSize`, `requireGrant`, `coversModule`, `withProposeSlot`, `respond` (`mcp/index.ts`); `compileBundle`; `AgenticError`, `ERROR_CODES` e `formatCoded` (`contracts/codes.ts`); os ajudantes de teste `shopRepo`, `shopProposal` e `leftovers` (`test/helpers/shop-repo.ts`, `shopRepo` é `async`), `startStdioMcp` (`test/helpers/stdio-mcp.ts`), `baseIR`, `additionDelta` e `HOSTILE` (`compiler/delta/additions-fixture.ts`); o padrão de teste em processo de `src/mcp/skills-wiring.test.ts:36-60` (`createMcpHandler(() => createDomainServer(…))` e um `rpc` local que faz `h.fetch(new Request('http://127.0.0.1/mcp', …))`).

### Desenho do `propose_change` com texto

```
args { text, proposal }                         args { delta, proposal }
  │ 1  assertInputSize(args)  (256 KiB)           │ 1  assertInputSize(args)   (antes vinha depois do escopo)
  │ 1b exatamente um de delta/text → mcp.propose-input-invalid (as duas colunas)
  │ 2  requireGrant(access, PROPOSE_CAPABILITY, 'propose a change')
  │    (só recusa quem não tem nenhum change:propose; change:propose:<módulo> passa, index.ts:84-93)
  │                                               │ 2  coversModule(access, args.delta.module)
  │ 3  'published' in source → mcp.propose-unavailable (global, não usa o módulo)
  │ withProposeSlot(async () => {                 │ withProposeSlot(() =>
  │ 4  parseProposal(text)                        │
  │      erro → AgenticError(1º código, proposalMessage: 10 primeiros)
  │      (operator/relação → lang.not-proposable, sem olhar a base)
  │ 5  coversModule(access, parsed.module)       │
  │ 6  compileBundle({ text, … })                 │ 6  compileBundle({ delta: args.delta, … })
  │      renderOnBase: checkProposal(text, HEAD.lock.ir) no lugar de validateDelta
  │ })                                            │ )
```

`ProposeArgs` vira `{ delta?: Record<string, unknown>; text?: string; proposal: … }`; depois do passo 1b, o código só lê `args.delta` no ramo JSON e `args.text` no ramo texto. O transporte HTTP (`index.ts:648`, `:720`) não muda. `checkProposal` não recebe caminho de arquivo (De1). O texto nunca é importado nem executado: vira strings e nomes de um Delta, e o servidor só compila o código que ele mesmo gera (ADR-0007 D9); R2 é provado pela Task 6 com as strings hostis que o render já testa.

## Implementação

Caminhos relativos à raiz do repositório. Código, testes, mensagens e o ADR em inglês; `README.md`, `docs/ROADMAP.md` e a coluna portuguesa das mensagens em português. `CHANGELOG.md`: seção `## [Não lançado]`, itens em inglês.

Todo despacho leva: a tarefa; as seções citadas nela; "Termos usados neste plano"; "Regras que valem em toda tarefa de código"; as decisões como o Fable as fechou; o número da sub-issue. Toda tarefa segue a ub-mode e o Ponytail (solução mínima, sem ampliar escopo) e responde em até 15 linhas, sem conteúdo bruto de arquivo.

### Regras que valem em toda tarefa de código

- Testes primeiro. Solução mínima; não redesenhar; divergência do plano vai para a resposta do operário e para a descrição da PR.
- Import de arquivo, nunca de pasta (import de pasta quebra o `test:package`).
- Nada de `ts-pattern` em `src/`; ramificação com `switch` e `default` que lança.
- Chave literal `then` num objeto leva, na linha de cima, `// eslint-disable-next-line unicorn/no-thenable`.
- Nenhum arquivo novo em `test/`.
- Antes de começar, conferir as linhas citadas na base real (as citações são de `cc7fecd`; a base da pilha é mais nova).
- Tarefa de lote paralelo roda só os testes dos próprios arquivos; `typecheck`, `lint` e a suíte ficam com o gestor, depois do lote.

### Fatia A: limites da linguagem

### Task 1: ADR-0013

- Modelo: sonnet. Depende de: o Fable fechar as decisões.
- Origem: regra do gestor ("Decisão de desenho vira ADR com o número que o goal reservou"); todas as decisões.
- Seções: "Contexto", "Decisões abertas", "Apêndice A".
- Arquivos: `docs/adr/ADR-0013.md` (criar).
- Em inglês, no formato do `docs/adr/ADR-0010.md`: título `# ADR-0013 — The Domain MCP accepts the business language`; Status `Accepted (decided on <data em que o Fable fechou, passada no despacho>)`; Date (o mesmo dia do Status); Related: ADR-0007, ADR-0009, ADR-0010, issue #218; Context; a tabela `| ID | Decision | Rejected alternatives |` com as linhas do Apêndice A; Consequences do Apêndice A. Decisão fechada diferente da recomendação: a linha troca a opção escolhida com a recomendada (as duas estão na tabela da decisão).
- Critério: `test -f docs/adr/ADR-0013.md && grep -c '^| D' docs/adr/ADR-0013.md` dá 8.

### Task 2: profundidade de listas no tipo

- Modelo: sonnet. Depende de: nada.
- Origem: N3.1; decisão B.
- Seções: "Levantamento" (linha "Profundidade"), "Decisões abertas" B, Apêndice D (mensagens).
- Arquivos: `src/compiler/delta/schema.ts`, `src/compiler/delta/schema.test.ts`, `src/compiler/lang/check.test.ts`, `src/compiler/lang/wording.ts`, `src/compiler/lang/wording.test.ts` (alterar).
- Antes: `grep -rn "LIMITS" src --include='*.ts'` para ver quem lê `LIMITS` (nada deve iterar as chaves; se algo iterar, reportar).
- Em `schema.ts`: `LIMITS` ganha `listDepth: 5` com o comentário `// #218 note 3: "the array depth (5 to 10)"`. Em `SemanticChecks.type()` (hoje `schema.ts:519`), depois de `parseType` dar não nulo, contar os níveis `kind === 'array'` (o laço `while (leaf.kind === 'array')` que já existe ali); acima de `LIMITS.listDepth`, `this.add('delta.type-invalid', path, \`${show(source)} nests lists more than ${LIMITS.listDepth} levels deep\`)` e `return`. `parseType` não muda.
- Em `wording.ts`: linha nova para `delta.type-invalid`, `(".*") nests lists more than (\d+) levels deep` → PT `$1 tem listas dentro de listas em mais de $2 níveis` (EN fica a canônica; é a mesma mensagem da linha `delta.type-invalid` do Apêndice D).
- Casos: `string[][][][][]` passa em `validateDelta`; `string[][][][][][]` falha com `delta.type-invalid` e a mensagem acima; no `checkLang`, o texto "profundidade" do Apêndice C falha com `delta.type-invalid` na linha 8 (a do campo); o mesmo texto com `módulo m` na primeira linha dá a mensagem em português; o texto "profundidade" com `b: list of list of list of list of list of list of text` dá o mesmo erro; com 97 `[]` (N3.1), o mesmo código.
- Critério: `bun test src/compiler/delta/schema.test.ts src/compiler/lang` passa.

### Task 3: teto dos extras, qual lista estourou e enxurrada de erros

- Modelo: sonnet. Depende de: nada (lote com a Task 2; as duas tocam `wording.ts` em linhas diferentes: o gestor junta).
- Origem: N1a, N2, N4a, N4b; decisões B e Da1; "Decisões que tomei", item 3b.
- Seções: "Levantamento" (linhas "Tamanho das listas", "Qual lista estourou", "Número de erros" e "Medições"), Apêndice D.
- Arquivos: `src/compiler/lang/check.ts`, `src/compiler/lang/check.test.ts`, `src/compiler/lang/wording.ts`, `src/compiler/lang/wording.test.ts` (alterar).
- Em `check.ts`:
  - `const MAX_EXTRAS = 200; // #218 note 4: "The Delta caps its arrays at 200"`;
  - em `checkCanonical` (hoje `check.ts:115-123`): `checkExtras` só roda quando `validateDelta` passou;
  - em `checkExtras`: `extras.operators.length > MAX_EXTRAS` dá um só erro, e o laço dos operators não roda; o erro é `delta.schema-invalid` na posição de `operators[200]` (o `add` de `checkExtras` já tira linha e coluna de `positionOf(positions, path)`) com `too many items in the "operator" list: the limit is 200`; dentro de `list()`, `names.length > MAX_EXTRAS` dá um só erro na posição de `${path}[200]` com a palavra da lista (`contains`, `references`, `can` para `useCases`, `approval` para `requiresApproval`) e aquela lista não é iterada; ao iterar, cada nome desconhecido e cada nome repetido dá erro uma vez só por lista (um `Set` dos já relatados);
  - nos erros de `validateDelta` (o `.map` de `checkCanonical`, hoje `check.ts:116-121`): quando a mensagem casa `/^Too big: expected array to have <=(\d+) items$/` (conferir contra a mensagem que a linha C28 de `check.test.ts` recebe hoje; diferença vai para o gestor), trocar por `too many items in the "${word}" list: the limit is ${n}`, com `word` pela tabela do Apêndice D a partir do último segmento do caminho que não é índice (`ports` dentro de `useCases[i]` vira `needs`).
- Em `wording.ts`: linha nova para `delta.schema-invalid`, `too many items in the "(.+)" list: the limit is (\d+)` → PT `há itens demais na lista "<palavra PT>": o limite é $2`, com a palavra portuguesa pela tabela do Apêndice D (segunda grafia de `KEYWORDS[id]`, lida com `Object.hasOwn` em linha). A linha nova fica **antes** da linha genérica `Too big: expected array…` (hoje `:326-331`), porque `localize` usa a primeira que casa.
- Testes que já existem e mudam: a linha C28 de `check.test.ts` (hoje `:645-652`) e a de `wording.test.ts` (hoje `:278-279`) esperam `too many items in this list: the limit is 20` / `há itens demais nesta lista: o limite é 20`; passam a esperar `too many items in the "parameter" list: the limit is 20` / `há itens demais na lista "parâmetro": o limite é 20` (se a linha de `wording.test.ts` testa `localize` direto com a mensagem antiga do zod, ela continua valendo para a linha genérica e não muda). Qualquer outro teste de `bun test src/compiler/lang` que quebrar porque `checkExtras` não roda mais com o Delta inválido é reportado ao gestor, não reescrito por conta própria.
- Casos (geram as listas no teste com `Array.from`, sobre o "shop" do Apêndice C; nos casos de lista longa, todos os nomes existem: `can close_cart` repetido, `contains`/`references` com nomes de entidades declaradas, `approval` com `close_cart`): 201 operators; um operator com `can` de 201 nomes; um com `approval` de 201; uma entidade com `contains` de 201; uma com `references` de 201: cada um dá exatamente 1 erro com a palavra certa; `can` com 100.000 nomes repetidos dá 1 erro; um `value` com 101 campos dá `too many items in the "field" list: the limit is 100` (EN) e, com `módulo`, `há itens demais na lista "campo": o limite é 100`; 201 entidades dá a palavra `entity`; o texto "enxurrada" do Apêndice C (256 KiB) dá no máximo 2 erros; o texto "enxurrada distinta" do Apêndice C (o pior caso que sobra com os tetos: medido em `cc7fecd`, 227 KB, 40.000 erros em 136 ms) é medido de novo no teste e o tempo vai para a descrição da PR; acima de 1 s (escolha minha), o operário para e reporta; **N4b**: uma cadeia de 200 entidades em que cada uma `contains` a seguinte termina e o `checkLang` responde.
- Critério: `bun test src/compiler/lang` passa.

Lote: Tasks 1, 2 e 3 em paralelo; o gestor junta `wording.ts`.

### Fatia B: mensagens e nomes

### Task 4: nome cortado e invisíveis como `U+XXXX` nas mensagens do texto

- Modelo: sonnet. Depende de: fatia A.
- Origem: N1b, N1c, N5b; decisão Dc1.
- Seções: "Levantamento" (linhas "Corte do nome" e "Invisíveis na mensagem"), "Decisões que tomei", item 4.
- Arquivos: `src/compiler/delta/schema.ts` (`const show` vira `export const show`, sem outra mudança), `src/compiler/lang/tokens.ts`, `src/compiler/lang/tokens.test.ts`, `src/compiler/lang/parse.ts`, `src/compiler/lang/parse.test.ts`, `src/compiler/lang/check.ts`, `src/compiler/lang/check.test.ts`.
- Em `tokens.ts`: `export function shown(value: string): string` = `show(value.replace(INVISIBLE, (c) => \`U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}\`))`, com `const INVISIBLE = /(?! )[\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}]/gu`. A mensagem `unknown character` (hoje `tokens.ts:108`) passa a `` `unknown character ${shown(charAt(src, i))}` ``.
- Em `parse.ts`, `found()` (hoje `:83-95`): os ramos `name` e `sign` devolvem `shown(t.value)`.
- Em `check.ts`, as três mensagens de `checkExtras` que citam nome (hoje `:49` `"${name}" is listed twice`, `:56` `"${x}" is not an entity or value declared in this file`, `:66` `use case "${x}" is not declared in this file`) passam a usar `${shown(name)}` no lugar de `"${name}"`.
- `wording.ts` não muda: as linhas atuais casam `(".*")`, e `shown` continua devolvendo o nome entre aspas. Os testes de português abaixo provam.
- Casos: U+00A0 (texto "espaço" do Apêndice C) dá `unknown character "U+00A0"`; U+200B dá `"U+200B"`; o texto "nome longo" do Apêndice C dá mensagem `lang.syntax` com menos de 200 caracteres (em inglês e em português) que termina em `..."` (`show()` corta em 80 e põe `...` dentro das aspas: `JSON.stringify(v.slice(0, 80) + '...')`, `schema.ts:279-280`); um nome de 100.000 caracteres em `can` e em `contains` (o "shop" do Apêndice C, com o nome trocado) dá mensagem com o nome cortado; os mesmos casos com `módulo` dão mensagem em português; as mensagens atuais de `parse.test.ts`, `tokens.test.ts` e `check.test.ts` que citam nomes curtos não mudam.
- Critério: `bun test src/compiler/lang src/compiler/delta` passa.

### Task 5: `Object.hasOwn` nos dicionários e nome sem ignorável

- Modelo: sonnet. Depende de: Task 4 (mesmo `tokens.ts`).
- Origem: N3.3, N5a; decisões Db1 e Dd1.
- Seções: "Decisões abertas" D.
- Arquivos: `src/compiler/lang/wording.ts`, `src/compiler/lang/wording.test.ts`, `src/compiler/lang/tokens.ts`, `src/compiler/lang/tokens.test.ts`.
- `wording.ts`: as leituras de `EXPECTED`, `FOUND` e `TWICE` (hoje `:140` e `:146`) passam a `Object.hasOwn(X, k) ? X[k] : undefined`, em linha, como `src/mcp/tools.ts:128`.
- `tokens.ts`: `LETTER_OR_DIGIT` (hoje `:21`) passa a `` String.raw`(?!\p{Default_Ignorable_Code_Point})[\p{L}\p{M}\p{Nd}_]` `` (a `RegExp` de `NAME`, `:24`, já usa a flag `u`), e a primeira letra de `NAME` (`[\p{L}_]`) ganha a mesma guarda: `(?!\p{Default_Ignorable_Code_Point})[\p{L}_]`. Motivo: os preenchedores do hangul (U+3164, U+115F, U+1160, U+FFA0) são letras e ignoráveis; conferido em `cc7fecd`, `states \u3164x | y` passa hoje.
- Casos: `localize` em português de `expected constructor, found "x"` e de `toString is declared twice` devolve `constructor`/`toString` como texto, nunca o corpo de uma função; o texto "construtor" do Apêndice C passa no `checkLang` e `Object.hasOwn(ir.events[0].payloadSchema.properties, 'constructor')` é verdadeiro; estado `pending` + U+FE0F dá `unknown character "U+FE0F"`; estado `\u3164x` dá `unknown character "U+3164"`; estado `concluído` continua aceito; os testes atuais da etapa 2 com marcas combinantes passam sem mudança.
- Critério: `bun test src/compiler/lang` passa.

### Fatia C: o MCP aceita o texto

### Task 6: `parseProposal` e `checkProposal`, a leitura do texto para proposta

- Modelo: sonnet. Depende de: fatia B.
- Origem: R1, R2; decisões F (F2), G; "Decisões que tomei", itens 2, 3a e 6; revisão de design da F2 (escopo antes da base; mensagens portuguesas de colisão com a base).
- Seções: "Termos", "Decisões que tomei" (3a), Apêndice C ("settle", "refund", "operator", "contains", "erro em português", "hostil", "colisão em português"), Apêndice D.
- Arquivos: `src/compiler/lang/check.ts`, `src/compiler/lang/check.test.ts`, `src/compiler/lang/index.ts` (exportar), `src/compiler/lang/wording.ts`, `src/compiler/lang/wording.test.ts`, `src/compiler/lang/tokens.test.ts`, `src/contracts/codes.ts`, `src/compiler/delta/render-valid.test.ts`.
- `check.ts`, duas funções novas (`checkLang` e o `spec` não mudam):
  - `export function parseProposal(source: string): { ok: true; module: string } | { ok: false; errors: LangError[] }`: `parseLang(source)` (erro de sintaxe sai como em `checkCanonical`); se `extras.operators.length > 0` ou alguma relação de `extras.relations` tem `contains` ou `references` não vazio, um só erro `lang.not-proposable` com a mensagem inglesa do Apêndice D, na posição do primeiro operator (`operators[0]`) ou da primeira relação (`entities[i].contains[0]` ou `entities[i].references[0]`), o que vier antes no texto; senão `{ ok: true, module: parsed.delta.module }`. Não olha a base: o MCP confere o escopo do módulo antes de validar contra ela.
  - `export function checkProposal(source: string, base: IR | null): { ok: true; delta: Delta } | { ok: false; errors: LangError[] }`: os passos de `parseProposal`; depois `validateDelta(parsed.delta, { base })`, com os erros posicionados como em `checkCanonical` (`check.ts:116-121`, já com a troca de "qual lista" da Task 3); sem erro, `{ ok: true, delta: checked.delta }`. Não monta a IR do texto nem chama `checkExtras` (os extras estão vazios).
  - `export function proposalMessage(errors: readonly LangError[]): string` = `errors.slice(0, 10).map((e) => \`${e.line}:${e.column}: ${formatCoded(e)}\`).join('; ')` (o MCP e o bundle usam a mesma).
  - As mensagens das duas funções saem traduzidas como em `checkLang` (`check.ts:91-106`, `languageOf` e `localize`); tirar esse trecho para uma função interna usada pelas três, sem mudar `checkLang`. Depois de traduzir, só nas duas funções novas, trocar `in this file` por `in this text or in the project` e `neste arquivo` por `neste texto nem no projeto` (as linhas de `wording.ts:242-289` dizem "neste arquivo", o que, com a base, mandaria declarar no texto um item que já existe no projeto).
- `wording.ts`: a linha PT de `lang.not-proposable` (Apêndice D) e duas linhas para as colisões com a base, que passam a ser alcançáveis pelo texto (`schema.ts:488` e `:504`, código `delta.name-collision`): `(".*") already exists in the base; removing or redeclaring existing items is not supported` → `$1 já existe no projeto; esta proposta só acrescenta itens novos`; `class (".*") \((".*")\) already exists in the base; removing or renaming existing items is not supported` → `$1 ($2) já existe no projeto; esta proposta só acrescenta itens novos`.
- `codes.ts`: `'lang.not-proposable'` e `'mcp.propose-input-invalid'` com as descrições do Apêndice D, em ordem alfabética nos blocos `// lang` e `// mcp` (o segundo é usado na Task 7). `tokens.test.ts`: ao lado da conferência de `lang.file-unreadable` em `ERROR_CODES` (hoje `:186-187`), conferir `lang.not-proposable`.
- `render-valid.test.ts`: na tabela de casos (hoje `:346`, `['hostile client strings in spliced additions', additionDelta(HOSTILE)]`), acrescentar `['hostile client strings from the business language', <o delta de checkProposal(texto "hostil", baseIR())>]` (R2).
- `check.test.ts` (com `baseIR()` de `src/compiler/delta/additions-fixture.ts` como base):
  - `parseProposal` do "settle" dá `module: 'shop'` sem olhar a base; do "operator" e do "contains", só `lang.not-proposable` (linha do `operator` e linha do `contains`), e com `módulo` a mensagem portuguesa;
  - `checkProposal` do "settle" passa e o Delta tem `uses: ['method:Order.pay']` e `emits: ['OrderPaid']`; com `base` `null`, falha com `delta.reference-unknown`;
  - "settle" com `uses Order.refund` (método que a base não tem) falha com `delta.reference-unknown` na linha do `uses`;
  - o "refund" do Apêndice C passa;
  - "colisão em português" dá `"Order" ("entity:Order") já existe no projeto; esta proposta só acrescenta itens novos` com `[delta.name-collision]`;
  - "settle" com `uses Order.refund` dá `não é um método declarado neste texto nem no projeto` (PT, com `módulo`) e `is not a method declared in this text or in the project` (EN);
  - "erro em português" dá `a entidade "Fantasma" não está declarada neste texto nem no projeto`;
  - `proposalMessage` de 15 erros tem 10 trechos;
  - `checkLang` dos mesmos textos continua dando o que dá hoje.
- Critério: `bun test src/compiler/lang src/compiler/delta/render-valid.test.ts` passa.

### Task 7: `propose_change` com `text`

- Modelo: sonnet; revisão do gestor (opus) antes de seguir, por ser fronteira externa.
- Depende de: Task 6.
- Origem: R1, R3, N1a, N3.2; decisões A, F, De1; "Decisões que tomei", itens 1, 3 e 6; revisão de design da F2 (uma base só, a do `HEAD`).
- Seções: "Termos", "Levantamento" (MCP), "Desenho do `propose_change` com texto".
- Arquivos: `src/mcp/index.ts`, `src/compiler/bundle/index.ts`, `src/mcp/propose-text.test.ts` (criar).
- Imports: `parseProposal`, `checkProposal` e `proposalMessage` de `'../compiler/lang/index'` (em `bundle/index.ts`, `'../lang/index'`).
- `bundle/index.ts`: `BundleInput` ganha `text?: string` (exatamente um de `delta` ou `text`; quem chama garante). Com `text`: o módulo que `loadBase` pede (hoje `delta.module`, `:286`) vem de `parseProposal(text)`; em `renderOnBase` (hoje `:337-346`), no lugar de `validateDelta(delta, { base: base.lock.ir })`, `checkProposal(text, base.lock.ir)`; erro → `new AgenticError(errors[0].code, proposalMessage(errors))`; o Delta devolvido segue pelo resto de `renderOnBase` como hoje. Sem `text`, nada muda.
- `index.ts`, na ordem do "Desenho":
  - em `proposeChange`, `assertInputSize(args)` passa a ser a primeira chamada, para os dois ramos (no JSON, hoje vem depois do `coversModule`, `index.ts:137-142`);
  - `inputSchema`: `delta: z.record(z.string(), z.unknown()).optional()`, `text: z.string().optional()` (sem `.max`: o SDK valida o esquema antes do handler, e um `.max` trocaria `mcp.input-too-large` por um erro genérico; o teto é só o passo 1), `proposal` como hoje; continua `z.strictObject` (uma chave `file` é recusada);
  - passo 1b: nenhum ou os dois → `new AgenticError('mcp.propose-input-invalid', 'send exactly one of delta or text')`;
  - passos 4 e 5, dentro de `withProposeSlot`: `parseProposal(args.text)`; erro → `new AgenticError(errors[0].code, proposalMessage(errors))`; depois `coversModule(access, parsed.module)`, com a mesma mensagem do JSON;
  - passo 6: `compileBundle({ text: args.text, … })`; a validação contra a base acontece lá, no `HEAD`;
  - descrição da ferramenta: acrescentar o texto do Apêndice B ("Descrição de `propose_change`") logo depois da frase que termina em `returns the compiled bundle: manifest, hash and files (BUNDLE.md first).` (hoje `index.ts:554`).
- `src/mcp/propose-text.test.ts`: em processo, como `src/mcp/skills-wiring.test.ts:36-60` (copiar o `rpc` local; `createMcpHandler(() => createDomainServer({ root: repo.root }, false))`, com `const repo = await shopRepo()` e `rm(repo.root, …)` no fim); para o caso 7, `createDomainServer({ published }, false)` como lá. A resposta é `result.content[0].text` com `result.isError`. Nenhum caso chega a compilar. Casos:
  1. `text` de 300 KiB de ASCII puro (`'x'.repeat(300 * 1024)`) → `[mcp.input-too-large]`;
  2. `delta` e `text` juntos, e nenhum dos dois → `[mcp.propose-input-invalid]`;
  3. chave `file` junto do `text` → `isError`;
  4. texto "espaço" → `1:7:` no começo e `U+00A0` na resposta;
  5. texto "operator" → `[lang.not-proposable]`; texto "contains" → idem;
  6. texto com `módulo shop` e erro de sintaxe → mensagem em português com `[lang.syntax]`;
  7. servidor com lock publicado e texto inválido → `[mcp.propose-unavailable]` (a recusa vem antes de ler o texto).
- Critério: `bun test src/mcp src/compiler/bundle` passa; `bun test test/mcp.test.ts` (sem mudança) continua passando.

### Task 8: provas de ponta a ponta (stdio e HTTP)

- Modelo: sonnet. Depende de: Task 7.
- Origem: R1, R3; decisões A e F; "Decisões que tomei", item 1.
- Arquivos: `test/mcp.test.ts`, `test/mcp-http.test.ts` (alterar; nenhum arquivo novo em `test/`).
- `test/mcp.test.ts`, no `describe('agentic mcp (stdio) propose_change')` (hoje `:205`), com o mesmo `repo` e `mcp` do teste: `mcp.call('propose_change', { text: <"refund" do Apêndice C>, proposal: shopProposal() })` dá `isError` falso; `JSON.parse(r.content[0].text)` tem `files[].path` com `BUNDLE.md` e um caminho que termina em `domain/refund.ts` (o mesmo formato que o teste lê em `:217-224`); chamar de novo com `delta: <checkProposal("refund", lock.ir).delta>` dá o mesmo `hash`, com `const lock = parseLock(await readFile(join(repo.root, ".agentic/domain.lock.json"), "utf8"), "domain.lock.json")` (`parseLock`, `src/compiler/lock.ts:78`). O `shopRepo` monta a base a partir de `baseDelta()` (`test/helpers/shop-repo.ts`), que tem `Order.pay` e o evento `OrderPaid`, citados pelo "settle". O mesmo com o texto "settle" do Apêndice C, que cita a base: `isError` falso, um caminho que termina em `application/settle-order.ts`, e o mesmo `hash` do JSON equivalente. Se um `hash` diferir, o operário para e reporta a diferença de arquivos (não troca o critério). O texto "refund em português" do Apêndice C também dá `isError` falso. Pelo MCP, com o mesmo servidor: "settle" com `uses Order.refund` dá `[delta.reference-unknown]` e `5:` (a linha do `uses`) na resposta; "15 erros" dá exatamente 10 trechos separados por `; `; "erro em português" dá `a entidade` e `[delta.reference-unknown]`; "colisão em português" dá `já existe no projeto` e `[delta.name-collision]`. Regra que só a IR do texto checava: o operário procura em `src/compiler/validate.ts` uma regra que `validateDelta` não tem e que um texto sem operator e sem relação alcança; se achar, um texto que a fere dá `isError` pelo MCP (a compilação do bundle recusa); se não achar, diz isso na resposta.
- `test/mcp-http.test.ts`, ao lado do teste `an oversized input is refused before any work` (hoje `:414`), com o `propose` local dele: com `change:propose:other` (escopo de outro módulo), o "refund" dá `[auth.scope-missing]`, e o "settle" com `uses Order.refund` também dá `[auth.scope-missing]`, não `[delta.reference-unknown]` (o escopo vem antes da base); sem `change:propose`, um texto inválido de propósito dá `[auth.scope-missing]`, não `[lang.syntax]`; com `change:propose:other`, um Delta de 300 KiB dá `[mcp.input-too-large]` (antes dava `[auth.scope-missing]`).
- Critério: `bun test test/mcp.test.ts test/mcp-http.test.ts` passa.

### Task 9: referência da sintaxe para o agente de fora

- Modelo: sonnet. Depende de: Task 7. (Só com H1.)
- Origem: decisão H.
- Arquivos: `skills/agentic-ddd/references/business-language.md` (criar), `skills/agentic-ddd/SKILL.md` (uma linha no índice), `src/mcp/skills.test.ts` (um caso).
- Fonte da verdade da sintaxe: `src/compiler/lang/keywords.ts` (palavras em inglês e português), `examples/orders/orders.agentic` (cada construção em uso) e o Apêndice C. Nada de sintaxe de memória.
- Conteúdo, em inglês, até 120 linhas (escolha minha, para caber numa leitura do `authoring_guide`): o que é o texto; as construções (`module`, `entity` com `states`, `rule`/`example`, métodos, `static` e transições, `value`, `event … of`, `port`, `usecase` com `when`/`unless`/`input`/`output`/`uses`/`emits`/`needs`), cada uma com a palavra portuguesa ao lado; o texto "refund" do Apêndice C; o que `propose_change` aceita (F2: itens novos, que podem citar itens da base, sem alterar item existente, sem operator e sem relação; o texto "settle" do Apêndice C como exemplo; o mesmo `text` nunca vai significar módulo inteiro); os limites (256 KiB, 5 níveis de lista, 200 por lista dos extras, os do Delta). Índice do `SKILL.md`: `- [Business language](references/business-language.md): write a proposal as \`.agentic\` text for \`propose_change\`.`
- `skills:install --check` não precisa de cópia nova: `.claude/skills/agentic-ddd` e `.agents/skills/agentic-ddd` são links para `skills/agentic-ddd`.
- Critério: `bun test src/mcp/skills.test.ts src/mcp/skills-wiring.test.ts test/package-audit.test.ts` passa, com um caso novo em `skills.test.ts`, no padrão dos casos que hoje conferem `references/authoring.md` (`:90-96`), que confere `references/business-language.md` na lista de documentos; `bun run skills:install --check` passa.

### Task 10: documentos da etapa

- Modelo: haiku (textos prontos no Apêndice B). Depende de: Tasks 6 a 9.
- Origem: regra do gestor ("A última fatia atualiza `docs/ROADMAP.md`, `README.md` e `CHANGELOG.md`"); R4 (registro da decisão E).
- Arquivos: `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md`.
- Textos e âncoras: os do Apêndice B, já com os números das sub-issues.
- Critério: `grep -c "ADR-0013" docs/ROADMAP.md README.md CHANGELOG.md` dá 1 ou mais em cada um; `bun run lint` passa.

### Conferência final de cada fatia

1. `bun run typecheck` e `bun run lint`.
2. `bun test --path-ignore-patterns='test/evals-*'`.
3. `bun run agentic spec examples/orders/orders.agentic` sai 0 (os limites não quebram o exemplo).
4. `bun run agentic compile --check`, `bun run agentic verify 0001` (`done`), `bun run build`, `bun run test:package`, `bun run skills:install --check`, `bun test test/evals-verification-scope.test.ts`.
5. O job `evals` fica para o CI de cada PR.

### Revisão de segurança por fatia (alto risco: entrada de fora)

Em cada fatia, depois da conferência: `security-audit` perfil `quick`, limitada ao diff da fatia, relatório fora do repositório, feita pelo gestor (opus) ou por um opus despachado. Falha confirmada é corrigida na mesma fatia, com teste que reproduz o ataque. Cada ataque das notas tem o seu teste:

| Ataque (nota) | Teste | Fatia |
|---|---|---|
| 200.000 entidades, 200.001 linhas (N1a) | MCP: 300 KiB → `mcp.input-too-large` antes do parser (Task 7, caso 1); texto: 2.000 entidades dão 1 erro, "enxurrada" dá no máximo 2, "enxurrada distinta" medida (Task 3); 10 erros pelo MCP (Task 8) | C, A |
| nome inteiro em `found "…"` (N1b, N5b) | nome de 100.000 caracteres → mensagem cortada (Task 4) | B |
| espaço sem quebra cru na mensagem (N1c) | `U+00A0` (Tasks 4 e 7) | B, C |
| lista estourada sem nome (N2) | palavra da lista em EN e PT (Task 3) | A |
| 97 `[]`; a nota mediu 69 MB de `spec --ir` para um arquivo de 416 KB (N3.1) | 6 níveis recusados (Task 2) | A |
| caminho `../../etc` (N3.2) | chave `file` recusada pelo esquema (Task 7, caso 3) | C |
| campo `constructor` (N3.3) | vira chave própria e passa (Task 5) | B |
| nome de 100.000 caracteres em `can`/`contains` (achado da revisão de design) | nome cortado (Task 4) | B |
| texto de fora que lê a CPU em paralelo (achado da revisão de design) | a revisão do gestor confere que `checkProposal` roda dentro de `withProposeSlot`; a vaga já tem teste (`test/mcp.test.ts:245`, "propose_change concurrency") | C |
| lock publicado | `mcp.propose-unavailable` antes de ler o texto (Task 7, caso 7) | C |
| listas sem teto dos extras (N4a) | 201 em cada lista e lista de 100.000 → 1 erro (Task 3) | A |
| DFS e `find` (N4b) | cadeia de 200 `contains` termina (Task 3) | A |
| chave de protótipo nos dicionários (N5a) | `constructor`/`toString` em `localize` (Task 5) | B |
| texto que executa (R2) | strings hostis do texto no `render-valid` (Task 6) | C |
| texto que cita item que a base não tem (F2) | `delta.reference-unknown` com a linha (Task 6; Task 8 pelo MCP) | C |
| cliente sem escopo num módulo descobre o que existe nele pelas mensagens de base (achado da revisão de design da F2) | o escopo é conferido sobre o módulo do `parseProposal`, antes da base; texto de `module shop` citando `Order.refund` com `change:propose:other` dá `[auth.scope-missing]` (Task 8) | C |
| escopo de outro módulo (R1 sobre D4 do ADR-0007) | `auth.scope-missing` por HTTP (Task 8) | C |

## Riscos

| Risco | Tratamento |
|---|---|
| O texto ainda não altera item existente (método novo numa entidade que já existe) | Dito no ADR, na referência da sintaxe e no `README.md`; fica para quando houver sintaxe para isso (etapas 4 e 5). |
| Uma base só (a do `HEAD`) e não a cópia servida | O texto é validado contra o mesmo lock em que o bundle compila (`renderOnBase`), com linha nos erros; uma mudança ainda não commitada na cópia servida não conta, como já acontece com o JSON. Regras que só a IR do texto checava ficam com a compilação do bundle, sem linha (a Task 8 procura um caso). |
| O teto de profundidade recusa um Delta JSON que hoje passa | Só tipos com mais de 5 níveis de lista; nenhum exemplo do repositório chega a 2. Vai no `CHANGELOG.md` como mudança de comportamento. |
| Conferir o tamanho antes do escopo muda o erro de um Delta grande e sem escopo | Antes dava `auth.scope-missing`, agora dá `mcp.input-too-large`; nenhum dado vaza. |
| A pilha cresce sobre a etapa 3 sem merge | Merge de baixo para cima, só com pedido do usuário; cada fatia passa o gate sozinha. |
| Conflito com a etapa 4 | Tabela "Colisões"; mudanças pontuais. |
| `localize` com regex guloso sobre mensagem grande | Com o corte em 80 (inclusive nas mensagens de `checkExtras`) e o teto de bytes, a mensagem fica pequena; a auditoria da fatia C mede o pior caso pelo MCP. |
| Letras parecidas de outro alfabeto (um "а" cirílico num estado) | Aceito: nomes de entidade, método e campo são ASCII pelo Delta; só estados aceitam letras não ASCII, e um estado vira literal de string no código gerado. Fica fora desta etapa. |
| Um modelo menor não entende por que o texto foi recusado | A recusa (`lang.not-proposable`) vem antes dos outros erros e diz o que pode ser proposto; a referência da sintaxe (H1) diz o mesmo. |
| A referência da sintaxe envelhece | Consequence do ADR: quem mudar `keywords.ts` atualiza a referência. |

## Execução

1. **Decisões.** O Fable fecha F, A, B, C, D, E, G e H. Escolha diferente muda as tarefas como cada decisão diz.
2. **Sub-issues.** Já criadas e ligadas à #218 como filhas (#245, #246, #247, tabela "Fatias"). Se o Fable fechar diferente, editar a sub-issue da fatia.
3. **Base.** Achar a branch da fatia C da etapa 3 (`gh pr list` com `#234` no título ou no corpo). Worktree da fatia A em `.claude/worktrees/lang-218-a`, criada dessa branch; as seguintes, da anterior. Conferir as citações (`git diff cc7fecd <base> --stat -- src test`).
4. **SDD** com este plano, uma tarefa por subagente, modelo explícito no despacho, revisão depois de cada uma.
5. **Ao fechar cada fatia:** conferência final; `crapper`, `dryer` e `mutator` nos arquivos do diff, um por vez e sob `flock /tmp/agentic-ddd-medicao.lock` (apagar `coverage/`, `.metrics/` e `target/` antes do commit); revisão de segurança (seção acima); `code-review` local no diff. PR com base na branch da fatia anterior (a fatia A, na branch da fatia C da etapa 3), "empilhada sobre #N", requisitos atendidos, o que vai além deles, a seção "ub-mode" e a seção de segurança.
6. **Depois de cada PR:** acompanhar CI e revisões. Merge só com pedido do usuário.
7. **No fim:** comentário "Decisões para revisão" na #218; `claude-md-management:revise-claude-md`.

## Revisão do plano

Revisão EGM em 2026-12-01, revisores em paralelo e sem o contexto da sessão: zoom-out e design (opus); comprehension, implementation-readiness e codebase-details (sonnet).

Rodada 1 (os cinco): zoom-out GO e design GO, com achados maiores; codebase-details NO-GO por achados maiores; implementation-readiness e comprehension NO-GO com um bloqueio cada.

- **Bloqueios:**
  - implementation-readiness e comprehension leram que a recusa de lock publicado precisa do módulo. Não precisa: é `'published' in source` (`mcp/index.ts:143`), global. O plano agora diz isso nos Termos e no Desenho, e a Task 7 tem um caso (lock publicado com texto inválido dá `mcp.propose-unavailable`).
  - comprehension: o formato da resposta do Fable não servia para a decisão D, que tem cinco partes. Agora é "F1 A1 B1 C1 Da1 Db1 Dc1 Dd1 De1 E1 G1 H1", e B tem a tabela B1 a B3.
- **Mudanças de desenho aceitas:**
  - (design) as mensagens de `checkExtras` citavam o nome inteiro: entram na Task 4;
  - (design) enxurrada de erros: medida (63.461 erros em 256 KiB); `checkExtras` só roda com o Delta válido e dá um erro por nome distinto; a leitura do texto roda dentro da vaga; o pior caso restante (40.000 erros, 136 ms) é medido de novo na Task 3;
  - (zoom-out) `text` fica para sempre como trecho que só acrescenta; o módulo inteiro da etapa 5 entra por outro parâmetro (ADR D1, custo de F1);
  - (zoom-out) a recusa de operator e relação foi para dentro do `checkLang` (opção `proposal`; depois da F2, virou a função `checkProposal`, Task 6), com linha e coluna, traduzida no lugar de sempre; vem antes dos outros erros (design, achado 5);
  - (zoom-out) as palavras da lista estourada vêm de `KEYWORDS`; só quatro são escritas à mão;
  - (design) "exatamente um de `delta` ou `text`" virou o passo 1b, com mensagem certa para "nenhum"; `text` ganhou `.max(MAX_INPUT_BYTES)`.
- **Precisão aceita:** `formatCoded` e o formato do `spec`; corte de 10 sem sufixo, como o do Delta; `Object.hasOwn` em linha, como `mcp/tools.ts:128`; Dd marcada como endurecimento a mais, com o risco de letras parecidas em "Riscos"; 69 MB citado da nota; risco de envelhecer da referência (H1); termos novos (IR, base, lock publicado, vaga, `AgenticError`, `baseIR`, `contains`/`references`); tabela "O que muda nas tarefas se a escolha for outra"; mapa das decisões para as linhas do ADR; textos de teste que faltavam, todos conferidos no `checkLang` (Apêndice C); local certo dos ajudantes (`test/helpers/stdio-mcp.ts`, `test/helpers/shop-repo.ts`) e o padrão `rpc` de `skills-wiring.test.ts`; `check.test.ts` na Task 2; forma de `parseType`; `grep` de quem lê `LIMITS`; ordem das linhas em `wording.ts`; Task 4 diz que `wording.ts` não muda; fonte da verdade da sintaxe na Task 9 e por que `skills:install --check` não pede cópia; âncoras literais e `grep` dos três arquivos na Task 10; teste da troca de ordem tamanho/escopo no caminho do JSON (Task 8); formato da resposta do MCP na Task 8.
- **Rejeitados, com o motivo:**
  - (comprehension) rodar o `compileBundle` de ponta a ponta já na Task 7: a Task 8 é a seguinte, na mesma fatia, antes de qualquer PR; a Task 7 já roda `test/mcp.test.ts` sem mudança;
  - (design) um teto único de erros dentro do `checkLang`: o CLI mostraria só parte dos erros do próprio arquivo (decisão C); o pior caso medido cabe em 136 ms e roda um por vez.

Rodada 2 (reexecutados os dois que bloquearam): comprehension GO; implementation-readiness NO-GO com um bloqueio.

- **Bloqueio (corrigido):** o `.max` em `text` faria o SDK recusar o caso de 300 KiB antes do handler, sem `mcp.input-too-large`. Saiu; o teto é só o passo 1.
- **Corrigidos:** os testes que já existem e mudam na Task 3 (linha C28 de `check.test.ts`; a de `wording.test.ts` testa a linha genérica e fica); o laço dos operators e a lista estourada não rodam depois do erro de teto, e os nomes dos casos longos existem; o dia do ADR; o caso novo de `skills.test.ts`; a âncora da descrição da ferramenta; o `requireGrant` aceita escopo de um módulo (`index.ts:84-93`); o texto "shop" copiado no Apêndice C; (a) e (b) em B e E; "etapa 3, decisão C1" por extenso; a linha dos extras do Apêndice D separada; o formato do corte de `show()`; a mudança do `spec` (erros de operator e relação só com o resto válido) no ADR e no `CHANGELOG.md`; as frases do `docs/ROADMAP.md` citadas na Task 10.
- **Não mudado:** as ferramentas da ub-mode e da revisão não ganham definição própria: a ub-mode está em "Termos", e elas são do processo do gestor, não dos operários.

Rodada 3 (reexecutado o implementation-readiness, que bloqueou na 2): GO, sem bloqueio. Notas aceitas: posição de reserva do erro de teto (o `positionOf` já cai no caminho de cima, `parse.ts:67-74`); conferir o texto exato da mensagem do zod pela linha C28; a data do ADR vem no despacho; uma só forma da linha portuguesa da profundidade.

Veredito: **GO** (nenhum bloqueio aberto em nenhum dos cinco revisores; zoom-out e design deram GO na rodada 1, codebase-details não teve bloqueio).

Rodada da F2 (2026-12-01, depois de o Fable fechar as decisões; reexecutados design e implementation-readiness sobre a mudança):

- implementation-readiness: GO, com correções de texto feitas (como a Task 8 lê o lock do repo, `assertInputSize` primeiro, imports, números de tarefa velhos, a Task 10 para em vez de improvisar a frase do `docs/ROADMAP.md`).
- design: NO-GO com um bloqueio, corrigido: validar o texto contra o snapshot antes do escopo do módulo deixava um cliente sem escopo descobrir o que existe num módulo. Agora `parseProposal` (sem a base) vem antes do `coversModule`, e `checkProposal` roda dentro do `compileBundle`, contra o `HEAD` (uma base só, erros com linha). Também: linhas em português para a colisão com a base; "neste arquivo" vira "neste texto nem no projeto" nas mensagens da proposta. Reconferido só pelo design: os três achados fechados, sem bloqueio novo, GO.

O que não conferi: o `compileBundle` de ponta a ponta com o texto (o ambiente desta worktree não achou o `zod` na worktree temporária; a Task 8 prova); os números de linha depois de `cc7fecd`; o plano da etapa 4, que não existe ainda (a tabela "Colisões" é pela issue #216).

## Apêndice A: texto do ADR-0013 (para as recomendações)

Context (um parágrafo): phase 6 (#218) lets the Domain MCP take a proposal as business language text instead of the JSON Delta. The server reads the text with `parseProposal` (syntax, refusal of operators and relations, the module for the scope check) and, inside `compileBundle`, turns it into a Delta with `checkProposal` against the `HEAD` lock; from there it follows the Delta's path: server-side rendering and compilation (ADR-0007 D8, D9). For a proposal the text is a fragment: it adds new items and may cite items of the base, which `checkProposal` resolves against the `HEAD` lock the bundle compiles on. It has no syntax to change an existing item, and it can declare operators and relations, which the Delta cannot carry (ADR-0010 D1).

| ID | Decision | Rejected alternatives |
|---|---|---|
| D1 | **`propose_change` takes either `delta` or `text`**, exactly one; the JSON Delta stays. **`text` always means an additive fragment**: a later whole-module input (phase 5) comes in under another parameter or mode, so an old fragment never reads as "remove what I left out". | A separate tool: a second tool for the same job. Detecting by content: an ambiguous `delta` type. Text only: breaks every client. |
| D2 | **The text proposes new items and may cite items of the base.** The module is read first and its scope checked before any check against the base; then the text is validated inside `compileBundle` against the `HEAD` lock it compiles on (`checkProposal` in `renderOnBase`), so there is one base and errors keep their line. It cannot change an existing item; text that declares an operator or a relation is refused (`lang.not-proposable`) before any other check. | Only self-contained items (the first recommendation): a new use case almost always uses an existing entity, so the text would do much less than the JSON. Validating against the snapshot of the served copy: a second base that can drift from `HEAD`, fails when the copy is stale, and checked before scope it leaks what exists in other modules. Diffing a whole module: phase 5. Dropping operators and relations with a warning: the intent is lost. |
| D3 | **Limits**: the existing 256 KiB input cap, checked before the text is parsed; the text is read inside the one-proposal-at-a-time slot; list nesting at most 5 levels in any Delta type; at most 200 operators and 200 names in each `can`, `approval`, `contains` and `references` list, checked only when the Delta is valid, one error per distinct name; the MCP returns the first 10 errors; names in messages are cut at 80 characters. | Depth 10. An output cap: the input and depth caps already bound the output. |
| D4 | **Language limits hold in the CLI and the MCP; input limits (bytes, error count) only in the MCP.** | The same input limits in `spec`: a legitimate local module can pass 256 KiB. Limits only in the MCP: `spec` and the MCP would disagree on the same text. |
| D5 | **Messages of the text name the list that overflowed in the text's words, show invisible characters as `U+XXXX`, and read their dictionaries with `Object.hasOwn`; names cannot carry default-ignorable code points.** | Naming the Delta key. Escaping inside the Delta's `show()`. Keeping invisible marks in names. |
| D6 | **The MCP takes no file path with the text**; the module path comes from the base. | A `file` parameter confined to the root. |
| D7 | **Text errors over the MCP use the text's language** (Portuguese when its first word is Portuguese) with the stable code. | English only over the MCP. |
| D8 | **Editor support is not built**: no measurement asks for it yet. The measurement that would: people writing `.agentic` by hand in an editor, counting per file the `lang.syntax` errors fixed before `spec` passed and how many highlighting or completion would have prevented; thresholds go in a pre-registration. | Measuring a model through the MCP: it measures the model, not the editor. A TextMate grammar now: the issue makes it conditional. |

Mapa das decisões do plano para as linhas do ADR (as linhas `D1`–`D8` são do ADR, como em todo ADR do repositório): F → D2; A → D1; B → D3; C → D4; Da, Db, Dc, Dd → D5; De → D6; G → D7; E → D8; H → só Consequences.

Consequences:
- A text that redeclares an existing item fails as a JSON Delta does (`delta.name-collision`).
- The authoring skill gains `references/business-language.md`, served by `authoring_guide` (only with H1); whoever changes `keywords.ts` updates it.
- A JSON Delta with more than 5 levels of lists is now refused (`delta.type-invalid`).
- `spec` shows the operator and relation errors only once the rest of the text is valid (they are checked only on a valid Delta).
- An oversized `propose_change` input is refused before the scope check (`mcp.input-too-large`).
- N3.3 (own-key lookup of fields) has no code to change in this phase; whoever adds a lookup by field name uses `Object.hasOwn`.

## Apêndice B: textos

**Descrição de `propose_change`** (acrescentar depois da frase que descreve o Delta):

`Instead of delta, you may send text: the change written in the business language (.agentic), read and never executed. Text may add new items and cite items that already exist, but cannot change an existing item; operators and relations (contains, references) are refused. Names cited from the project are checked against the committed project (HEAD). Read references/business-language.md through authoring_guide first.`

**`README.md`**, seção "Linguagem de negócio" (`grep -n "^## Linguagem de negócio" README.md`), como parágrafo novo logo depois do parágrafo que termina em `Ver [ADR-0011](docs/adr/ADR-0011.md).` (escrito pela etapa 3); se a etapa 3 não tiver entrado, no fim da seção, antes do próximo `## `:

```md
O Domain MCP aceita o texto no lugar do JSON: `propose_change` recebe `text` ou `delta`, um dos dois. O texto é lido, nunca executado, e segue o mesmo caminho do Delta. Ele propõe itens novos e pode citar o que já existe no projeto (um caso de uso novo que usa `Order.cancel`), mas ainda não altera um item existente; operators e relações são recusados, e mudar o que já existe continua pelo JSON (etapas 4 e 5). Limites para o texto de fora: 256 KiB, listas aninhadas em até 5 níveis, até 200 nomes nas listas de operator e de relação, os 10 primeiros erros. Ver [ADR-0013](docs/adr/ADR-0013.md).
```

**`README.md`**, lista "Roadmap" do fim, a linha achada por `grep -n "^- \*\*Linguagem de negócio\*\*" README.md`: no parêntese que diz quais etapas estão entregues (hoje "(etapas 1 e 2 entregues; as seguintes são proposta)"; a etapa 3 o muda para "1 a 3"), acrescentar " e 6" depois do último número de etapa; e, depois do último link de ADR da linha, acrescentar ", o [ADR-0013](docs/adr/ADR-0013.md)".

**`CHANGELOG.md`**, logo abaixo de `## [Não lançado]`, antes do primeiro item, três itens separados por linha em branco:

```md
- `propose_change` takes `text`, the change written in the business language, in place of `delta` (exactly one of them); the text is read, never executed, adds new items that may cite existing ones, and cannot change an existing item; operators and relations are refused (`lang.not-proposable`). Input over 256 KiB is refused before the scope check; the first 10 text errors are returned. New reference `references/business-language.md` in the authoring skill ([ADR-0013](docs/adr/ADR-0013.md)) (#247).

- Business language messages cut names at 80 characters and show invisible characters as `U+XXXX`; names can no longer carry default-ignorable code points such as U+FE0F (#246).

- A list nested more than 5 levels deep is refused in any Delta, JSON or text (`delta.type-invalid`); the operator, `can`, `approval`, `contains` and `references` lists of the business language are capped at 200, and an overflow names the list; operator and relation errors show only once the rest of the text is valid (#245).
```

**`docs/ROADMAP.md`**, o parágrafo achado por `grep -n "estão entregues" docs/ROADMAP.md` (abaixo da tabela da seção "Frente proposta — Linguagem de negócio"): a frase que a etapa 3 deixa é "As etapas 1, 2 e 3 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md), a 3 no [ADR-0011](adr/ADR-0011.md)). As etapas 4 a 6 são direção" (Apêndice B do plano da etapa 3); com só a etapa 3 antes, ela vira "As etapas 1, 2, 3 e 6 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md), a 3 no [ADR-0011](adr/ADR-0011.md), a 6 no [ADR-0013](adr/ADR-0013.md)). As etapas 4 e 5 são direção". Se a frase no arquivo não for nenhuma das duas acima, o operário não improvisa: para e reporta, e o gestor passa a frase final no despacho; e acrescentar no fim do parágrafo: "Suporte de editor não foi feito: nenhuma medição o pediu ainda (ADR-0013 D8 diz qual pediria)."

## Apêndice C: textos dos testes

"refund" (Tasks 6, 8 e 9): conferido em `cc7fecd` (`checkLang`, `validateDelta` contra `baseIR()`, `renderDelta`).

```
module shop

entity Refund "A refund." {
  states requested | done
  static request(orderId: string): Refund "Requests a refund."
  complete() "Completes the refund." {
    requested -> done
    emits RefundCompleted
  }
}

event RefundCompleted of Refund "Refund completed." {
  refundId: string
}

usecase complete_refund "Completes a refund." {
  when "When the payment provider confirms."
  uses Refund.complete
  emits RefundCompleted
}
```

"hostil" (Task 6): o "refund" com a descrição da entidade trocada por `HOSTILE` de `additions-fixture.ts` (o texto aceita esses caracteres entre aspas; nenhum é `"`). Conferido em `cc7fecd`: `checkLang` passa e `delta.entities[0].description === HOSTILE`.

Também conferidos em `cc7fecd`, antes desta etapa: o "profundidade" e a forma `list of` com 6 níveis passam (o Delta recebe `string[][][][][][]`); um campo `constructor: text` passa e é chave própria de `payloadSchema.properties`; um estado `pending` + U+FE0F passa.

"profundidade" (Task 2):

```
module m

entity A "a." {
  states x | y
}

event E of A "e." {
  b: text[][][][][][]
}
```

"nome longo" (Task 4): `` `module m\n\n${'x'.repeat(100000)}\n` `` (medido em `cc7fecd`: `lang.syntax` com mensagem de 100.066 caracteres).

"refund em português" (Task 8), conferido em `cc7fecd` (`checkLang` passa):

```
módulo shop

entidade Reembolso "Um reembolso." {
  estados pedido | feito
  estático pedir(pedidoId: texto): Reembolso "Pede um reembolso."
  concluir() "Conclui o reembolso." {
    pedido -> feito
    emite ReembolsoConcluido
  }
}

evento ReembolsoConcluido de Reembolso "Reembolso concluído." {
  reembolsoId: texto
}

caso-de-uso concluir_reembolso "Conclui um reembolso." {
  quando "Quando o provedor de pagamento confirma."
  usa Reembolso.concluir
  emite ReembolsoConcluido
}
```

"erro em português" (Tasks 6 e 8), conferido: 1 erro, `a entidade "Fantasma" não está declarada neste arquivo` `[delta.reference-unknown]`, linha 7:

```
módulo shop

entidade Reembolso "x." {
  estados a | b
}

evento Feito de Fantasma "f." {
  id: texto
}
```

"15 erros" (Task 6, `proposalMessage`; Task 8 pelo MCP), conferido: 15 erros `delta.reference-unknown`: `` `module shop\n\n` + Array.from({ length: 15 }, (_, i) => `event Gone${i} of Ghost "g." {\n  id: text\n}\n`).join('\n') ``.

"espaço" (Tasks 4 e 7), conferido: `lang.syntax` em 1:7: `` `module\u00a0shop\n` ``.

"operator" (Tasks 6 e 7), conferido (`checkLang` passa hoje e o Delta sai sem o operator):

```
module shop

entity Refund "r." {
  states a | b
  close() "c." {
    a -> b
  }
}

usecase close_refund "c." {
  when "w."
  uses Refund.close
}

operator refund-operator "o." {
  instructions "i."
  can close_refund
}
```

"contains" (Tasks 6 e 7), conferido (`checkLang` passa hoje):

```
module shop

entity Refund "r." {
  states a | b
  contains Line
}

entity Line "l." {
  states x | y
}
```

"settle" (Tasks 6, 8 e 9), conferido em `cc7fecd` com `parseLang` e `validateDelta(delta, { base: baseIR() })`: passa, com `uses: ["method:Order.pay"]` e `emits: ["OrderPaid"]`, e o `renderDelta` gera `application/settle-order.ts`; sem a base, `delta.reference-unknown` (`event "OrderPaid" is not declared in module "shop"`); com `uses Order.refund`, `delta.reference-unknown` em `useCases[0].uses[0]`:

```
module shop

usecase settle_order "Settles a paid order." {
  when "When the payment clears."
  uses Order.pay
  emits OrderPaid
}
```

"colisão em português" (Task 6), conferido em `cc7fecd` contra `baseIR()`: `delta.name-collision` em `entities[0].name`, `class "Order" ("entity:Order") already exists in the base; …`:

```
módulo shop

entidade Order "x." {
  estados a | b
}
```

"construtor" (Task 5): o "profundidade" com o campo trocado por `constructor: text`.

"enxurrada" (Task 3), conferido (hoje: 3.340 entidades, 256.070 bytes, 63.461 erros em 150 ms): `module m` seguido de entidades `` `entity E${i} "e." {\n  states a | b\n  contains Q, Q, Q, Q, Q, Q, Q, Q, Q, Q\n}\n` `` até passar de 250 KiB.

"enxurrada distinta" (Task 3), conferido (hoje: 227.299 bytes, 40.000 erros em 136 ms): `module m` seguido de 200 entidades `` `entity E${i} "e." {\n  states a | b\n  contains N0, N1, …, N199\n}\n` ``.

"shop" (copiado do Apêndice C do plano da etapa 3, conferido lá em `cc7fecd`): base dos casos das Tasks 3 e 4, que geram as listas no próprio teste (`Array.from`).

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

## Apêndice D: palavras e mensagens

Palavra da lista estourada (Task 3), a partir do último segmento do caminho do Delta que não é índice. Onde a coluna "Palavra fixa" tem um id, as duas grafias vêm de `KEYWORDS[id]` (`keywords.ts:33-62`: a primeira é a inglesa, a segunda a portuguesa); só as quatro linhas sem id são escritas à mão, num objeto em `check.ts` (inglês) e outro em `wording.ts` (português).

| Segmento | Palavra fixa (`Keyword`) | Inglês e português à mão |
|---|---|---|
| `entities` | `entity` | |
| `valueObjects` | `value` | |
| `events` | `event` | |
| `useCases` | `usecase` | |
| `ports` na raiz | `port` | |
| `ports` dentro de `useCases[i]` | `needs` | |
| `invariants` | `rule` | |
| `examples` | `example` | |
| `states` | `states` | |
| `emits` | `emits` | |
| `uses` | `uses` | |
| `input` | `input` | |
| `output` | `output` | |
| `contains` (extra) | `contains` | |
| `references` (extra) | `references` | |
| `useCases` dentro de `operators[j]` (extra) | `can` | |
| `requiresApproval` (extra) | `approval` | |
| `operators` (extra) | `operator` | |
| `methods` | — | method / método |
| `params` | — | parameter / parâmetro |
| `fields`, `payload` | — | field / campo |
| `from` | — | transition / transição |

Segmento fora da tabela: a palavra é o próprio segmento (o teste da Task 3 cobre as linhas que o texto consegue produzir).

Mensagens novas:

| Código | Inglês | Português |
|---|---|---|
| `delta.schema-invalid` | `too many items in the "<word>" list: the limit is <n>` | `há itens demais na lista "<palavra>": o limite é <n>` |
| `delta.type-invalid` | `"<type>" nests lists more than 5 levels deep` | `"<type>" tem listas dentro de listas em mais de 5 níveis` |
| `lang.not-proposable` | `operators and relations (contains, references) cannot be proposed as text yet: propose only new entities, values, events, ports and use cases` | `operators e relações (contém, referencia) ainda não podem ser propostos em texto: proponha só entidades, valores, eventos, portas e casos de uso novos` |
| `mcp.propose-input-invalid` | `send exactly one of delta or text` | (só inglês: fala da chamada, não do texto) |

Descrições em `ERROR_CODES`: `'lang.not-proposable': 'A business language text sent to propose_change declares an operator or a relation, which a proposal cannot carry yet.'`; `'mcp.propose-input-invalid': 'propose_change needs exactly one of delta or text.'`
