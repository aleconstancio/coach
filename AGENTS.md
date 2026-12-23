# AGENTS.md — bootstrap para agentes

Leia `PROJECT.md` antes de trabalhar neste repositório. Este arquivo é o
bootstrap genérico para qualquer agente de código.

## Fluxo mínimo

1. Leia `PROJECT.md`, `docs/SAFETY.md` e as skills relevantes em `skills/`.
2. Rode `just verify` (inclui `skills-check` e self-test) antes e depois de
   mudanças; rode também `just demo`.
3. Atualize testes junto com o comportamento e commits em Conventional Commits.

## Invariantes que não podem quebrar

- **Zero PII:** exemplos, testes, docs e commits usam apenas dados fictícios
  (`example.org`, telefones zerados). Nunca dados reais de candidatos.
- **Nunca auto-preencher** CPF, RG, documento, endereço, CEP, senha ou `taxId`.
  Campos sensíveis viram revisão humana (`sensitive_pii_human_only`).
- **`Applied` exige evidência** de confirmação; não fabrique evidência em
  importadores ou testes.
- **Nunca burlar gates** (CAPTCHA, 2FA, login, expirado, Cloudflare, submissão).
- **Skills** em `skills/<kebab>/SKILL.md`: `<= 40` linhas, `license: MIT`,
  `name` igual ao diretório, `description <= 260` caracteres e sem caminhos
  absolutos/executáveis dentro de `skills/`.
- **Limites de rodada** (15/rodada, cooldown/jitter, 429, Calibragem) são
  obrigações do agente documentadas em `COACH.md`/skills; não são bloqueios
  automáticos do engine.
- Sessão/cookies ficam em `.coach/` (0700/0600, `.gitignore`), fora do git.

## Onde olhar

- Engine: `src/` (`ledger`, `score`, `text`, `compiler`, `browser`, `jit`,
  `store`, `interview`, `drivers`).
- CLI: `bin/coach.mjs` (`--help` lista todos os comandos).
- Skills e prompt portátil: `skills/`, `COACH.md`.
- Verificação: `tests/coach.test.mjs`, `scripts/skills-check.sh`, `justfile`.
