# @agentic-ddd

Release atual: [v0.8.2](https://github.com/joao-oliveira-softtor/agentic-ddd/releases/tag/v0.8.2), no npm como [`agentic-ddd`](https://www.npmjs.com/package/agentic-ddd). [Notas da release](docs/releases/0.8.2.md) · [Changelog](CHANGELOG.md) · [Próximos planos e issues](docs/ROADMAP.md).

Uso em aplicações externas: `npm install agentic-ddd`; [instalação, exports públicos e compatibilidade](docs/distribution.md).

Framework open-source sobre **NestJS + DDD** em que:

- **use-cases são tools** que um agente de IA pode chamar;
- **operators** (agentes de IA declarativos) substituem os controllers;
- o domínio é escrito em texto, em arquivos `.agentic`, e o **`generate`** escreve o código decorado a partir dele;
- um **compilador** lê esse código e gera **skills** (padrão [Agent Skills](https://agentskills.io/specification)) e um **`AGENTS.md`**: skills de _runtime_ para o operator executar o domínio e skills de _dev_ para agentes de código (Claude Code, Codex, Copilot…) manterem o projeto.

O `.agentic` é a fonte de verdade: o `compile` falha se o código gerado disser algo diferente do texto, e o CI falha se a documentação gerada estiver desatualizada. Só num módulo sem `text` no `agentic.config.ts` a fonte é o código decorado, escrito à mão.

## Como funciona

```
arquivo .agentic
        │  (generate escreve o código decorado e guarda os corpos)
        ▼
@AgentEntity / @AgentValueObject / @AgentPort / @AgentAdapter / @Invariant / @AgentMethod / @AgentEvent / @AgentUseCase / @Operator
        │  (decorators registram metadados + arquivo:linha)
        ▼
   registry ──▶ IR canônica ──▶ validação ──▶ renderers ──▶ .agents/skills/  .agentic/runtime/  AGENTS.md
```

No `.agentic`:

```
entity Order "Pedido de compra de um cliente." {
  states pending | confirmed | cancelled

  rule ao-menos-um-item "Um pedido precisa ter ao menos um item."
    example given "um pedido sem itens" when "ele é criado" then "a criação é rejeitada"

  confirm() "Confirma um pedido pendente." {
    pending -> confirmed
    emits OrderConfirmed
  }
}
```

O código gerado (ou escrito à mão, num módulo sem `text`):

```ts
@AgentEntity({
  description: 'Pedido de compra de um cliente.',
  states: ['pending', 'confirmed', 'cancelled'],
})
@Invariant({
  id: 'ao-menos-um-item',
  text: 'Um pedido precisa ter ao menos um item.',
})
export class Order extends AggregateRoot<string> {
  @AgentMethod({
    description: 'Confirma um pedido pendente.',
    transition: { from: ['pending'], to: 'confirmed' },
    emits: [OrderConfirmed],
  })
  confirm(): void {
    /* … */
  }
}
```

O exemplo completo está em [`examples/orders`](examples/orders); as skills geradas a partir dele estão em [`.agentic/runtime/order-operator`](.agentic/runtime/order-operator/SKILL.md) e [`.agents/skills/orders-dev`](.agents/skills/orders-dev/SKILL.md).

## O que o framework não descreve

O framework descreve o domínio, a camada de aplicação e os operators. Estas partes de uma aplicação NestJS real não têm declaração, item de trabalho nem verificação:

- controllers e rotas HTTP (DTOs, status codes, guards);
- a ligação de módulos e providers do NestJS;
- o schema de persistência e as migrations;
- quem escuta um evento: o evento é declarado com o payload, mas o assinante não é item de trabalho (operators reativos são a [#10](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/10)).

A spec termina aí: o time planeja a revisão e os testes dessas partes por conta própria.

## Onde mora cada coisa

| O quê | Onde (padrão) | Configurável em `agentic.config.ts` |
|---|---|---|
| Texto do domínio | o arquivo `.agentic` de `modules[].text`, relativo à pasta do módulo | `modules[].text` |
| Código gerado | num módulo em texto, os decorators e esqueletos que o `generate` escreve na pasta do módulo | `modules[].path` |
| Lock | `.agentic/domain.lock.json` | `out.lock` |
| Skills geradas | `.agents/skills/<módulo>-dev` (dev) e `.agentic/runtime/<operator>` (runtime); as de dev ganham um link simbólico em `.claude/skills` | `out.devSkills`, `out.runtimeSkills`, `mirrors` |
| Propostas | `changes/NNNN-<slug>/` | `changes` |

`agentic-ddd spec <arquivo.agentic>` imprime a spec na saída padrão; nada grava a spec compilada no projeto. O packet e o brief de um item também são calculados na hora, a cada chamada.

## Quickstart

Requer [Bun](https://bun.sh) 1.4.4.

```bash
bun install
bun test                         # testes
bun run agentic compile          # gera skills e o bloco do AGENTS.md
bun run agentic compile --check  # falha se algo gerado estiver desatualizado (usado no CI)
bun run agentic compile --report # tokens por arquivo e lint das skills
```

## Executar operators com Nest

O runtime carrega a skill gerada e compara seu `ir-hash` com as declarações atuais antes de registrar o operator. `root` (default: cwd) e `modules` precisam corresponder à configuração completa do compilador; `runtimeDir` pode apontar para outra saída de compile. Domínio/application continuam independentes do Nest: [OrdersModule](examples/orders/orders.module.ts) fornece factories com o repository injetado.

```ts
import { Test } from '@nestjs/testing';
import { AgenticModule } from '@agentic-ddd/nestjs';
import { OperatorRuntime } from '@agentic-ddd/runtime';
import { FakeLlm, FakeApproval } from '@agentic-ddd/testing';
import { OrdersModule } from './examples/orders/orders.module';

const llm = new FakeLlm([
  {
    content: [
      {
        type: 'tool_call',
        id: 'create-1',
        name: 'create_order',
        input: {
          order_id: 'order-1',
          customer_id: 'customer-1',
          items: [{ sku: 'SKU', quantity: 1, unit_price: 10 }],
        },
      },
    ],
    stopReason: 'tool_calls',
  },
  { content: [{ type: 'text', text: 'Pedido criado.' }], stopReason: 'end' },
]);
const app = await Test.createTestingModule({
  imports: [
    AgenticModule.forRoot({
      llm,
      approval: new FakeApproval(false),
      modules: [{ name: 'orders', path: 'examples/orders' }],
    }),
    OrdersModule,
  ],
}).compile();
try {
  const result = await app.get(OperatorRuntime).run('order-operator', {
    message: 'Crie o pedido.',
    context: { customer: 'customer-1' },
  });
  console.log(result.status, result.output, result.events);
} finally {
  await app.close();
}
```

`forRoot` exporta `LLM_PORT`, `APPROVAL_PORT`, `EVENT_BUS` e `OperatorRuntime`. `forFeature` recebe `operators`, `useCases` (classes ou providers com token da classe decorada), `providers` auxiliares e `imports` opcionais. Use-cases da allowlist precisam ter instâncias injetadas. Sem ApprovalPort, tools protegidas são negadas; o bus default é `InMemoryEventBus`, com publicação e handlers aguardados em ordem. Ele só alcança assinantes do mesmo processo e não guarda os eventos (`new InMemoryEventBus({ record: true })` guarda, para testes). Um handler que lança não interrompe os demais nem faz o `publish` falhar: o erro vai para a opção `onError(error, event)` ou, sem ela, para o `console.error`. Publicação reentrante no mesmo bus durante um handler é rejeitada explicitamente para evitar deadlock; reações enfileiradas estão no [backlog](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/10). `FakeLlm.requests` e `FakeApproval.requests` guardam o histórico para assertions; roteiro esgotado é erro explícito.

O system combina instructions com o corpo da skill; tools incluem propósito, quando usar/não usar e JSON Schema. `context` vira uma mensagem user adicional em JSON. Se a serialização lançar erro ou não produzir JSON (por exemplo bigint, referência circular, função ou símbolo no nível superior), o run retorna `failed / invalid_context` com steps/eventos vazios, antes de chamar o LLM. `providerPayload` do assistant volta intacto no turno seguinte. Cada turno executa tools sequencialmente, valida entrada/saída Zod e devolve todos os resultados em uma única mensagem tool. Sucessos contêm `{ output, events: [{ name, payload }] }`; `unknown_tool`, `invalid_input` (issues Zod), `approval_denied` (motivo) e DomainError são recuperáveis. Aprovação negada nunca chama execute.

O resultado inclui `runId`, operator, status, output textual, steps e eventos. Cada step guarda request, response, tools, política/decisão de aprovação, resultados e eventos. Eventos usam `correlationId = runId` e `causationId = step.id`.

| Término                                                | Status / reason                | `error`                     |
| ------------------------------------------------------ | ------------------------------ | --------------------------- |
| Texto final sem tool_call, stopReason end              | completed                      | não                         |
| Limite de chamadas ao LLM                              | step_limit                     | não                         |
| Deadline do run (inclui LLM, aprovação, execute e bus) | timeout                        | não                         |
| max_tokens / refusal                                   | failed / max_tokens ou refused | não                         |
| Exceção do provider                                    | failed / provider_error        | o que foi lançado           |
| stopReason tool_calls sem nenhuma chamada              | failed / provider_error        | não                         |
| Contexto sem representação JSON                        | failed / invalid_context       | o erro da serialização      |
| Exceção do `ApprovalPort`                              | failed / approval_error        | o que foi lançado           |
| Falha do bus ao publicar                               | failed / event_bus_error       | o erro do bus               |
| Bug no use-case                                        | failed / use_case_error        | o que foi lançado           |
| Evento fora do `emits` ou com payload fora do schema   | failed / use_case_error        | a recusa, que cita o evento |
| Output inválido                                        | failed / use_case_error        | o `ZodError`                |

`error` é o objeto lançado, sem filtro: pode trazer dados sensíveis (um erro de SDK com cabeçalhos, por exemplo) e pode ser circular. Não devolva nem registre o resultado inteiro sem tratar esse campo. Uma falha do bus vence o erro do próprio use-case, inclusive um DomainError, e vale mesmo quando o use-case não deu `await` no `publish`: o runtime espera as publicações iniciadas antes de encerrar o passo.

Timeout impede iniciar novas tools/publicações pelo contexto do run, inclusive após resolução tardia de promises. Não interrompe à força operações já iniciadas nem desfaz efeitos externos: cancelamento dessas operações é cooperativo e depende do adapter/use-case. Um evento entregue a um bus antes do timeout pode terminar de ser processado pelos handlers depois dele. Publicações pelo contexto são rejeitadas depois que o use-case retornou e as publicações que ele iniciou terminaram. O use-case recebe `ctx.signal`, um `AbortSignal` que o runtime aborta quando o deadline do run estoura; abortar só avisa, então um use-case longo confere `ctx.signal.aborted` (ou repassa o sinal a `fetch` e afins) e para antes do `save`. O runtime entrega cada evento no máximo uma vez; um outbox no repositório é o que dá ao menos uma vez.

O `AppModule` de exemplo compõe orders com FakeLlm de roteiro vazio. Para expor Operators por HTTP na aplicação Nest, importe `AgenticHttpModule` e configure OAuth e a allowlist. [Configuração do Runtime MCP](docs/distribution.md#runtime-mcp-in-a-nest-application). Testes e outros canais chamam o runtime diretamente e fornecem seus roteiros/ports. `main.ts` mantém BunAdapter; o build emite source map, necessário para preservar as localizações das declarações e seus hashes no bundle. Distribua `dist/main.js.map` junto do bundle.

Os [E2E](examples/orders/test/operator.test.ts) compilam a skill e validam criação/confirmação, cancelamento, aprovação, outputs, eventos e IDs com a composição Nest.

## Executar no Elysia

O mesmo domínio decorado monta no Elysia por `@agentic-ddd/elysia` ([ADR-0008](docs/adr/ADR-0008.md)). Os use-cases entram como instâncias, com a chave igual ao `name` do `@AgentUseCase`:

```ts
import { Elysia } from 'elysia';
import { agentic } from '@agentic-ddd/elysia';

const orders = new InMemoryOrderRepository();
const app = new Elysia().use(
  await agentic({
    llm,
    modules: [{ name: 'orders', path: 'examples/orders' }],
    operators: [OrderOperator],
    useCases: {
      create_order: new CreateOrder(orders),
      confirm_order: new ConfirmOrder(orders),
      cancel_order: new CancelOrder(orders),
    },
    // opcional: POST /agentic/use-cases/<name>; cancel_order exige aprovação no operator, então só entra se listado
    http: { routes: ['create_order', 'confirm_order'] },
  }),
);
export type App = typeof app;
```

O plugin registra os operators e decora o app com o runtime como `agentic`; a skill desatualizada falha na inicialização, como no `forFeature`. Monte um único `agentic()` por app, com todos os módulos: o Elysia mantém o primeiro decorator `agentic`, então um segundo `agentic()` no mesmo app falha na montagem, inclusive quando chega por um sub-app irmão. A checagem não enxerga um `agentic()` montado dentro de um `.group()` ou `.guard()` do próprio app quando outro já está na raiz, nem um plugin que é função assíncrona ou promise. Chave diferente do `name` do decorator, ou valor que não é use-case declarado (ou subclasse de um) nos módulos configurados, é erro de montagem. Com `http`, cada use-case de `http.routes` (default: todos os de `useCases`) ganha `POST {prefix}/use-cases/<name>` (prefixo default `/agentic`; `'/'` monta sem prefixo), validado pelo zod de `input` e respondendo o `output`. `DomainError` vira 422 `{ code, message }`, input inválido vira o 422 de validação do Elysia, só os erros do próprio Elysia (`status()`, classes nativas como `NotFoundError` e exatamente as classes registradas com `.error()`, não suas subclasses; registrar uma classe base como `Error` deixa essa classe exata passar com a mensagem, escolha do app, e as subclasses seguem em 500) chegam ao app intactos, e qualquer outro erro, inclusive o de um cliente HTTP externo com `status`, vira 500 genérico, sem a mensagem original; o erro original chega ao `onError` do app em `error.cause`, desde que o `onError` seja registrado antes do `.use(agentic(...))`. No frontend, `treaty<App>(url).agentic['use-cases'].create_order.post(...)` sai tipado pelos genéricos `UseCase<I, O>` de cada use-case; com `transform`, `coerce` ou default no schema, o tipo do body no cliente é o do input já convertido (limite registrado na ADR-0008).

As rotas alteram o domínio e não passam pelo `ApprovalPort` (aprovação é política do operator sobre o LLM); por isso um use-case listado em `requiresApproval` de algum operator só ganha rota se estiver nomeado em `http.routes` (sem isso, a montagem falha). Autentique-as no app com `onRequest`, que roda antes da validação do body: com `beforeHandle`, um chamador sem credencial e com body inválido ainda recebe o 422 com os nomes dos campos e o input devolvido. Operators não ganham rota HTTP (ADR-0007 D5): rode `ctx.agentic.run(name, { message, context })` no seu handler, com `context` derivado no servidor. A composição completa está em [`examples/orders/elysia.ts`](examples/orders/elysia.ts).
Por padrão a rota espera o use-case o tempo que for. Com `useCaseTimeoutMs` nas opções do `agentic({ ... })`, um use-case que não termina nesse prazo, contando a entrega dos eventos, tem o `ctx.signal` abortado, não publica mais nada, e a rota responde 504 `{ code: "runtime.use-case-timeout", message }`. Um 504 pode vir depois de o `save` ter sido confirmado, e eventos já entregues ao bus ainda podem ser processados: torne idempotente a rota que o cliente repete. Os operators seguem com o `limits.timeoutMs` de cada um. Fora de um operator o payload dos eventos também é validado contra o schema do `@AgentEvent`, e um segundo `agentic()` que chegue ao mesmo app por um sub-app irmão falha na montagem.

## Mudanças de domínio e conclusão de tarefas

Toda mudança de regra de negócio fica registrada em `changes/`, e o compilador mantém um snapshot do domínio em `.agentic/domain.lock.json`.

```bash
# módulo com `text`: edite o .agentic e então:
bun run agentic generate                         # escreve o código do que mudou
bun run agentic compile --draft-change <slug>    # gera a proposta com o delta e os critérios
# preencha o ## Motivo na proposta e então:
bun run agentic compile                          # aplica e arquiva
# implemente os itens pendentes com testes covers(...) e então:
bun run agentic verify NNNN                      # gates G1–G7 em JSON: done | needs-human | failed

# módulo sem `text`, proposal-first (regra nova): escreva changes/NNNN-<slug>/proposal.md (delta, critérios de aceite, ## Motivo)
# implemente com testes covers(...) e então:
bun run agentic compile                          # aplica e arquiva a proposta quando o código bate com o delta
bun run agentic verify NNNN                      # gates G1–G7 em JSON: done | needs-human | failed

# módulo sem `text`, code-first (o código já mudou):
bun run agentic compile --draft-change <slug>    # gera o rascunho com o delta preenchido
# preencha o ## Motivo (e os critérios de aceite) no rascunho e então:
bun run agentic compile                          # aplica e arquiva
bun run agentic verify NNNN

# depuração
bun run agentic ir                               # IR canônica
```

O `verify` roda a suíte com reporter JUnit e cruza cada teste marcado com `covers([...])` com as regras e os critérios de aceite da proposta. O histórico por módulo fica em `.agents/skills/<módulo>-dev/references/history.md`.

## Declaração primeiro e coordenação

Escreva o domínio no `.agentic`, rode `generate` (que gera os decorators e os corpos com `notImplemented()`), abra a proposta com `compile --draft-change <slug>` e compile. Só num módulo sem `text` os decorators completos e os corpos com `notImplemented()` são declarados à mão. O estado é calculado a partir dos corpos e dos testes, sem arquivo de estado e sem alterar IR, lock ou skills ao implementar um corpo.

```bash
bun run agentic status --json                    # executa a suíte uma vez
bun run agentic status --static                  # lê testes sem importá-los; no máximo covered
bun run agentic next --change 0001               # primeira onda executável e projeção das próximas
bun run agentic packet entity:Order              # especificação, obrigações e comando com specHash
bun run agentic verify --item entity:Order --spec-hash <hash-do-packet> --json
bun run agentic verify 0001                      # inclui G7: itens tocados precisam estar done
```

Os estados são `declared`, `implemented` (faltam testes), `covered` (falha/skip ou análise estática) e `done`; dependências pendentes sobrepõem `blocked`, preservando o estado base. `--change` seleciona itens ADDED/MODIFIED e suas dependências ainda pendentes. Critérios automáticos de propostas abertas também viram obrigações quando cobrem regras do item.

O pacote protege item, regras, contratos referenciados e critérios aplicáveis com SHA-256. Alterar corpo ou localização preserva o hash; alterar uma declaração relevante o invalida. O executor altera apenas o corpo do item e testes. A verificação individual exige dependências concluídas, corpo implementado, hash preservado, cobertura passando e typecheck (gates I1 a I5 de `verify --item`). Em projeto com elemento tático (value object, relação entre agregados, port ou adapter), os itens `entity:` e `valueobject:` também passam pelo gate T (T1 a T3): T1 proíbe campo que referencie outro agregado que não seja por id; T2 proíbe value object que referencie entidade; T3 proíbe campo que use value object ou entidade filha fora do `contains` do dono. O T lê a árvore sintática do código, não o TypeChecker, e não roda em `status` nem em `verify NNNN`. Falhas de testes sem relação com o item não o reprovam; coleta JUnit ausente impede certificar conclusão.

Projetos ainda sem testes podem consultar `status`, `next` e `packet` para iniciar a implementação. A ausência de testes não certifica `done`; erros de importação ou coleta JUnit incompleta continuam impedindo consultas dinâmicas e verificação.

Todos os comandos, exceto `spec`, `apply` e `publish-lock`, aceitam `--config`. Consultas retornam 0 mesmo com trabalho pendente; uso inválido retorna 2, análise/verificação falha retorna 1. A cobertura do operator executa os use-cases via `FakeLlm` e a composição Nest, incluindo aprovação negada e concedida.

## Linguagem de negócio

É um jeito de escrever o domínio em texto simples, em português ou inglês, num arquivo `.agentic`. As etapas já entregues leem esse texto, validam, transformam em spec e montam a IR, a mesma estrutura que os decorators produzem. Um trecho de `examples/orders/orders.agentic`:

```
module orders

value OrderItem "Item de um pedido." {
  sku: string
  quantity: number
  unitPrice: number
}

entity Order "Pedido de compra de um cliente, com itens e ciclo de vida pendente, confirmado ou cancelado." {
  states pending | confirmed | cancelled

  rule ao-menos-um-item "Um pedido precisa ter ao menos um item."
    example given "um pedido sem itens" when "ele é criado" then "a criação é rejeitada"

  confirm() "Confirma um pedido pendente." {
    pending -> confirmed
    emits OrderConfirmed
  }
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
```

Uma entidade contém outra (ou um objeto de valor) com `contains`, e cita outra com `references`; a entidade contida deixa de ser raiz:

```
entity Cart "Carrinho de compras." {
  contains CartLine
  references Customer
}
```

O operator é o agente de IA do módulo: tem instruções, os casos de uso que pode executar (`can`) e os que pedem aprovação humana (`approval`):

```
operator order-operator "Opera o ciclo de vida de pedidos de compra: criar, confirmar e cancelar. Use quando a mensagem pedir uma ação sobre um pedido." {
  instructions "Você opera pedidos de compra. Use apenas as tools disponíveis. Identifique o pedido pelo id antes de agir e responda em português."
  can create_order, confirm_order, cancel_order
  approval cancel_order
}
```

Para ler o arquivo e ver a spec:

```bash
bun run agentic spec examples/orders/orders.agentic
```

Sem erro, o comando imprime a spec em JSON e devolve 0. Com erro de sintaxe ou de validação, imprime `<arquivo>:<linha>:<coluna>: <mensagem> [<código>]` e devolve 1. Arquivo ausente ou ilegível sai como `<arquivo>: cannot read the file [lang.file-unreadable]`, sem linha nem coluna, também com 1. O comando `spec` não lê `agentic.config.ts`.

Com `--ir`, o comando imprime a IR, a mesma estrutura que `bun run agentic ir` imprime a partir dos decorators (por enquanto sem adapters nem regras de caso de uso, que o texto ainda não declara). Relações (`contains`, `references`) e operators aparecem na IR (`--ir`), não na spec; o `limits` e o `model` do operator saem sempre com os padrões do framework:

```bash
bun run agentic spec examples/orders/orders.agentic --ir
```

O mesmo arquivo dá o trabalho que o texto cria, sem ler código TypeScript do domínio:

```bash
bun run agentic spec examples/orders/orders.agentic --graph      # itens de trabalho e dependências (JSON)
bun run agentic spec examples/orders/orders.agentic --next       # ondas: a ordem do trabalho
bun run agentic spec examples/orders/orders.agentic --packet method:Order.cancel
bun run agentic spec examples/orders/orders.agentic --brief method:Order.cancel
```

Todo item sai como `declared`: o texto não diz o que já foi implementado. Quando o código já existe e diz o mesmo que o texto, e nem uma proposta aberta nem uma mudança já aplicada (registrada no lock) acrescenta obrigação ao item, o pacote tem o mesmo `specHash` do pacote dos decorators, e o `verify` impresso nele aceita o código. Num módulo sem código, pacote e brief são uma prévia. O pacote de um item de módulo em texto termina com o trecho do `.agentic`: as regras na ordem escrita, os exemplos atuais, o contrato dos métodos que ele usa, as portas de que precisa e os `value` citados, fora do `specHash`. Um método também pode declarar `usa Entidade.metodo`: o método usado vem antes nas ondas. `--packet` e `--brief` recusam arquivo fora da pasta atual. Ver [ADR-0011](docs/adr/ADR-0011.md).

O Domain MCP aceita o texto no lugar do JSON: `propose_change` recebe `text` ou `delta`, um dos dois. O texto é lido, nunca executado, e segue o mesmo caminho do Delta. Ele só acrescenta itens novos, que podem citar o que já existe no projeto (um caso de uso novo que usa `Order.cancel`); um nome que já existe é recusado (`delta.name-collision`), operators e relações também, e mudar um item existente continua pelo JSON ou, num módulo em texto, editando o `.agentic`. Num módulo cuja fonte é o texto, o trecho é acrescentado ao fim do `.agentic` e o código sai do gerador; ali o `delta` em JSON é recusado (`bundle.text-module`). Limites para o texto de fora: 256 KiB, listas aninhadas em até 5 níveis, até 200 nomes nas listas de operator e de relação, os 10 primeiros erros. Ver [ADR-0013](docs/adr/ADR-0013.md).

As palavras fixas valem nas duas línguas e podem ser misturadas no mesmo arquivo. Elas só valem onde a gramática espera uma: não são palavras reservadas.

| Palavra     | Inglês         | Português                  |
| ----------- | -------------- | -------------------------- |
| módulo      | `module`       | `módulo`, `modulo`         |
| entidade    | `entity`       | `entidade`                 |
| valor       | `value`        | `valor`                    |
| evento      | `event`        | `evento`                   |
| "de"        | `of`           | `de`                       |
| estados     | `states`       | `estados`                  |
| regra       | `rule`         | `regra`                    |
| exemplo     | `example`      | `exemplo`                  |
| dado        | `given`        | `dado`                     |
| quando      | `when`         | `quando`                   |
| então       | `then`         | `então`, `entao`           |
| estático    | `static`       | `estático`, `estatico`     |
| emite       | `emits`        | `emite`                    |
| porta       | `port`         | `porta`                    |
| caso de uso | `usecase`      | `caso-de-uso`              |
| exceto      | `unless`       | `exceto`                   |
| entrada     | `input`        | `entrada`                  |
| saída       | `output`       | `saída`, `saida`           |
| usa         | `uses`         | `usa`                      |
| precisa     | `needs`        | `precisa`                  |
| contém      | `contains`     | `contém`, `contem`         |
| referencia  | `references`   | `referencia`               |
| operador    | `operator`     | `operador`                 |
| instruções  | `instructions` | `instruções`, `instrucoes` |
| pode        | `can`          | `pode`                     |
| aprovação   | `approval`     | `aprovação`, `aprovacao`   |
| lista       | `list`         | `lista`                    |

Os tipos de campo e de parâmetro aceitam as grafias abaixo (as duas línguas, misturadas se quiser), ou o nome de uma entidade ou de um objeto de valor declarado no arquivo, ou `list of` / `lista de` seguido de um deles ou de um tipo da tabela:

| Tipo      | Inglês      | Português          |
| --------- | ----------- | ------------------ |
| texto     | `text`      | `texto`            |
| número    | `number`    | `número`, `numero` |
| booleano  | `boolean`   | `booleano`         |
| data-hora | `timestamp` | `data-hora`        |

`string`, `number`, `boolean` e `Date` também são aceitos.

As mensagens de erro saem na língua da primeira palavra do arquivo: se for uma grafia portuguesa (`módulo`, `entidade`...), em português; qualquer outro caso, inclusive arquivo vazio, em inglês. O código entre colchetes e o formato `<arquivo>:<linha>:<coluna>: <mensagem> [<código>]` não mudam. Só `cannot read the file` (arquivo ilegível) fica sempre em inglês, porque sem conteúdo não há língua para escolher. O mesmo erro (estado `shipped` que a entidade não tem):

```
orders.agentic:5:16: state "shipped" is not in the states of this entity [delta.reference-unknown]
orders.agentic:5:16: o estado "shipped" não está nos estados desta entidade [delta.reference-unknown]
```

Limites conhecidos:

- **Regras de entrada não cabem no texto.** Um campo tem só nome, tipo e se é opcional. `min(1)`, valor fixo e descrição de campo, que o `orders` tem hoje, ficam de fora (anotado na [#216](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/216)).
- **A IR do texto tem objetos de valor que a dos decorators não tem.** `OrderItem`, `CreateOrderProps` e `OrderItemInput` são `interface` sem decorator no código; o texto precisa declará-los como `value`. A prova tira essa chave antes de comparar (ADR-0010).
- **Tipo que é nome de entidade ou de objeto de valor vira "qualquer valor" no esquema da IR** (`{}`), como o gerador de código já faz. `Date` vira texto no formato de data e hora.
- O Delta só acrescenta e os nomes são ASCII. Um estado pode ter marca combinante; nome de entidade, método e campo continua ASCII. Nomes seguem as regras do Delta: módulo em `kebab-case`; entidade, objeto de valor, evento e porta em `PascalCase`; caso de uso em `snake_case`; método e parâmetro em `camelCase`; campo começa com minúscula e aceita letras, dígitos e `_`; id de regra em `kebab-case`.
- Erros das regras da IR apontam para a linha da declaração (a palavra `operator`, `entity` ou `port`); com duas declarações na mesma linha, para a primeira palavra da linha.
- `source` e `modules[].path` da IR do texto são relativos à pasta em que o comando roda. A etapa 3 decide a raiz.
- O tipo de retorno `void` é impresso como `nothing` na spec, e o texto não tem como escrevê-lo: basta omitir o tipo.

Num módulo sem `text` no `agentic.config.ts`, os decorators continuam sendo a fonte da verdade e o `.agentic` não gera código nem muda o `compile`; num módulo que declara o texto, ele é a fonte (veja abaixo). As etapas seguintes estão no [roadmap](docs/ROADMAP.md). A decisão está no [ADR-0009](docs/adr/ADR-0009.md).

Num módulo que declara o seu texto no `agentic.config.ts`, o texto é a fonte da verdade:

```ts
modules: [{ name: 'orders', path: 'examples/orders', text: 'orders.agentic' }],
```

```bash
bun run agentic generate                                      # escreve decorators e esqueletos a partir do texto
bun run agentic generate --rename method:Order.cancel=method:Order.void
bun run agentic compile --draft-change <slug>                 # a proposta da mudança, como sempre
```

O gerador escreve os decorators, os esquemas e as assinaturas, e guarda os corpos escritos à mão. Um item que sai do texto sai do código; se a declaração já não é o esqueleto gerado, só com `--allow-remove`. O `compile` (e o `compile --check` do CI) falha com `lang.drift` quando um decorator, um campo de `value`, um parâmetro ou o retorno de um método deixa de dizer o que o texto diz; nesses três, código fora da forma que o `generate` escreve não é comparado, e um aviso diz isso. Campos aceitam descrição, `min`, `integer` e `values`. Módulo sem `text` continua com os decorators como fonte. Ver [ADR-0012](docs/adr/ADR-0012.md).

Uma mudança no texto vira a proposta de mudança: depois do `generate`, `bun run agentic compile --draft-change <slug>` compara a última compilação (o lock) com o código gerado do texto e grava `changes/NNNN-<slug>/proposal.md` com o que entra, muda e sai, e com os exemplos das regras como critérios de aceite. Um `propose_change` pelo MCP num módulo em texto acrescenta o trecho ao `.agentic` e devolve o código gerado dele. Ver [ADR-0014](docs/adr/ADR-0014.md).

```bash
# 1. edite o .agentic do módulo (por exemplo, uma regra nova com um exemplo)
bun run agentic generate                         # escreve o código do que mudou
bun run agentic compile --draft-change <slug>    # grava changes/NNNN-<slug>/proposal.md: o que entra, muda e sai, e os critérios
# 2. preencha "## Motivo" na proposta (e ajuste os critérios, se quiser)
bun run agentic compile                          # aceita a proposta
bun run agentic next                             # o trabalho pendente do projeto, em ondas
bun run agentic verify NNNN                      # os itens que a proposta afeta: done quando corpos e testes cobrem regras e critérios
```

## Skill e agentes de desenvolvimento

A skill autoral [agentic-ddd](skills/agentic-ddd/SKILL.md) orienta autoria e coordenação por gerente/executor. Consulte também a skill gerada do módulo para suas regras e caminhos.

```bash
bun install --frozen-lockfile
bun run skills:install                              # projeto, Cursor/Codex/Claude
bun run skills:install --root /caminho/do/projeto --target codex
bun run skills:install --scope user --target all     # global explícito
bun run skills:install --check                      # verifica sem escrever
bun run skills:example --root ./scratch/agentic-tasks     # destino inexistente
bun run skills:example --root ./scratch/agentic-matriculas --tutorial matriculas  # tutorial com elementos táticos
```

O instalador cria links para a mesma fonte e agentes nativos `agentic-ddd-manager`/`agentic-ddd-executor`/`agentic-ddd-reviewer`, com modelo herdado. Verifica conflitos antes de escrever, preserva instalações idênticas e não altera configurações/permissões globais. A instalação global depende da permanência do checkout. No Windows, criar esses links exige o Modo de Desenvolvedor ou um terminal de administrador; sem isso, `skills:install` e `skills:example` falham com `EPERM` e dizem o que habilitar. Veja [instalação](skills/agentic-ddd/references/installation.md) e [tutorial completo](skills/agentic-ddd/references/tutorial.md).

O gerente prepara proposta/contratos e despacha um item por vez; o executor altera só corpo atribuído e testes, verificando com o hash original do packet. O gerente revisa o diff, repete a verificação e encerra com `verify NNNN`. O tutorial tasks começa sem testes e com corpos pendentes, usando aliases para este checkout e typecheck real. O tutorial `matriculas` (v0.5.0) tem sete itens com value objects, relação entre agregados, port e adapter, e quatro armadilhas com testes privados. [Spec do Plano 5](docs/superpowers/specs/2026-10-08-v0-05-agent-skills-design.md) e [validação com smokes reais](docs/superpowers/validation/2026-10-08-plan5.md).

## Avaliações de agentes

O runner em `scripts/evals` avalia as cinco perguntas das skills orders e os cinco itens do tutorial tasks. O braço de controle do ciclo 22 (C0, sem framework, contra F, com o framework completo, no tutorial `matriculas`) está pré-registrado em `evals/campaigns/cycle-22-control/`; ainda não foi executado, porque a execução com inferência real depende de orçamento autorizado à parte. Compara `exact`/`tool_call` deterministicamente, congela o hash original dos packets e exige auditoria das edições, verify, cobertura do executor e testes de comportamento privados. O tutorial é criado em cópias privadas; o checkout de origem deve estar limpo.

Requisitos: Linux/WSL, Bun, Git, `setsid`, `tar` e bubblewrap com namespaces disponíveis. Fonte, dependências e contexto ficam somente leitura no sandbox; o executor escreve no corpo/teste atribuídos. O verificador não recebe credenciais nem rede. O diretório de saída precisa ser externo à origem e inexistente, inclusive quando há links simbólicos nos ancestrais.

O adapter Codex requer o executável auxiliar `codex-code-mode-host` da mesma instalação. O probe verifica os executáveis; o sandbox monta ambos somente leitura e o relatório registra seus hashes. Falhas nativas de inicialização das ferramentas contam como infraestrutura, mesmo se o agente emitir uma resposta final.

```bash
# Roteiro sintético offline, sem solução implementada ou inferência:
bun run evals --config evals/run.offline.json --out ./scratch/agentic-evals-offline

# Referência real opt-in, com logins locais dos CLIs já disponíveis:
bun run evals --config evals/run.reference.json --out ./scratch/agentic-evals-reference --real --trusted-source
```

O roteiro offline produz respostas sintéticas e bloqueios de implementação; seu resultado não mede um modelo real. Os testes offline usam processos falsos e soluções exclusivas dos testes para exercitar sucesso e falhas. O CI executa esses testes sem CLIs reais ou credenciais de provedor.

A referência fixa Codex `gpt-6.1-sol/high` e Cursor `gpt-5.3-codex`, com 30 sessões, perguntas de até 120 segundos, implementação de até 600 segundos, prazo global de 90 minutos e uma correção por item. Esses limites são operacionais: invocações internas do provedor não contam como novas sessões do runner; não há teto monetário estimado. Streams somados são limitados a 8 MiB por processo e o cancelamento dá 2 segundos antes do encerramento forçado.

Cada sessão tem home/configuração privados. Os adapters usam [eventos JSONL do Codex](https://learn.chatgpt.com/docs/non-interactive-mode) e [mensagens completas do Cursor](https://cursor.com/docs/cli/reference/output-format), sem extrair respostas de prosa. Modelo solicitado e observado são registrados separadamente; revisão, tokens e custos sem evidência ficam explicitamente indisponíveis.

A autenticação é explícita por configuração: `authentication: "local-login"` copia apenas `~/.codex/auth.json` ou `~/.config/cursor/auth.json` para o home temporário, com permissões privadas e remoção ao terminar; não copia configurações nem altera o login original. `authentication: "api-key"` (também o padrão quando omitido) exige `CODEX_API_KEY` ou `CURSOR_API_KEY` externo. Não há fallback entre modos. A referência usa os logins locais, conforme aprovado nesta sessão; credenciais nunca entram no manifesto.

Use adapters nativos somente com fonte, skills, packets e datasets confiáveis. Além de `--real`, o CLI exige `--trusted-source`; chamadas a `runEvaluation` exigem `trustedSource: true`. Sem reconhecimento explícito, rejeita antes de preparar saída, autenticação ou processos. Isso reconhece uma fronteira de confiança, sem detectar prompt injection: as ferramentas do CLI compartilham suas credenciais e a rede do host, incluindo serviços locais. Saneamento protege evidências persistidas, sem impedir exfiltração ao vivo. Verificadores independentes continuam sem credenciais/rede. Separar autenticação e ferramentas exigiria outro desenho de adapter/broker e fica fora deste runner inicial.

Leituras pós-processo de JUnit e metadados rejeitam links, arquivos não regulares e paths externos. JUnit é limitado a 8 MiB; arquivos de sessão Codex a 1 MiB, com varredura limitada a 64 entradas e 8 MiB agregados. Metadados de sessão ausentes/inseguros/excessivos ficam indisponíveis, sem inferir o modelo observado do solicitado.

A auditoria limita árvores a 1024 entradas/4 MiB, arquivos a 256 KiB e patches a 8 MiB, rejeitando excessos antes de reter conteúdo. Os oráculos não são fornecidos ao agente antes da implementação; o código executado ainda pode observar seu ambiente/caminho de teste. O benchmark mede os casos executados, sem garantir resistência a um solver que identifica a avaliação e muda seu comportamento.

A saída contém `report.json` (schema 1, resultados e métricas), `report.md` derivado desse JSON e `artifact-manifest.json` com SHA-256 dos bytes preservados. O manifest não inclui o próprio hash. Acurácia, cobertura, conclusão inicial/final e concordância informam denominadores; κ usa correção binária e fica indisponível quando degenerado. Hashes ainda não coletados por cancelamento/preflight são `null`, com motivo no registro; hashes de tentativas despachadas nunca são substituídos. Logs são saneados antes de persistir e homes/dependências não são publicados.

Exits: `0` para avaliação concluída, inclusive erros do agente; `1` para infraestrutura, orçamento ou SIGTERM; `2` para argumentos/manifesto/opt-in inválidos; `130` para SIGINT. Falha antes de preparar a origem preserva um diagnóstico `run-failure.json` quando a saída já foi reservada, com métricas indisponíveis. Especificação e plano: [Plano 6](docs/superpowers/specs/2026-10-08-v0-06-agent-evals-design.md).

## Local CI in a container

`bun run ci:docker` runs the `ci` job gate, or any command, in a Linux image with the CI's Bun (1.4.4) and the ub-mode tools (`crapper`, `dryer`, `mutator`, pinned by SHA in [`docker/ci.Dockerfile`](docker/ci.Dockerfile)). It needs only Docker.

```bash
bun run ci:docker                          # typecheck, lint, tests, verify 0001, build, test:package, compile --check, skills:install --check
bun run ci:docker -- bun test src/cli      # any command, run in /work
bun run ci:docker -- bun test -t 'parse args'  # each word is quoted for the shell
bun run ci:docker -- crapper --help
bun run ci:docker -- 'dryer . | head -20'  # quote pipes and redirects
bun run ci:docker --head                   # snapshot HEAD instead of the working tree
bun run ci:docker --build                  # rebuild the image
```

- The snapshot is the working tree with uncommitted and untracked (not ignored) files, line endings normalised to LF, taken through a temporary git index, so yours is untouched. It is unpacked into a throwaway container, committed there (the tests need a git repo) and installed with `bun install --frozen-lockfile`; the host `node_modules` is never used. Nothing is written back except under `.tmp/ci-docker`, mounted as `/out` (for example `crapper ... > /out/crapper.txt`); on Linux and macOS hosts it is handed back to your user when the container ends. Paths ignored by git (`.claude/worktrees/`, `.metrics/`, `target/`, `coverage/`) are not in the snapshot.
- With several words after `--`, each one is quoted for the shell, so `-- bun test -t 'parse args'` keeps `parse args` as one argument. A single word is passed raw, so quote the whole command to use pipes and redirects (`-- 'dryer . | head -20'`).
- The image is tagged with a hash of the Dockerfile and built on first use. The Bun download cache lives in the `agentic-ddd-bun-cache` volume.
- The default gate is read from the `ci` job of `.github/workflows/ci.yml` when it runs (the steps after `bun install`, with each step's `env` exported; `${{ runner.temp }}` becomes `/tmp` and any other `${{ }}` expression is refused). The exit code is the container's. Ctrl+C stops the container (`--init`, plus a `docker kill` on SIGINT/SIGTERM).
- Limits: `CI_DOCKER_CPUS` (default `4`, or fewer when the host has fewer CPUs) and `CI_DOCKER_MEMORY` (default `8g`). On Windows, Docker Desktop runs containers inside the WSL2 VM, so they cannot exceed what that VM has (`.wslconfig`).
- Not covered: the `evals` job (it needs bubblewrap with a uid map) and `ci-windows`.

## Estrutura

| Caminho           | Conteúdo                                                                               |
| ----------------- | -------------------------------------------------------------------------------------- |
| `src/core`        | building blocks DDD (`AggregateRoot`, `DomainEvent`, `DomainError`, `notImplemented`…) |
| `src/decorators`  | decorators autodeclarativos e o registry                                               |
| `src/compiler`    | IR, validação, renderers, escrita/verificação                                          |
| `src/contracts`   | projeção canônica de declarações e hash compartilhados pelo compiler/runtime           |
| `src/runtime`     | ports, registro de operators, loop, aprovação, eventos e traces                        |
| `src/nestjs`      | `AgenticModule.forRoot/forFeature` e tokens de DI                                      |
| `src/elysia`      | plugin `agentic()` e rotas de use-case tipadas para o Eden                             |
| `src/testing`     | `covers()`, `createTestContext()`, `FakeLlm`, `FakeApproval` e bus in-memory           |
| `src/cli`         | `agentic-ddd compile`, `ir`, `spec`, `status`, `next`, `packet` e `verify`             |
| `examples/orders` | domínio de exemplo                                                                     |

## Roadmap

- **v0** (implementado, ver [`docs/superpowers/plans`](docs/superpowers/plans/2026-10-06-v0-00-index.md)): compilador de documentação → lock, changes e `verify` → estado do projeto e coordenação de agentes → runtime do operator e integração Nest.
- **v0.1.0**: primeira release da base acima.
- **v0.3.0**: skill e tutorial isolado, runner com Codex/Cursor, dataset ampliado, regressões contra falso done e campanhas com agregação offline.
- **v0.4.0**: biblioteca ESM modular com exports públicos, CLI instalável e tarball validado em consumidor externo.
- **v0.5.0**: modelo tático do domínio (value objects, relações entre agregados, ports, adapters e gates T1 a T3), regras do time, servidor MCP local e tutorial `matriculas` com braço de controle pré-registrado.
- **v0.6.0**: primeira publicação no npm, como `agentic-ddd`. Mensagens e texto gerado em inglês com códigos de erro estáveis, Domain MCP por HTTP com OAuth e acesso por módulo, `propose_change` e `agentic apply` com bundle compilado, adaptador Elysia e suporte nativo a Windows.
- **v0.7.0**: robustez. O runtime passa a expor o erro de um run que falha, valida o payload dos eventos, não perde `publish` sem `await`, dá `ctx.signal` ao use-case e aceita um prazo para use-case fora de operator (504 nas rotas Elysia). O compilador aguenta checkout com CRLF ou BOM, falha antes de sobrescrever um `AGENTS.md` ilegível e não apaga as skills antes de regravá-las. O `agentic apply` roda o código do bundle que aplica: só aplique bundle de origem confiável ([ADR-0007](docs/adr/ADR-0007.md), D15).
- **v0.8.0**: linguagem de negócio. O domínio pode ser escrito em texto (`.agentic`, em português ou inglês), com o comando `spec`, o `generate` que escreve os decorators e esqueletos a partir do texto, o `compile --draft-change` que transforma a mudança do texto em proposta com critérios de aceite, e o `propose_change` do Domain MCP aceitando `text`. Também sai o Runtime MCP para aplicações Nest (`AgenticHttpModule`), a correção da saída cortada do CLI em pipe (#219) e as correções de #174 a #179. Mudanças que quebram: `propose_change` com `delta` JSON é recusado em módulo com `text`, e `verify` passa a exigir teste para o `uses` e o `emits` que uma proposta acrescenta ([ADR-0009](docs/adr/ADR-0009.md) a [ADR-0014](docs/adr/ADR-0014.md)).
- **v0.8.1**: correções. O comando do `verify` que estoura o prazo morre com os descendentes (#205), o `generate` escreve o import do objeto de valor usado só num schema e devolve o import que sumiu de um arquivo atualizado (#270), quatro testes lentos do `ci-windows` ganham tempo limite explícito (#231), e o README e a skill `agentic-ddd` dizem o que o framework não descreve e onde mora cada artefato (#277, #279).
- **v0.8.2**: correção. Um processo que ignora `SIGHUP`, `SIGINT` ou `SIGTERM` (como sob `nohup`) volta a seguir rodando quando o sinal chega enquanto o `verify` ou o bundle roda um comando (#287).
- **Foco atual**: medir se o modelo tático e o framework melhoram o aceite dos agentes, com o ciclo 22 (C0 contra F, pré-registrado e ainda sem execução real; [ADR-0006](docs/adr/ADR-0006.md), D10). O épico #26 está encerrado ([ADR-0003](docs/adr/ADR-0003.md)). O adapter real de LlmPort (#7) e a demonstração CLI com aprovação (#8) estão **em pausa** ([ADR-0004](docs/adr/ADR-0004.md)).
- **Linguagem de negócio** (etapas 1 a 6 entregues): escrever o domínio em texto, em português ou inglês, e transformá-lo em spec. Veja o [ADR-0009](docs/adr/ADR-0009.md), o [ADR-0010](docs/adr/ADR-0010.md), o [ADR-0011](docs/adr/ADR-0011.md), o [ADR-0012](docs/adr/ADR-0012.md), o [ADR-0013](docs/adr/ADR-0013.md), o [ADR-0014](docs/adr/ADR-0014.md) e o épico [#212](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/212).
- **Backlog**: `reactsTo`, contratos gerados e propostas paralelas. Veja [issues, dependências e critérios de aceite](docs/ROADMAP.md).

Design: [`docs/superpowers/specs/2026-10-06-agentic-ddd-v0-design.md`](docs/superpowers/specs/2026-10-06-agentic-ddd-v0-design.md) · Decisões: [`docs/adr/ADR-0001.md`](docs/adr/ADR-0001.md)

## Licença

[MIT](LICENSE)
