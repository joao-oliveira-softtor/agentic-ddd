# `verify` confere que o teste exercita a regra (#274)

> **Revisão de 14/12/2026 (decisão do dono):** a conferência virou **aviso** no `verify <NNNN>`; o `verify --item` não muda na 0.9.0, e o gate foi adiado para a #317. Onde este documento diz "falha", "reprova" ou "gate", vale a ADR-0016 revisada: o status do `verify` nunca muda por causa da conferência, só um teste que cobre a regra e falha de fato com o corpo esvaziado deixa a regra sem aviso, e há um orçamento total de 10 s. A medição e as abordagens abaixo continuam valendo como histórico.

Status: proposta de 2026-12-13, decidida pelo gestor da fatia (o agente que conduz a #274) sem esperar a leitura do dono, porque o dono pediu decisões autônomas em 2026-12-11. O dono ratifica ao ler o comentário "Decisões para revisão" da [#274](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/274); a [ADR-0016](../../adr/ADR-0016.md) está Accepted (decisão do dono, 14/12/2026). Issues: #307 (mãe, 0.9.0), #274 (esta fatia). Plano: [2026-12-13-verify-exercita-regra.md](../plans/2026-12-13-verify-exercita-regra.md).

## Termos

- **G3, G4:** gates de `verify <NNNN>` para critérios e regras da proposta; **I4:** gate de obrigações de `verify --item`. Definições em `2026-10-06-agentic-ddd-v0-design.md`, §8.2 e §8.3.
- **`covers([...ids], título)`:** helper de `@agentic-ddd/testing` que põe `[covers: a, b]` no título do teste. O `verify` roda `bun test` com reporter JUnit e `parseJUnit` (`src/compiler/verify/test-run.ts`) devolve cada caso com `name`, `file` (relativo à raiz, como o Bun grava), `line`, `status` e `covers`.
- **IR:** a descrição do domínio que o compilador extrai dos decorators (`@AgentEntity`, `@AgentMethod`, `@AgentUseCase`, `@Invariant`...). Cada elemento tem `source` = `arquivo:linha` do decorator.
- **Regra:** id do delta com um dos prefixos de `RULE_PREFIXES` em `src/compiler/verify/gates.ts`: `invariant:`, `method:`, `usecase:`, `operator:`, `valueobject:`.
- **Mutante:** o projeto com o corpo do código de uma regra trocado por `{}`, só em memória.
- **`ci-windows`:** o job do CI que roda o gate no Windows.

## Objetivo e porquê

Hoje `verify <NNNN>` devolve `done` quando cada regra do delta e cada critério têm um teste que a **declara** com `covers` e passa (G3, G4), e `verify --item` faz o mesmo com as obrigações do item (I4). A #274: "A test with the right `covers` and a weak or empty assertion passes G3 and G4. So `done` certifies declared coverage, not behaviour." e "An executor (human or model) under pressure can satisfy `verify` without implementing the rule." A issue deixa em aberto: "Whether this becomes a gate (for example, a mutation check limited to the touched items), a warning, or only a documented limit. Related: #9".

Esta spec decide: vira **gate**, por uma mutação só por regra, e diz o limite do que ele prova.

## Requisitos (com a origem)

| # | Requisito | Origem |
|---|---|---|
| R1 | `done` deixa de aceitar uma regra em que **nenhum** teste com o `covers` dela depende do código dela | #274, "The limit" e "Why it matters" (citados acima) |
| R2 | Escolha entre gate, aviso e limite documentado, registrada com a justificativa medida | #274, "Not decided"; pedido do coordenador da #307 (medir antes de escolher gate) |
| R3 | Roda com o que o pacote já entrega (Bun), sem ferramenta externa | restrição do coordenador da #307 |
| R4 | Custo de tempo medido no `examples/orders` (`verify 0001` e `verify --item`) e posto nesta spec e na ADR | restrição do coordenador da #307 |
| R5 | Marcado "Breaking" no CHANGELOG se o resultado de `verify` muda para projetos existentes | plano de versões da 0.9.0 (a #274 é a quebra da 0.9.0) |

Fora desta entrega: gerar testes de contrato das máquinas de estado (#9, complementar e com issue própria); conferir critérios de aceite (`criterion:`) por mutação (ver "Limites"); qualquer mudança em `evals/campaigns/` ou na medição do ciclo 23 (#207).

## Medição

2026-12-13, Linux (WSL2), Bun 1.4.5, árvore de `origin/main` = `b151e49` (a `main` publicada naquele dia), sem alteração versionada. Tempo de parede em segundos, cada comando rodado sozinho sob uma trava de arquivo (`flock`); a espera na trava não entra. Outro agente usava a máquina entre as medições.

| Caminho | Hoje (2 rodadas) | Extra do gate |
|---|---|---|
| `bun run agentic verify 0001` (repo inteiro) | 287,4 e 284,5 | medido: 8 mutantes, 0,314 e 0,305 (cerca de 0,1%) |
| `bun run agentic verify --item method:Order.cancel --spec-hash <hash>` | 63,2 e 70,9 | medido: 2 mutantes, 0,079 e 0,075 |
| `bun run agentic verify --item entity:Order --spec-hash <hash>` | 58,3 e 67,5 | medido: 3 mutantes, 0,116 e 0,108 |
| `bun test src/cli/declaration-first.test.ts` | 50,4 e 51,7 | estimado, não medido: cerca de 1 (11 chamadas verdes de `verify` aninhado, até 3 mutantes cada, a cerca de 0,04 cada) |
| `bun test src/cli/coordination.test.ts` | 6,6 e 6,7 | não medido; só roda mutante onde o verify aninhado termina com tudo coberto |
| `bun test src/cli/verify.test.ts` | 18,6 e 20,7 | não medido; idem |

Como o extra foi medido: um protótipo descartável (mesmo mecanismo do "Desenho") rodou, para cada regra do delta de 0001, `bun test --preload=<plugin> --reporter=junit --reporter-outfile=<x> <arquivos dos casos que cobrem a regra>`, com os arquivos tirados do JUnit de uma rodada da suíte de `verify.test`. Um mutante em `./examples/orders/test/order.test.ts` custou 0,0372 de mediana em 10 rodadas (0,0325 sem o preload).

Resultado no delta de 0001 (9 ids de regra): 8 mutantes mortos, 0 sobreviventes, 0 não aplicados, 1 sem alvo (`operator:order-operator`, classe sem corpo). O `verify 0001` deste repositório continua `done`.

Conferências do Bun 1.4.5 feitas na mesma medição: um `--preload=` na linha de comando soma ao `[test] preload` do `bunfig.toml`; o filtro do `onLoad` casa com import por alias de `paths` do `tsconfig`, porque vê o caminho absoluto resolvido; o atributo `assertions` do JUnit conta `expect` em função auxiliar e dá 0 sem `expect`.

O Windows não foi medido: lá cada processo custa mais (#289), e a conta é um processo por regra conferida.

## Abordagens consideradas

1. **Gate por mutação extrema limitada às regras tocadas (escolhida).** Para cada regra do delta (G4) ou obrigação de regra do item (I4) cujos testes já passaram, o `verify` esvazia em memória o corpo do código da regra e roda de novo só os arquivos dos testes que a cobrem. Se todos esses testes continuam passando, nenhum deles depende do código da regra: falha. Uma mutação por regra, não uma por linha, porque o objetivo é achar o teste que não exercita nada ("pseudo-testado"), não medir a qualidade da asserção. Custo medido: cerca de 0,1% do `verify 0001`.
2. **Aviso.** A mesma conferência como aviso do G4, sem mudar o status. Não atende R1: um executor sob pressão ignora aviso, e `done` continuaria certificando só a declaração. O custo medido não dá motivo para rebaixar.
3. **Só limite documentado.** Custo zero e não atende R1. É o caminho de volta se o gate não tiver conserto no `ci-windows` (ver "Riscos").
4. **Contar asserções** (o atributo `assertions` do JUnit). Custo zero, mas só pega o teste vazio, não o fraco, e reprova teste válido que confere com `throw` próprio. Descartada.
5. **Mutação por linha** (como o `mutator` usado à mão neste repositório) limitada às linhas tocadas. Mede a qualidade da asserção, mas multiplica as rodadas pelo número de mutantes por linha e exige um gerador de mutantes dentro do pacote. Descartada pelo custo e pelo tamanho; a mutação extrema já atende R1.
6. **Gate desligável por configuração** (`verify.exercise: off`) ou ligado só no CI. Descartada: quem o gate vigia é o executor sob pressão (#274), e uma opção de desligar é o primeiro atalho dele. Quebra em 0.x vai em versão menor, marcada "Breaking" (regra de versionamento do projeto).
7. **Testes de contrato gerados das máquinas de estado (#9).** Complementar (prova transições, não as regras dos corpos), com escopo e issue próprios. Fora.

## Desenho

### O que é mutado, por id

O corpo é achado na AST do TypeScript a partir da classe dona: a classe é a que tem o decorator na linha do `source` do elemento dono (como `findDecoratedClass` em `src/compiler/ast.ts`), e o método é achado **pelo nome** dentro dela (a linha do `@Invariant` de um método não é a linha do `@AgentMethod`). O corpo, chaves incluídas, é trocado por `{}`.

| Id | Dono na IR | Alvo da mutação |
|---|---|---|
| `method:E.m` (estático ou não) | `ir.entities[E].methods[m]` | o corpo do método `m` da classe `E` |
| `usecase:n` | `ir.useCases[n]` | o corpo de `execute` da classe do use-case |
| `invariant:E/x` com `on` = método `m` | `ir.entities[E].invariants[x]` | o corpo de `m` |
| `invariant:E/x` com `on` nulo | idem | os corpos de todos os métodos de `E` na IR, juntos, num mutante só |
| `invariant:U/x` de um use-case | `ir.useCases[U].invariants[x]` | o corpo de `execute` de `U` |
| `operator:`, `valueobject:`, `invariant:` de value object | — | sem corpo por desenho: a conferência não roda, não há aviso e nada muda para esse id |
| método ou use-case que existe no IR mas cujo corpo não foi achado no código-fonte (nome calculado, classe ausente, método sem corpo) | — | corpo não achado: **falha** `verify.rule-body-not-found`, sem rodar mutante |

### Como o mutante roda

- O preload `src/compiler/verify/mutant-preload.ts`, que vai no pacote (`dist/compiler/verify/mutant-preload.js`), lê a variável de ambiente `AGENTIC_DDD_MUTANT` com o JSON `{"ranges":[{"file":"<absoluto>","start":<n>,"end":<n>}],"marker":"<absoluto>"}`, registra um plugin Bun cujo `onLoad` troca os intervalos por `{}` em memória e grava o arquivo `marker` quando troca. Nenhum arquivo do projeto é gravado. Ele compara caminhos normalizados, para casar também no Windows.
- Comando: o `verify.test` do projeto estreitado (por `scopedTestCommand`, que hoje está em `verify/item.ts`) aos arquivos dos casos que cobrem o id na rodada base, com `--preload=<caminho do preload>`. A lista de arquivos vem do JUnit dessa rodada, não da busca por texto de `testFilesFor`. A forma com `=` é obrigatória: com espaço, `scopedTestCommand` toma o caminho por valor de flag e roda a suíte inteira.
- O preload só chega ao processo de teste quando o `verify.test` é `bun test` direto (`command[1] === 'test'`). Com outro comando (`bun run test`, `npm test`) o mutante não roda e sai "sem suporte" (abaixo). Um `bun test` em que um caminho pode ser valor de flag (sem `=`) roda inteiro com o preload: mais lento, mesmo resultado.
- O plugin compara os caminhos reais (`realpath`) do alvo e do módulo carregado, para casar através de link simbólico e de nome curto do Windows.
- A rodada do mutante tem prazo próprio: 30 s mais 2 vezes o tempo de parede da rodada-base inteira (medido em `verify/index.ts` ao redor do `runTests`), limitado a `COMMAND_TIMEOUT_MS` (`src/compiler/verify/run-command.ts`). Os dois números (30 s e fator 2) são escolha do gerente, registrada na ADR-0016: um mutante roda, no máximo, a suíte-base inteira, na mesma máquina e logo depois dela; estourar o prazo conta como morto, então um prazo curto demais só deixa uma regra passar, nunca bloqueia um projeto. O tempo por caso do JUnit não serve: deixa de fora os hooks (um `beforeAll` de 35 s ganhava prazo de 30 s). Motivo, caso medido: esvaziar `isEmpty` em `while (!q.isEmpty()) q.pop()` cria um laço síncrono que o prazo por teste do Bun não interrompe, e com 10 min cada regra assim custaria 10 min; agora custa no máximo 30 s + 2 x a rodada-base (teto de 10 min). Só a rodada do mutante usa o prazo; a rodada-base não tem prazo e se comporta como na `main`. Estourar o prazo conta como morto, porque um corpo vazio que trava o teste mostra que o teste depende dele.

### Resultado de cada mutante

Avaliado nesta ordem:

| Resultado | Quando | Efeito |
|---|---|---|
| sem suporte | o `verify.test` não é `bun test` direto | **aviso** `verify.rule-exercise-unsupported` no G4 (ou no I4), sem mudar o status: é configuração do projeto, e a correção é usar `bun test` direto no `verify.test` |
| corpo não achado | o dono da regra existe no IR, mas o corpo que a implementa não foi achado no código-fonte (nome calculado, classe ausente, método sem corpo); o nome entre aspas é achado, porque o IR guarda `String(key)` | **falha** `verify.rule-body-not-found`, pelo mesmo critério de "mutante não aplicado": o autor pode corrigir, declarando o método com nome simples na classe decorada. operator, valueobject e entidade sem método não têm corpo por desenho e não geram resultado |
| não aplicado | o marcador não existe: nenhum teste que cobre a regra carregou o código dela no processo de teste (o teste não importa o código, só importa o tipo, ou o roda num subprocesso) | finding `verify.rule-mutant-not-applied`: falha. Tem correção: um teste que cobre a regra e carrega o código dela no processo de teste. Um aviso aqui deixaria passar o teste vazio que nem importa a regra, que é o caso da #274 |
| morto | algum caso que cobre o id não saiu `passed` no JUnit do mutante (falhou, foi pulado ou sumiu), ou a rodada morreu (JUnit ausente ou inválido, como no prazo estourado) ou o Bun acusou erro não tratado entre testes. Uma saída diferente de zero só por fora dos testes (limite de cobertura, um preload) não mata: a regra segue para "sobreviveu" | nada |
| sobreviveu | todos os casos que cobrem o id saíram `passed` | finding `verify.rule-not-exercised`: falha |

### Quando roda

- G4 (`verify <NNNN>`): para as mesmas regras que o G4 já confere (delta `added` + `modified` com um prefixo de regra), só quando a regra tem teste, todos os testes dela passaram e a rodada base não teve erro de coleta. Inclui propostas arquivadas: `done` significa o mesmo para toda proposta, e o custo medido não justifica exceção. Entregue pela PR A.
- I4 (`verify --item`): para as obrigações do item com prefixo de regra, nas mesmas condições. Entregue pela PR B, empilhada na A.
- Um mutante por vez, depois da rodada base.

## O que muda para quem já usa (Breaking)

Um projeto com uma regra em que nenhum teste com `covers` depende do corpo dela passa de `done` para `failed`, com a finding dizendo a regra e o que fazer. `verify` fica mais lento em um `bun test` por regra conferida. Não há opção para desligar (abordagem 6). As PRs A e B entram juntas na 0.9.0; não sai versão entre as duas.

## Riscos e mitigações

| Risco | Efeito | Mitigação |
|---|---|---|
| O filtro do plugin não casa no Windows (barras, letra do drive, nome curto) | todo mutante sai "não aplicado" e o `verify` falha no `ci-windows` | caminhos reais comparados no plugin; o código próprio torna o sintoma inequívoco; se não tiver conserto, nova ADR rebaixa o gate para a abordagem 3 |
| Tempo no Windows (#289) | o `verify 0001` do CI fica mais lento | um processo por regra, só com os arquivos que a cobrem; o `ci-windows` é a primeira medida |
| Teste instável falha por outro motivo durante o mutante | o mutante conta como morto: passa quando não devia | erro na direção leniente, nunca reprova à toa; documentado em "Limites" |
| O plugin carrega código do projeto | — | o `verify` já executa a suíte do projeto; o mutante executa o mesmo código, sem fronteira de confiança nova. A variável de ambiente é montada pelo próprio `verify` |
| Corpo vazio que trava o teste (laço que não termina) | o `verify` ficaria parado | prazo da rodada do mutante; estouro conta como morto |
| `{}` num método que devia devolver valor | nenhum: o Bun não confere tipos ao rodar o teste | — |

## Limites (vão para a ADR e para a doc)

- Prova que ao menos um teste **depende** do código da regra, não que ele **confere** a regra. Um teste fraco que só chama o código ainda mata o mutante quando o corpo devolve valor (esvaziar `create` faz o teste quebrar ao usar `undefined`). O mutante pega com certeza o teste que não chama o código e o teste sem asserção de um método `void`.
- Invariante da entidade: o mutante esvazia todos os métodos juntos, então qualquer teste que use a entidade o mata. É a conferência mais fraca da tabela, mas ainda pega o teste que nem toca a entidade, que é o caso do teste vazio da #274.
- Um mutante que quebra o carregamento do módulo conta como morto: os casos daquele arquivo somem do JUnit, ou o Bun acusa erro não tratado.
- Um teste que lê `AGENTIC_DDD_MUTANT` pode se pular ou se reprovar de propósito e matar o mutante. Quem escreve o teste já controla o que o `verify` executa; o gate não se defende disso.
- Regra cujos testes só rodam o código num subprocesso (CLI, servidor) falha com `verify.rule-mutant-not-applied` até ganhar um teste que carregue o código no processo de teste.
- `verify.test` que não é `bun test` direto: nenhuma regra é conferida, com um aviso `verify.rule-exercise-unsupported` por regra.
- Critérios de aceite (`criterion:`) não têm código próprio e não são mutados.
- Sem alvo por desenho (`operator:`, `valueobject:`): continuam só com a cobertura declarada, sem aviso. Corpo não achado no código-fonte: falha `verify.rule-body-not-found`.
- O Windows não foi medido localmente.

## O que fica com quem constrói

Nomes internos além dos citados e os testes de cada parte, desde que respeitem as tabelas acima e o plano.
