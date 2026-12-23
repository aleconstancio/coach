---
name: coach-onboarding
description: Build a Candidate Ledger with an honest capability check, browser consent, a single profile sheet, and Calibragem mode.
license: MIT
---
# COACH — Onboarding & Candidate Ledger

## Preflight e consentimento
- Confira o que a sessão faz: navegador (CDP/Playwright), arquivos, e-mail ligado a candidaturas, agendamento e histórico. Diga o que falta e a alternativa; nunca finja execução.
- Sem CLI? Use o prompt portátil `COACH.md` do repositório; com CLI, prefira `coach`. Contrato completo: `docs/SAFETY.md` no repositório do COACH.
- O humano escolhe e loga o navegador; recomende perfil dedicado. Nunca peça senha/2FA no chat. Não troque de navegador sem ok.

## Ficha única e não-dedução
- Leia CV, portfólio e repositórios antes de perguntar; monte uma ficha única em `coach-ledger.json` (ou arquivo local único sem CLI).
- **Não deduza** salário, PCD, disponibilidade, idioma, formação e certificação; só entram com resposta explícita.
- Salve respostas confirmadas no mapa `answers`: chave normalizada → `{ question, answer, scope, updatedAt }`.
- O engine nunca auto-preenche CPF, RG, documento, endereço, CEP, senha ou `taxId`; esses campos são handoff humano.

## Ledger e verdade
1. `coach init --workspace <dir>`.
2. Separe `capabilities.production`, `capabilities.functional` e `capabilities.neverClaim` (bloqueia alucinação em validate/build).
3. Registre 3–6 stories STAR em `stories[]` com `tags` para `coach prep`.
4. Isole PII: nunca grave CPF, RG, endereço ou `COACH_TAX_ID` em `coach-ledger.json`; use env/.env gitignored.
5. Rode `coach validate --workspace <dir>` até `valid: true`.
6. `coach score` pontua 0–5 (ver README/COACH.md); a rubrica 0–100 é só heurística do modo portátil.
7. `coach debrief` só grava `ledgerSuggestions` em `.coach/debriefs.jsonl`; o ledger é editado manualmente depois.

## Modo Calibragem (padrão em conta nova)
- Mostre o resumo de ficha, filtros e plataformas; faça a triagem e mostre as 5 primeiras decisões (aplicar, talvez, descartar) com motivo.
- Espere ok explícito antes de seguir sozinho; o humano pode escolher revisar cada envio final.
- Limites de rodada (15, cooldown/jitter, 429/Calibragem) são obrigações do agente, não bloqueios automáticos do engine.
