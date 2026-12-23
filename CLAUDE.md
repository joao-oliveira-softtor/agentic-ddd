@AGENTS.md

## Fonte de verdade do domínio

A fonte de verdade do domínio é o `.agentic`. Não escreva nem edite código decorado à mão. O fluxo é `.agentic` -> gerar/compilar -> Haiku executa -> verificar. A autoria por decorators no NestJS é um produto apartado e fica fora deste trabalho.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues (`gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root (created lazily) and ADRs in `docs/adr/ADR-NNNN.md`. See `docs/agents/domain.md`.
