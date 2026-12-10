# Operator como caixa de ferramentas: uma ferramenta do Runtime MCP por caso de uso

Status: proposta de 2026-12-10, registrada sem esperar a leitura do dono (decisão dele de 2026-12-10). Issues: #294 (mãe), #295 (fatia 1), #296 (fatia 2), #297 (fatia 3). Decisão de arquitetura: [ADR-0015](../../adr/ADR-0015.md). Plano: [2026-12-10-operator-ferramentas-por-caso-de-uso.md](../plans/2026-12-10-operator-ferramentas-por-caso-de-uso.md).

## Objetivo e porquê

Um chat de verdade (o Claude Code) precisa operar o `examples/orders`: criar e confirmar pedidos. Hoje o Runtime MCP só oferece a ferramenta por mensagem, e quem escolhe o caso de uso é o LLM da própria aplicação, que no repositório só existe como `FakeLlm`. O dono decidiu em 2026-12-09 que a porta principal para chat é uma caixa de ferramentas com limites: o modelo do chat chama os casos de uso, e a aplicação só confere limites e aprovação.

Esta spec descreve essa porta nova, o servidor do orders que a expõe e o que conta como prova.

## Decisões do dono (origem de tudo abaixo)

- 2026-12-09: régua "provar antes de ampliar"; caixa de ferramentas com limites; operator com LLM próprio fica para depois.
- 2026-12-10:
  1. O trabalho termina com o código na `main` e um chat real criando e confirmando pedidos no orders, com a prova mostrada. Não sai versão nova: nada de tag, release ou npm.
  2. O chat é o Claude Code local. O token vem de um emissor local que só existe durante a prova, no esquema do `mcp:demo`. Limite aceito pelo dono: a prova não mostra login de verdade.
  3. As ferramentas novas se somam à ferramenta por mensagem, que fica como está. Nada quebra. A doc diz quando usar cada porta.
  4. A atualização do `docs/ROADMAP.md` entra, só doc, em PR própria.
  5. Cada PR é mergeada com o gate fechado.

As decisões de desenho D1 a D14 são da sessão que coordena (2026-12-10) e estão registradas no comentário "Decisões para revisão" da #294. As escolhas do gestor estão no fim desta spec.

## Fora de escopo

- A medição do Haiku (#207), a PR #211, a issue #208, o operator com LLM próprio (#7, #8, #10), o grafo entre contextos, #282, #283, #289, #293 e #274.
- Versão, tag, release, npm.
- Limite de quantidade de chamadas; restrição por usuário ou por empresa; esconder a ferramenta por mensagem; Runtime MCP no Elysia; login de verdade.

## Como funciona hoje

- `src/mcp/runtime-http.ts` monta um servidor MCP sem sessão (um `Server` novo por pedido, modo `stateless`). Há uma ferramenta por operator, com entrada estrita `{"message": string}`.
- Uma ferramenta aparece quando o operator está montado, está em `operatorAllowlist` e o token tem `operator:run:<nome>` ou `operator:run:<nome>:<módulo>`. Fora disso a resposta é sempre `Unknown tool` (erro de protocolo `-32602`).
- `tools/call` valida a mensagem, chama `resolveContext(claims)` se existir (se ele lança, o chamador recebe um erro genérico `-32603` e nada roda), e chama `runtime.run`.
- O laço (`src/runtime/run.ts`) pede ao `LlmPort` o próximo passo, valida a entrada do caso de uso, pede aprovação quando o caso de uso está em `requiresApproval`, executa com `executeStep` e para em `maxSteps` (8 por padrão) ou no `timeoutMs` (30000 por padrão), ambos declarados em `@Operator({ limits })`.
- O chamador do MCP recebe só `runId`, `operator`, `status`, `reason`, `output` e, com `includeEvents`, os eventos. Erros do zod, mensagens de erro de domínio e o motivo da recusa de aprovação ficam dentro do laço.

## Abordagens consideradas

1. **Uma ferramenta por caso de uso no mesmo servidor, ligada por opção (escolhida).** Reusa a autenticação, a allowlist, a permissão e o código do laço. Custa uma opção nova e uma função tirada do laço.
2. **Ferramentas novas ligadas por padrão.** Menos uma opção, mas todo token `operator:run:X` já emitido ganharia, só por atualizar o pacote, um caminho direto ao caso de uso sem o LLM da aplicação. Contraria "nada quebra" (decisão 3 do dono).
3. **Um segundo servidor MCP só para casos de uso.** Isola as portas, mas duplica autenticação, validação de Host e Origin e metadados OAuth. Mais código sem pedido.

## Desenho da fatia 1 (#295): o framework

### Ligar

`AgenticHttpModule.forRoot` e `createRuntimeMcpHandler` ganham uma opção booleana, `useCaseTools`, desligada por padrão (D2). Desligada, `tools/list` e `tools/call` respondem exatamente como hoje.

### Nome

Cada caso de uso de um operator exposto vira a ferramenta `<operator>__<caso_de_uso>`, por exemplo `order-operator__create_order` (D1). O Claude Code a mostra como `mcp__<servidor>__order-operator__create_order`.

### Lista e permissão

Com a opção ligada, `tools/list` mostra, para cada operator visível pela regra de hoje (montado, na allowlist, com permissão), a ferramenta por mensagem e, depois dela, uma ferramenta por caso de uso do operator. Cada uma leva a descrição do caso de uso (com "When to use" e "When not to use", como o laço já monta para o LLM) e o esquema de entrada JSON que o runtime já guarda (`MountedOperator.tools`, gerado por `z.toJSONSchema` com `io: 'input'`). A ferramenta que exige aprovação continua listada (D5).

Não há permissão nova: vale a mesma `operator:run:<nome>[:<módulo>]` (D2).

### Ordem das checagens em `tools/call`

1. O nome tem de ser de uma ferramenta visível para aquele token. Operator ausente, fora da allowlist, sem permissão, caso de uso que não é do operator, ou opção desligada: a mesma resposta `Unknown tool` de hoje, byte a byte (D6).
2. `resolveContext(claims)`, se configurado, roda como na ferramenta por mensagem. Se lança, a resposta é o mesmo erro genérico `-32603` e o caso de uso não roda (D10). O valor devolvido é descartado: nem o pedido de aprovação (`ApprovalRequest`) nem o contexto do caso de uso (`UseCaseContext`) têm campo que o receba.
3. Começa o prazo da chamada: `limits.timeoutMs` do operator (D3).
4. A entrada é validada pelo esquema zod do caso de uso, uma vez só, dentro da função comum ao laço (validar duas vezes quebra `transform`). Inválida: resposta `invalid_input` (abaixo).
5. Se o caso de uso está em `requiresApproval`, a aplicação pede aprovação ao mesmo `ApprovalPort`, com o mesmo formato de pedido do laço (`operator`, `runId`, `useCase`, `input` validado) e um `runId` novo por chamada (D5). Negada: resposta `approval_denied`.
6. O caso de uso roda por `executeStep`, como no laço (mesma regra de `emits`, mesma validação da saída, mesma publicação de eventos).

A ferramenta por mensagem valida a mensagem antes do `resolveContext`; aqui a validação da entrada fica depois dele porque mora na função comum. Nenhuma checagem é pulada: só a ordem entre as duas muda.

O prazo cobre a aprovação, a execução e a entrega dos eventos, como no laço.

### Resposta

O mesmo envelope da ferramenta por mensagem (D11): `content` com o JSON em texto e `structuredContent` com o mesmo objeto.

| Caso | `isError` | `structuredContent` |
|---|---|---|
| concluído | não | `{ runId, operator, useCase, status: "completed", output }` |
| entrada inválida | sim | `{ runId, operator, useCase, status: "failed", code: "invalid_input", issues: [{ path, message }] }` |
| aprovação negada | sim | `{ runId, operator, useCase, status: "failed", code: "approval_denied" }` |
| erro de domínio | sim | `{ runId, operator, useCase, status: "failed", code: <código do DomainError>, message }` |
| tempo esgotado | sim | `{ runId, operator, useCase, status: "timeout", code: "timeout", message: "Outcome unknown: the use-case may have completed. Check before retrying." }` |

- Com `includeEvents`, todos os casos que rodaram o caso de uso levam `events`, na mesma projeção da ferramenta por mensagem.
- Qualquer outro erro (resolvedor, porta de aprovação que falha, falha do barramento de eventos, evento não declarado, saída inválida, exceção do caso de uso que não é `DomainError`) vira o erro genérico `-32603` de hoje, sem texto do erro original. Alguns desses acontecem depois de o caso de uso gravar (saída inválida, evento não declarado, barramento que falha depois do `save`), então o erro genérico também quer dizer "resultado desconhecido". A doc diz isso.
- `issues` leva só `path` e `message` de cada erro do zod 4. O zod 4 não põe o valor de entrada nos erros (conferido em 2026-12-10 com `zod` 4.6.5). Uma exceção conhecida: num esquema estrito, a mensagem de `unrecognized_keys` repete o nome da chave que o próprio chamador mandou. É dado do chamador, não do servidor. Os esquemas do orders não são estritos.
- A recusa de aprovação não leva `reason` (D5). O código do erro de domínio e a mensagem são os que a aplicação escreveu (D6).

### Limite

- O único limite numérico da porta nova é o prazo `limits.timeoutMs` do operator, por chamada. Nenhum número novo (D3).
- `maxSteps` não se aplica: não há laço do lado da aplicação, e o servidor não guarda estado entre pedidos, então não tem como contar chamadas. Quem quiser limitar a quantidade de chamadas faz isso na aplicação ou num proxy à frente dela. A doc diz isso com todas as letras.
- Os outros limites são os que a aplicação já confere: só os casos de uso do operator, só entrada que passa no esquema, aprovação quando exigida.

### Tempo esgotado

Quando o prazo estoura, o sinal de cancelamento (`ctx.signal`) é disparado como hoje, e a resposta é `timeout`. O caso de uso pode continuar rodando e gravar, porque abortar o sinal só avisa. Por isso a resposta diz "resultado desconhecido: o caso de uso pode ter concluído; confira antes de repetir" (D4). Isso é o comportamento esperado, não defeito, e um teste prende o texto. O laço não muda.

No orders, repetir `create_order` com o mesmo `order_id` devolve o erro de domínio `ORDER_ALREADY_EXISTS`: a conferência é barata.

### Validação das ferramentas

Com a opção ligada, uma ferramenta por caso de uso é inválida quando (D1, D9):

- um nome gerado sai de `^[A-Za-z0-9_-]{1,128}$` (origem: regra de nome de ferramenta da API da Anthropic e limite de 128 caracteres da especificação MCP 2025-11-25);
- dois nomes coincidem, inclusive o de uma ferramenta por caso de uso com o de uma ferramenta por mensagem;
- o esquema de entrada de um caso de uso não é de objeto (`type: "object"`), que o MCP exige.

A validação mora na mesma função que monta a lista das ferramentas por caso de uso, e essa função é chamada em dois lugares (D15):

- na subida, no `onApplicationBootstrap` do `AgenticHttpModule` (depois que os providers do `forFeature` registraram os operators), para a aplicação não subir (erro `AgenticError` `config.mcp-tool-invalid` com mensagem clara);
- a cada `tools/list` e `tools/call`, para que nenhuma ferramenta inválida seja listada ou executada. Um operator registrado depois da subida (por `runtime.register`) com ferramenta inválida faz o pedido responder o erro genérico `-32603`: a porta falha alto, nunca omite a ferramenta em silêncio nem a executa.

A validação cobre todos os operators montados que estão na allowlist, não só os que o token vê, para que o resultado não dependa de quem pergunta.

### Modelo de confiança

Quem tem `operator:run:<nome>` pode chamar qualquer caso de uso daquele operator com qualquer entrada que passe no esquema. A aplicação confere esquema, aprovação e prazo. Esta porta não aplica restrição por usuário ou por empresa: o contexto do `resolveContext` não chega ao caso de uso, e as `instructions` do operator não são lidas por ninguém. Restrição desse tipo tem de estar no próprio caso de uso ou no domínio.

### Quando usar cada porta

- **Ferramenta por mensagem:** o cliente manda um pedido em texto e o LLM da aplicação escolhe os casos de uso, seguindo as `instructions` do operator, com `maxSteps` e `timeoutMs` por execução. Para quem quer que a aplicação decida.
- **Ferramenta por caso de uso:** o modelo do cliente escolhe e chama o caso de uso direto; a aplicação só confere esquema, aprovação e prazo. Para chat que já tem o próprio modelo. Exige ligar `useCaseTools`.

### Código comum

O trecho de `run.ts` que, para uma chamada, acha o caso de uso, valida a entrada, pede aprovação e roda `executeStep` vira uma função própria, `callUseCaseTool`, chamada pelo laço e pela porta nova. O laço continua igual por fora: mesmos resultados, mesmos rastros (`steps`), mesmos motivos de falha (`approval_error`, `use_case_error`, `event_bus_error`). O detalhe está na Task 2 do plano.

## Desenho da fatia 2 (#296): o orders servindo a porta

- Um script versionado, no esquema do `mcp:demo` (porta livre em loopback, emissor local que só publica o JWKS), sobe o app Nest do orders (`src/app.module.ts`, sem mudança) junto com `AgenticHttpModule.forRoot({ ..., operatorAllowlist: ['order-operator'], useCaseTools: true })`.
- Ele imprime a URL e dois tokens: um com `operator:run:order-operator` e outro válido em tudo (mesmo emissor, mesma audiência, mesma validade), só que com o escopo `domain:read`, que já existe no `mcp:demo` e não dá permissão de operator. Validade: 10 minutos, a mesma do `mcp:demo --keep-alive`.
- As duas portas ficam no ar (D7). A ferramenta por mensagem cai no `FakeLlm([])`, que lança "script exhausted", e devolve `status: "failed"`, `reason: "provider_error"`: a prova não tem como passar por ela. A doc do demo diz isso.
- A parte de emissor que o `mcp:demo` já tem (porta livre, chaves, JWKS, emissão de token) passa a ser compartilhada pelos dois scripts, para não haver cópia.

## Desenho da fatia 3 (#297): o ROADMAP

Só `docs/ROADMAP.md`, depois da prova do chat na `main`, descrevendo o estado daquele momento, sem link para documento privado.

## A prova

Feita pelo gestor depois do merge das fatias 1 e 2, com o CI da `main` verde. Antes, um ensaio igual na branch da fatia 2 (D12).

- O emissor e o servidor do orders sobem em loopback.
- Um processo novo `claude -p`, rodado de uma pasta vazia fora do repositório, só com esse servidor MCP (`--strict-mcp-config --mcp-config`) e sem ferramentas nativas (`--tools ""`), com as ferramentas do servidor permitidas (`--allowedTools "mcp__<servidor>__*"`) e saída em `stream-json`.
- O pedido ao chat é em linguagem natural e não dita o nome da ferramenta.
- Partes: (a) criar devolve o id do pedido; (b) confirmar usa o mesmo id e devolve o pedido confirmado; (c) cancelar, pedido ao mesmo chat, devolve `approval_denied` no evento de resultado da ferramenta; (d) o token sem a permissão não vê nenhuma ferramenta. Em (a), (b) e (c), o nome nos eventos é o da ferramenta do caso de uso.
- O token nunca aparece inteiro. Ao fim, os processos caem.

## Riscos

- Ferramenta por caso de uso dá acesso direto ao domínio: por isso fica desligada por padrão e o ADR descreve o modelo de confiança.
- Nome do servidor longo no cliente pode passar de 128 caracteres no nome final do Claude Code; o servidor só garante o nome dele.
- O erro genérico pode vir depois de uma gravação; o cliente que repete sem conferir pode duplicar o efeito, se o caso de uso não for idempotente.
- O pedido de aprovação não leva quem chamou: o valor do `resolveContext` é descartado e o `ApprovalRequest` não tem campo para ele. Uma porta de aprovação que precise saber quem pede não tem esse dado nesta porta.
- Chamadas simultâneas não têm limite: cada uma pode ocupar até `timeoutMs` (30 s por padrão). Limitar fica com a aplicação ou o proxy.
- O token de 10 minutos limita a prova; se acabar, o servidor sobe de novo e a prova recomeça (os pedidos ficam em memória).

## Escolhas do gestor (sem pedido por trás; registradas na #294)

- G1. Nome da opção: `useCaseTools`.
- G2. Campo `useCase` no envelope, além de `runId` e `operator`.
- G3. Entrada inválida responde como resultado de ferramenta com `isError` (o modelo do chat pode corrigir), não como erro de protocolo, que é o que a ferramenta por mensagem faz hoje. O código `invalid_input` é o mesmo que o laço já usa.
- G4. Texto do tempo esgotado em inglês, como as demais mensagens do servidor: "Outcome unknown: the use-case may have completed. Check before retrying."
- G5. A checagem de subida roda no `onApplicationBootstrap` do `AgenticHttpModule`.
- G6. O segundo token usa o escopo `domain:read`.
- G7. A parte de emissor do `mcp:demo` vira código compartilhado com o script novo.
- G8. Código de erro novo `config.mcp-tool-invalid` para a falha de subida.
- G9. Na porta nova, o `resolveContext` roda antes da validação da entrada, porque a validação mora na função comum ao laço.
- G10. O script do orders se chama `orders:mcp` e imprime uma linha JSON com a URL e os dois tokens.
