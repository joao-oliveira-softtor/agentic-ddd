# Roadmap público

## v0.1.0 — Base implementada

Primeira release GitHub dos quatro planos do marco interno v0: compilador, changes/verificação, coordenação e runtime/Nest. Veja [release](releases/0.1.0.md), [changelog](../CHANGELOG.md) e [índice dos planos](superpowers/plans/2026-10-06-v0-00-index.md).

A spec histórica chamou as extensões futuras de v0.1. Para evitar confusão com a primeira release pública v0.1.0, os próximos trabalhos passam a ser acompanhados pelas versões e milestones desta página, sem reescrever o histórico de decisões.

## Frente de validação com agentes reais

[Milestone](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/milestone/1). Objetivo: desenvolver e operar um domínio com agentes reais, medindo resultados contra os contratos do framework. As issues são propostas a refinar; cada implementação exige spec/plano sobre o código real. Não há prazo prometido.

| Plano                                                   | Issue                                                                                   | Dependência |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------- |
| Plano 5 — Skill do framework e agentes gerente/executor | [#5](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/5) | Base v0.1.0 |
| Plano 6 — Runner de avaliações com agentes reais        | [#6](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/6) | #5          |
| Plano 7 — Primeiro adapter real de LlmPort              | [#7](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/7) | Base v0.1.0 |
| Plano 8 — Demonstração CLI com LLM real e aprovação     | [#8](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/8) | #7          |

O Plano 5 tem [spec](superpowers/specs/2026-10-08-v0-05-agent-skills-design.md) e [plano de execução](superpowers/plans/2026-10-08-v0-05-agent-skills.md) versionados. O Plano 6 tem [spec](superpowers/specs/2026-10-08-v0-06-agent-evals-design.md), [plano](superpowers/plans/2026-10-08-v0-06-agent-evals.md) e [referência real com limitações de orçamento e protocolo](superpowers/validation/2026-10-09-plan6.md); sua implementação é integrada pela [PR #16](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/pull/16). Os Planos 7–8 formam outra frente: primeiro o adapter, depois a experiência de operação por CLI. O Plano 7 esteve em pausa durante o épico #26 ([ADR-0004](adr/ADR-0004.md)); com o épico encerrado, fica para mais tarde (ver Ordem das próximas frentes), dependendo da decisão de provider no ADR-0004.

## Ciclo de avaliações #17–#20

Sequência: #17 → #18 e #19 → #20; retomar Planos 7–8 após as campanhas. [Registro e critérios](superpowers/validation/2026-10-10-evals-cycle.md).

| Issue | Entrega | Estado |
| --- | --- | --- |
| [#17](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/17) | Dois manifestos de certificação, SHA fixo, 15 sessões/45 min cada | Certificada: ambos 5/5 packets e verify done; [evidências](superpowers/validation/2026-10-10-evals-17/real/README.md) |
| [#18](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/18) | Dataset adicional com 20 casos e julgamento offline estrito | Concluída; incluída na v0.3.0 |
| [#19](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/19) | 25 regressões no percurso completo e oráculos com múltiplos valores | Concluída; incluída na v0.3.0 |
| [#20](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/20) | Agregador offline e seis posições de campanha | Seis runs e agregado reproduzível; [evidências](superpowers/validation/2026-10-10-evals-20/real/README.md) |

O ciclo preserva o dataset original e a referência real anterior. Manifestos de campanha usam 25 perguntas e cinco packets por run. O orçamento de 35 sessões/45 min por run foi autorizado separadamente. Seis runs consumiram 184 sessões/76,8 minutos: Codex 3/3 e Cursor 2/3 certificações, com o resultado parcial preservado. Novas inferências exigem orçamento próprio.

## v0.3.0 — Avaliações certificadas e ampliadas

[Release](releases/0.3.0.md): Planos 5–6 e ciclo #17–#20, preservando framework público, orders e referências históricas. #17 certificou ambos os agentes; #18/#19 ampliaram compreensão e regressões; #20 registrou seis runs e comparação descritiva. Os Planos 7–8 permanecem próximos trabalhos.

## v0.4.0 — Distribuição por tarball

[Release](releases/0.4.0.md), [PR #21](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/pull/21) e [#13](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/13): exports públicos, CLI instalável, biblioteca/declarações/maps e smoke do tarball real em consumidor externo. Tarball disponível no GitHub; publicação no registro npm segue bloqueada até definir nome e permissões. Planos 7–8 permanecem próximos trabalhos.

## v0.5.0 — Modelo tático, regras do time e MCP local

[Release](releases/0.5.0.md) e [changelog](../CHANGELOG.md). Entrega o modelo tático da [ADR-0006](adr/ADR-0006.md), no épico [#90](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/90):

| Issue                                                                                     | Entrega                                                             |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [#81](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/81) | Saída inalterada para quem não usa elemento tático                  |
| [#82](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/82) | `@AgentValueObject` como item de domínio                            |
| [#83](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/83) | `contains` e `references` entre agregados, com raiz derivada        |
| [#84](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/84) | `@Invariant` em use-case                                            |
| [#85](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/85) | `@AgentPort` em classe abstrata                                     |
| [#86](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/86) | `@AgentAdapter`, camada `infrastructure` e gate de escopo de classe |
| [#87](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/87) | Gates T1 a T3 no `verify --item`                                    |
| [#88](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/88) | Braço de controle do ciclo 22 e tutorial `matriculas`               |

Também saem nesta versão: regras do time (#66), layout configurável (#67) e servidor MCP local (#68), com a pesquisa #65 e o [ADR-0005](adr/ADR-0005.md); o runtime dos operators recusa evento fora de `emits` (#63, mudança de compatibilidade); e a frente de orquestração do épico #26, que está encerrada.

A #69 (servidor MCP remoto) e o épico #70 não entram nesta versão e seguem abertos. O ciclo 22 está pré-registrado e ainda não foi executado.

## v0.6.0 — Publicação no npm e Domain MCP como porta de entrada

[Release](releases/0.6.0.md) e [changelog](../CHANGELOG.md). Primeira publicação no npm, como `agentic-ddd`. Entrega as fases 0 a 3 da [ADR-0007](adr/ADR-0007.md) (épicos #105 e #107): mensagens e texto gerado em inglês com códigos de erro (#109 a #111), Domain MCP por HTTP com OAuth, acesso por módulo e lock publicado (#112 a #114), skill autoral pelo MCP (#116) e o caminho de Delta a pull request (#117 a #122, #144). Também saem o adaptador Elysia ([ADR-0008](adr/ADR-0008.md)), o suporte nativo a Windows (#128) e as correções da auditoria #156 a #159. A fase 4 (Runtime MCP, #123 e #124) e os achados #160 a #176 seguem abertos.

## v0.7.0 — Robustez do runtime, do compilador e do Domain MCP

[Release](releases/0.7.0.md) e [changelog](../CHANGELOG.md). Entrega 18 issues da auditoria da 0.6.0 e das revisões seguintes: runtime (#160 a #164, #183, #184, #186), compilador e skills (#167 a #170, #173, #178), Domain MCP (#165, #166) e CI (#171, #172). Há mudanças de comportamento e duas quebras de contrato (`UseCaseContext.signal` obrigatório e, no MCP, token sem `domain:read` recusado pelas tools de domínio), listadas na nota da release. O Runtime MCP (#123 e #124) passa para a versão seguinte, e os achados #174 a #177, #179 e #187 seguem abertos.

## v0.8.0 — Linguagem de negócio e Runtime MCP

[Release](releases/0.8.0.md) e [changelog](../CHANGELOG.md). Entrega as etapas 1 a 6 do épico [#212](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/212) ([ADR-0009](adr/ADR-0009.md) a [ADR-0014](adr/ADR-0014.md)), o Runtime MCP para Nest (#123 e #124) e os achados #174 a #177 e #179. Os limites conhecidos estão na issue [#280](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/280).

## v0.8.1 — Correções

[Release](releases/0.8.1.md) e [changelog](../CHANGELOG.md). Corrige o comando que estoura o prazo e deixava descendentes ([#205](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/205)), os imports de objeto de valor no `generate` (requisitos 1, 2 e 4 de [#270](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/270)) e quatro testes lentos do `ci-windows` ([#231](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/231)), e documenta o que o framework não descreve e onde mora cada artefato ([#277](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/277) e o item 1 de [#279](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/279)). Seguem abertos: a formatação da saída do `generate` (#270), o `--out` do `spec` (#279), [#283](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/283) e [#287](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/287).

## v0.8.2 — Correção

[Release](releases/0.8.2.md) e [changelog](../CHANGELOG.md). Corrige o processo que ignora `SIGHUP`, `SIGINT` ou `SIGTERM` (como sob `nohup`) e passava a morrer por esse sinal com um comando do `verify` ou do bundle rodando ([#287](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/287)). Medido só no Linux; o macOS não foi medido.

## v0.9.0 — Provar

[Release](releases/0.9.0.md) e [changelog](../CHANGELOG.md). Entrega o aviso do `verify <NNNN>` quando nenhum teste de uma regra falha com o corpo dela removido ([#274](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/274), [ADR-0016](adr/ADR-0016.md)), o `AbortSignal` no `LlmPort` ([#208](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/208)), as ferramentas por caso de uso (abaixo) e duas medições com modelos reais: no [ciclo 23](superpowers/validation/2026-12-22-cycle-23/RESULT.md) a leitura foi `no-change` (Haiku com o pacote compilado: 0 de 8 itens aceitos; a falta de dados no pacote é a [#351](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/351), para depois da 0.9.0) e no [ciclo 24](superpowers/validation/2026-12-22-cycle-24/RESULT.md) foi `implements`, item a item, com os vizinhos prontos, num projeto pequeno com três contextos. Os limites conhecidos estão nas [notas](releases/0.9.0.md).

### Operator como caixa de ferramentas

Frente [#294](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/294) ([#295](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/295) e [#296](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/296)). Com `useCaseTools: true` em `AgenticHttpModule.forRoot`, o Runtime MCP lista uma ferramenta `<operator>__<use_case>` por caso de uso, ao lado da ferramenta que recebe mensagem, que não muda ([ADR-0015](adr/ADR-0015.md)). O modelo do chat escolhe o caso de uso; a aplicação confere a permissão do token por operator, a lista de operators permitidos, a aprovação e o prazo `timeoutMs` de cada chamada. `bun run orders:mcp` serve o Runtime MCP de `examples/orders` em loopback, com um emissor de token local que só existe enquanto o script roda ([demo](mcp-remote-demo.md#orders-over-the-runtime-mcp-ordersmcp)).

Prova do chat na `main` em 2026-12-10: o Claude Code criou e confirmou um pedido pelas ferramentas por caso de uso, e o cancelamento foi recusado pela porta de aprovação padrão. A prova não mostra um login real, só que o servidor aceita o token com a permissão e recusa o que não a tem.

## Frente encerrada — Orquestração de agentes por camada e modelo

Épico [#26](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/26) (sub-issues #27–#39). Objetivo: reduzir tokens e custo com briefs determinísticos por tarefa e distribuição do trabalho por camada entre Haiku, Sonnet e Opus. [Spec](superpowers/specs/2026-10-12-orquestracao-agentes-por-modelo.md), [ADR-0003](adr/ADR-0003.md), [plano](superpowers/plans/2026-10-13-orquestracao-agentes-por-modelo.md) e [pesquisa](research/2026-10-12-orquestracao-agentes-por-modelo/relatorio.md). **Entregue:** `packet --static`, gerador de briefs, executor de domínio isolado, gates de fronteira, papel de revisor, adapter Claude no harness, driver de orquestração com escalação, benchmark de revisão e a medição de custo de sessão (`evals:session-cost`). **Resultado:** o piloto cycle-21 ([#36](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/36), [resultado](superpowers/validation/2026-10-22-cycle-21/RESULTADO.md)) classificou S: Sonnet medium sozinho aceitou tanto quanto o roteamento, com custo um pouco menor. O padrão é o modelo `inherit` com brief e gates; o roteamento fica como experimento; #33 e #38 não serão feitas.

## Frente proposta — Regras do time e conhecimento do domínio para agentes

Épico [#70](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/70), inspirado no Laravel Boost. Objetivo: o código gerado por agentes segue o padrão do time (não um padrão fixo do framework) e as regras de negócio compiladas ficam consultáveis por agentes locais e externos.

| Issue | Entrega | Dependência |
| --- | --- | --- |
| [#65](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/65) | Pesquisa do Laravel Boost, ADR e plano de medição | — |
| [#66](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/66) | Regras do time compostas com as do framework | #65 |
| [#67](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/67) | Layout e convenções de camada configuráveis | #65 |
| [#68](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/68) | Servidor MCP local (stdio), somente leitura | #65 |
| [#69](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/69) | Servidor MCP remoto (HTTP + autenticação) | #65, #68 |

A linha de base do critério de sucesso é o A0 do piloto cycle-21 (Sonnet medium, 10 de 10 aceitos). A #69 foi substituída pela fase 1 do épico #105.

## Frente atual — MCP como ponto de entrada do domínio (v0.6)

Épico [#105](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/105), decidido no [ADR-0007](adr/ADR-0007.md). O MCP vira a porta única do domínio para clientes leigos, desenvolvedores e sistemas externos: consulta, skill de autoria, propostas compiladas em pacote (camada neutra, de qualquer linguagem, e alvo `nestjs-ts`) e operators como tools. Substitui a #69 e a #11.

| Fase | Tickets | Entrega |
| --- | --- | --- |
| 0 | #109, #110, #111 | Texto gerado, briefs, `ROLE_CORES`, skill autoral e mensagens em inglês (mudança de compatibilidade) |
| 1 | #112, #113, #114 | MCP de domínio remoto com resource server OAuth 2.1 e escopos por capacidade e módulo |
| 2 | #115, #116 | Pesquisa de suporte dos clientes; skill de autoria pelo MCP |
| 3 | #117–#122 | Delta, pacote compilado, camada neutra, `agentic apply`, `ChangeSink` e medição pré-registrada |
| 4 | #123, #124 | MCP de runtime com operators como tools |

À parte: [#106](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/106) (implementador sem supervisão), [#107](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/107) (migração do repositório para inglês) e [#108](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/108) (protocolo de verificação neutro).

## Frente proposta — Linguagem de negócio

Épico [#212](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/212), decidido no [ADR-0009](adr/ADR-0009.md). Objetivo: escrever o domínio em texto, em português ou inglês, e fazer desse texto a fonte do que hoje vem dos decorators.

| Etapa | Issue                                                                                       | Entrega pretendida                                                                                                                                                                                                                | Depende de |
| ----- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 1     | [#213](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/213) | Texto vira spec: parser, validação, comando `spec`, prova com `orders`, ADR                                                                                                                                                       | —          |
| 2     | [#214](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/214) | Vocabulário completo: casos de uso, ports, operators, relações; nomes de tipo e mensagens na língua do negócio                                                                                                                    | 1          |
| 3     | [#215](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/215) | Grafo, ondas, pacotes e briefs a partir do texto. A IR já vem do texto desde a etapa 2 ([ADR-0010](adr/ADR-0010.md))                                                                                                              | 2          |
| 4     | [#216](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/216) | Decorators e esqueletos gerados a partir do texto, com trava no CI contra divergência; a D11 deixa de valer. Exige resolver remover e renomear                                                                                    | 3          |
| 5     | [#217](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/217) | Diferença entre duas versões do texto vira proposta de mudança                                                                                                                                                                    | 4          |
| 6     | [#218](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/218) | Servidor MCP aceita o texto no lugar do JSON; suporte de editor se a medição pedir                                                                                                                                                | 3          |

As etapas 1 a 6 estão entregues (a 2 no [ADR-0010](adr/ADR-0010.md), a 3 no [ADR-0011](adr/ADR-0011.md), a 4 no [ADR-0012](adr/ADR-0012.md), a 5 no [ADR-0014](adr/ADR-0014.md), a 6 no [ADR-0013](adr/ADR-0013.md)). Num módulo sem `text`, os decorators continuam sendo a fonte da verdade. Suporte de editor não foi feito: nenhuma medição o pediu ainda (ADR-0013 D8 diz qual pediria).

## Ordem das próximas frentes

A régua, decidida em 2026-12-09, é provar antes de ampliar.

1. **Feito na 0.9.0.** Medir se um modelo barato (Haiku) implementa a partir das specs ([#207](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/207)): com o pacote compilado de um contexto, 0 de 8 itens aceitos (`no-change`, [ciclo 23](superpowers/validation/2026-12-22-cycle-23/RESULT.md)); item a item num projeto com três contextos, com os vizinhos prontos, `implements` ([ciclo 24](superpowers/validation/2026-12-22-cycle-24/RESULT.md)).
2. **Feito na 0.9.0, como aviso.** `verify` conferir que o teste checa a regra, e não só que a declara ([#274](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/274)): o `verify <NNNN>` avisa sem mudar o status; transformar em gate é a [#317](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/317).
3. **Feito na 0.9.0.** Concluir a PR [#211](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/211): o `LlmPort` recebe o `AbortSignal` do prazo do run.

Depois: ligar contextos e pôr o grafo no pacote, e medir de novo para ver o que o grafo acrescenta; as falhas da linguagem; o operator como skill e como agente. Mais tarde: o operator com LLM próprio (os Planos 7 e 8, [#7](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/7) e [#8](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/8), e [#10](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/10)), que deixam de ser a próxima frente.

## Backlog — Extensões e distribuição

[Milestone](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/milestone/2). Sem versão ou prazo comprometidos.

- [#9 — Gerar testes de contrato das máquinas de estado](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/9)
- [#10 — Operators reativos a eventos com fila e proteção contra cascata](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/10)
- [#12 — Suportar múltiplas propostas abertas sem reconciliar ambiguamente](https://github.com/joao-oliveira-softtor/nestjs-agentic-ddd-architecture/issues/12)

## Critério para iniciar um plano

- Refinar objetivo, escopo, critérios de aceite e dependências da issue.
- Conferir as interfaces e garantias atuais; preservar fronteiras, hashes e ausência de evidência para done.
- Versionar spec e plano; declarações de negócio novas exigem proposal antes do código.
- Executar com testes e validações apropriadas e registrar decisões/progresso.

O canal HTTP exige revisão explícita do gate que hoje proíbe qualquer @Controller. `reactsTo` exige fila, evitando publicação reentrante. Essas decisões fazem parte das respectivas issues, não de alterações implícitas nesta release.
