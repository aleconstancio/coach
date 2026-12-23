# Changelog

Todos os destaques relevantes do COACH são registrados aqui.
O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e
[Semantic Versioning](https://semver.org/lang/pt-BR/).

## [0.1.0] — 2026-12-23

Lançamento público inicial consolidando o engine, as skills, a documentação, o
prompt portátil, a demo e o hardening de segurança.

### Adicionado

- Candidate Ledger com validação estrutural, `neverClaim` em todos os campos
  públicos, detecção de PII e vault local fora do JSON.
- Compilador de CV de 1 página via Chromium headless com escape total de HTML,
  checagem de `neverClaim` no texto renderizado e snapshot público por whitelist.
- Score honesto 0–5 com matches por fronteira de palavra, hard blockers,
  lacunas `neverClaim` e `scamSignals` conservadores.
- Funil em JSONL com atualização parcial, `Applied` só com evidência e importador
  legado sem fabricar confirmação.
- Protocolo CDP semântico com AXTree via `Accessibility.getFullAXTree`, gates
  compartilhados, aborto antes de mutação, bloqueio de submit e revisão humana
  de campos sensíveis (`sensitive_pii_human_only`).
- Sessão local com `.coach` 0700, `session.json` 0600 e `.coach/.gitignore`.
- Entrevista (`prep`) e debrief que apenas sugere mudanças ao Ledger.
- 12 skills MIT auto-contidas (7 ATS: greenhouse, gupy, inhire, jobbol, quickin,
  smartapply, teamtailor) com `scripts/skills-check.sh` e self-test.
- Prompt portátil `COACH.md`, demo sintética em `examples/demo`, docs de
  segurança/opinião e arquivos de comunidade/governança do repositório.
- CI GitHub Actions e Forgejo com `just verify`, demo e Chromium no runner.

### Segurança

- CPF/RG/documento/endereço/CEP/senha/`taxId` nunca são auto-preenchidos.
- Gates de página bloqueiam preenchimento/upload; cliques de submissão são
  marcados como `submit_requires_human`.
- Limites de rodada (15, cooldown/jitter, 429, Calibragem) são obrigações do
  agente documentadas em `docs/SAFETY.md`, `COACH.md` e skills.
