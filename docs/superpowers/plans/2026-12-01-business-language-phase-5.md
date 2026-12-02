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
