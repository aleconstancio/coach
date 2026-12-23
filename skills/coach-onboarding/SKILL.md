---
name: coach-onboarding
description: Build a Candidate Ledger from scratch with an honest capability check, browser consent, a single profile sheet, and Calibragem mode.
---

# COACH — Onboarding & Candidate Ledger

## 1. Preflight honesto de capacidades

- Antes de prometer qualquer coisa, confira o que a sessão consegue fazer: controlar navegador (CDP/Playwright), ler e enviar arquivos, acessar e-mail ligado a candidaturas, agendar tarefas e persistir histórico.
- Diga em poucas linhas o que falta e qual é a alternativa real. Nunca finja que executou algo que não consegue.
- Sem a CLI instalada, use o prompt portátil [`COACH.md`](../../COACH.md) e siga o contrato de [`docs/SAFETY.md`](../../docs/SAFETY.md). Com a CLI disponível, prefira os comandos `coach`.

## 2. Consentimento de navegador

- Só avance depois de o humano escolher o navegador. Mostre apenas opções disponíveis e explique o que cada uma expõe: perfil já logado (o agente vê o que estiver logado nele) x navegador interno (provavelmente deslogado, mais logins e CAPTCHAs).
- Recomende um **perfil dedicado** só para candidaturas. O humano faz os logins; nunca peça senha ou código 2FA no chat.
- Depois da escolha, liste os sites já logados e os que faltam. Não troque de navegador sem avisar e receber ok.

## 3. Ficha única e "não deduza"

- Leia primeiro CV, portfólio e repositórios do workspace antes de perguntar.
- Monte **uma única ficha** em `coach-ledger.json` (ou um único arquivo local quando rodar sem CLI) e pergunte de uma vez só o que faltar.
- **Não deduza** nem preencha por inferência: salário/pretensão, PCD, disponibilidade/aviso prévio, nível de idioma, formação e certificações. Esses campos só entram com resposta explícita do humano.
- Registre respostas confirmadas no mapa `answers` (chave normalizada → `{ question, answer, scope, updatedAt }`) para reutilizar em formulários e entrevistas.

## 4. Ledger e verdade

1. **Initialize workspace:** run `coach init --workspace <dir>` to create `coach-ledger.json`.
2. **Separate truth tiers explicitly:**
   - `capabilities.production`: shipped systems, databases, languages, and leadership outcomes with concrete evidence.
   - `capabilities.functional`: tools studied or used in limited scope (declare honestly when asked).
   - `capabilities.neverClaim`: stacks or seniority claims the candidate explicitly rejects so `coach validate` and `coach build` block accidental hallucinations.
3. **Capture STAR stories early:** record 3–6 concrete stories in `stories[]` with `tags` (e.g., `sql`, `migration`, `leadership`, `hitl`) so `coach prep` can retrieve them per interview.
4. **Isolate sensitive PII:** never store tax IDs (`COACH_TAX_ID`) or street addresses inside `coach-ledger.json`; keep them in environment variables or gitignored `.env` files (see `docs/SAFETY.md`).
5. **Verify:** run `coach validate --workspace <dir>` until `valid: true`.

## 5. Modo Calibragem (padrão para conta nova)

- Para conta nova, comece sempre em **Calibragem**: faça a triagem e mostre as **5 primeiras decisões** (aplicar, talvez ou descartar, com motivo) e espere ok explícito antes de seguir sozinho.
- Deixe claro que o humano pode optar por revisar cada envio final; depois do ok, respeite os limites de rodada de `docs/SAFETY.md`.
- Antes de iniciar, apresente o resumo da ficha, dos filtros e das plataformas e confirme o modo escolhido.
