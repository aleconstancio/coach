# PROJECT.md — COACH

## Metadados

- **Produto:** COACH — agente de candidaturas honesto (terceiro produto agêntico
  da casa, depois de Probat e MAGI).
- **Repositório:** `https://github.com/aleconstancio/coach`
- **Versão:** `0.1.0` — lançamento público inicial.
- **Licença:** MIT (`LICENSE`).
- **Runtime:** Node.js `>= 20`; Chromium local para compilar PDF e operar CDP.

## Arquitetura: 1 Ledger, 5 loops

1. **Candidate Ledger** (`src/ledger.mjs`): schema, validação, `neverClaim` em
   todos os campos públicos, PII e vault local (`COACH_TAX_ID`/`COACH_ADDRESS`).
2. **CV & Artifact Compiler** (`src/compiler.mjs`): HTML escapado, PDF de 1
   página via Chromium headless, lint de `neverClaim` no texto renderizado e
   snapshot público por whitelist.
3. **Descoberta e funil honesto** (`src/score.mjs`, `src/text.mjs`,
   `src/store.mjs`): score 0–5, matching por fronteira de palavra,
   `scamSignals`, aplicações em JSONL com evidência para `Applied`.
4. **Protocolo CDP semântico + playbooks ATS** (`src/browser.mjs`,
   `src/jit.mjs`, `src/drivers.mjs`): AXTree via CDP, gates antes de mutação,
   bloqueio de submit, PII sensível como handoff humano, checkpoints e HITL diff.
5. **Entrevista e debrief** (`src/interview.mjs`): `prep` e `debrief` (grava
   sugestões em `.coach/debriefs.jsonl`, sem alterar o ledger automaticamente).

## Mapa de pastas

- `bin/` — CLI `coach` e launcher `coach-browser` (perfil dedicado).
- `src/` — engine em ES modules.
- `skills/` — 12 skills (`coach-*` e `ats-*`), cada uma com `SKILL.md <= 40`
  linhas e `license: MIT`; drivers ATS têm `manifest.json` + `selectors.json`.
- `docs/` — `SAFETY.md` (contrato), `OPINION.md` (tese).
- `examples/demo/` — ledger e vaga 100% fictícios.
- `tests/` — testes Node (`node:test`) de helpers e CLI.
- `scripts/skills-check.sh` — gate de formato/segurança das skills.
- `COACH.md` — prompt portátil sem CLI.
- `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`,
  `AGENTS.md`, `PROJECT.md` — governança e onboarding.

## Gates de verificação

- `just verify` (ou `npm run verify`): `node --check`, testes, `skills-check` e
  `skills-check --self-test`.
- `just demo` (ou `npm run`/`node bin/coach.mjs ...`): valida, pontua e prepara
  entrevista da demo sintética.
- CI: GitHub Actions `.github/workflows/verify.yml` e Forgejo
  `.forgejo/workflows/verify.yml`.
- Regras invioláveis: zero PII, nunca auto-preencher CPF/RG/endereço/CEP/senha,
  `Applied` só com evidência, não burlar gates. Ver `docs/SAFETY.md`.
