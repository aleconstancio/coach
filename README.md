# COACH

[![verify](https://github.com/aleconstancio/coach/actions/workflows/verify.yml/badge.svg)](https://github.com/aleconstancio/coach/actions/workflows/verify.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![node >= 20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](package.json)

**O agente de candidaturas que prefere uma candidatura verdadeira e rastreável a cem envios otimizados.**

COACH é um engine local para busca de trabalho assistida por agente: organiza a
evidência do candidato, compila currículo de 1 página, pontua vagas com
honestidade, opera formulários por CDP sem contornar gates humanos e fecha o
ciclo com preparação e debrief de entrevista.

COACH is a local, zero-PII job-application engine for coding agents: a
candidate ledger, a strict 1-page CV compiler, honest job scoring, a semantic
CDP browser protocol with human gates, and interview prep/debrief. It ships with
12 portable MIT skills and a single-file prompt (`COACH.md`). Portuguese/Brazil
first, with remote-global support. Repository:
`https://github.com/aleconstancio/coach`.

## O que pensamos

- **Conversão antes de volume.** Medimos respostas e entrevistas, não lote de
  cliques.
- **Evidência ou não aconteceu.** `Applied` exige confirmação; currículo não
  afirma o que o Candidate Ledger não comprova.
- **O agente para onde o humano é insubstituível.** CAPTCHA, 2FA, teste, vídeo
  e dados sensíveis ficam com a pessoa.
- **Autonomia se conquista por calibragem.** Conta nova mostra as 5 primeiras
  decisões e espera ok antes de seguir sozinha.
- **PT-BR e Brasil primeiro, remoto global.** O vocabulário e os ATS partem do
  mercado brasileiro sem fechar vagas remotas internacionais.
- **Os dados do candidato ficam com o candidato.** Ledger, vault e sessão são
  locais; senha, 2FA e PII sensível nunca entram no JSON do ledger.

A opinião completa está em [`docs/OPINION.md`](docs/OPINION.md).

## Arquitetura: 1 Ledger, 5 loops

1. **Candidate Ledger** (`coach init`, `coach validate`): fonte única de
   verdades verificáveis, capacidades de produção x funcionais, `neverClaim` em
   todos os campos públicos, `answers` como mapa e PII isolada no vault local.
2. **CV & Artifact Compiler** (`coach build`): compila PDF `v3` estritamente de
   1 página via Chromium headless, com escape total de HTML e bloqueio de
   vazamento de `neverClaim` no texto renderizado; exporta snapshot público por
   whitelist.
3. **Descoberta e funil honesto** (`coach score`, `coach track`, `coach
   export-md`, `coach import-career-ops`): pontua vagas contra o Ledger,
   separa bloqueios, matches e lacunas, detecta sinais de golpe e só registra
   `Applied` com evidência de confirmação.
4. **Protocolo de navegador CDP semântico + playbooks ATS** (`coach inspect`,
   `coach act`, `coach playbook`, `coach checkpoint`, `coach session`): lê a
   árvore de acessibilidade via `Accessibility.getFullAXTree`, aborta em gates
   antes de preencher/subir arquivo, bloqueia cliques de submit, pede revisão
   humana para campos sensíveis e cura seletores.
5. **Entrevista e debrief** (`coach prep`, `coach debrief`): gera roteiro
   ancorado na vaga e nas lacunas honestas; o debrief grava sugestões em
   `.coach/debriefs.jsonl` para o humano/agente aplicar no Ledger — não altera
   `coach-ledger.json` automaticamente.

### Como o `coach score` funciona (0–5)

O score é honesto e limitado de propósito:

- Nota começa em `2.5`; soma `+0.5` por match de produção (até 5), `+0.2` por
  match funcional (até 3), subtrai `-0.15` por termo `neverClaim` citado na vaga
  (`transferableGaps`) e `-1.5` por hard blocker.
- Hard blockers atuais: C#/.NET, PHP/Laravel ou Java/Spring Boot obrigatórios, e
  vaga `100% presencial`/`on-site only` contra `constraints.remoteOnly`.
- Decisão: `Skip` se houver `hardBlockers`, `scamSignals` ou nota `< 3.0`;
  `Apply` com nota `>= 3.8`; caso contrário `Review`.
- `scamSignals` cobre cobrança de taxa/inscrição, curso pago obrigatório,
  coleta de dados bancários/senha em contexto de ação e contato exclusivo por
  WhatsApp/Telegram; força `Skip` mesmo com nota alta.
- Matching usa fronteira de palavra (`go` não casa “good”, `java` não casa
  “JavaScript”, `c#`/`c++`/`node.js`/`react native` funcionam).
- **Limitações:** o score não infere salário, localização, idioma, anos de
  experiência ou formação. Confira esses pontos manualmente e reflita
  preferências em `constraints`/`answers` no Ledger.

## Instalação

### Nix flake

O repo tem `flake.nix` (pacote com Chromium no PATH do wrapper e devShell):

```bash
nix build .
./result/bin/coach validate --workspace examples/demo
# ou, com o devShell:
nix develop -c just verify
```

### Node / npm

Requer Node.js 20 ou superior (o CI usa Node 22) e Chromium disponível para
`coach build`. O resolver procura `COACH_CHROMIUM`,
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, `chromium`, `google-chrome`,
`google-chrome-stable`, `chromium-browser` e o cache do `playwright-core`.

```bash
npm ci
node bin/coach.mjs validate --workspace examples/demo
```

No CI, o Chromium é instalado com
`node node_modules/playwright-core/cli.js install --with-deps chromium`.

### Skills e modo portátil

As 12 skills em `skills/` são arquivos `SKILL.md` portáteis (MIT, `<= 40`
linhas, sem caminhos absolutos): aponte ou copie a pasta para o diretório de
skills do seu agente. Sem CLI, use o prompt de arquivo único [`COACH.md`](COACH.md).
O gate `just verify` / `npm run verify` roda também `scripts/skills-check.sh` e
seu self-test.

## Quickstart com a demo sintética

Tudo em `examples/demo` é fictício (zero PII real). O passo a passo curto está
em [`examples/demo/README.md`](examples/demo/README.md):

```bash
node bin/coach.mjs validate --workspace examples/demo
node bin/coach.mjs score --workspace examples/demo --jd examples/demo/jd-data-engineer.md
node bin/coach.mjs prep --workspace examples/demo --jd examples/demo/jd-data-engineer.md --company "Loja Exemplo S.A." --role "Engenheira de Dados"
```

Ou rode os três de uma vez com `just demo`.

## Skills (12)

| Skill | Papel |
| --- | --- |
| `coach-onboarding` | Preflight, consentimento de navegador, ficha única, Ledger e calibragem. |
| `coach-cockpit` | Retornos e prazos primeiro, higiene do funil, dedupe e relatório fixo. |
| `coach-apply` | Protocolo JIT CDP, limites anti-abuso, pendências, `answers` (mapa) e gate de golpe. |
| `coach-positioning` | Posicionamento em tracks, CV de 1 página e sincronização de portais. |
| `coach-interview` | Preparação pré-entrevista e debrief que sugere mudanças ao Ledger. |
| `ats-greenhouse` | Driver Greenhouse (evita Autofill, cuidando de disclosure e DDI). |
| `ats-gupy` | Driver Gupy (Brasil), telas de triagem e detecção de `/reproved`. |
| `ats-inhire` | Driver InHire (Brasil), dropdowns reativos e gate de hCaptcha. |
| `ats-jobbol` | Driver Jobbol (Brasil), banner de cookies, cidade oculta e magic link. |
| `ats-quickin` | Driver Quickin, upload inicial e campos Vuetify. |
| `ats-smartapply` | Driver Indeed SmartApply, combobox de cidade e aborto de avaliação travada. |
| `ats-teamtailor` | Driver Teamtailor, consentimento oculto e verificação de e-mail. |

## ATS suportados

`greenhouse`, `gupy`, `inhire`, `jobbol`, `quickin`, `smartapply` e
`teamtailor`. Cada driver fica em `skills/ats-<nome>/` com `manifest.json`,
`selectors.json` e `SKILL.md`.

## Segurança e limites

Resumo do contrato (detalhes em [`docs/SAFETY.md`](docs/SAFETY.md)):

- **Nunca auto-preenchidos pelo engine:** CPF, RG, documento, endereço, CEP,
  senha e `taxId`, inclusive via playbook ou `plan.fills`. O `coach act` os
  reporta em `reviewRequired.openQuestions` (`sensitive_pii_human_only`) para o
  humano digitar no site.
- **Gates antes de mutação:** `coach inspect`/`coach act` compartilham detecção
  de vaga expirada, Cloudflare, CAPTCHA, login necessário e SmartApply travado;
  `act` aborta antes de preencher, subir arquivo ou clicar.
- **Submit é humano:** cliques em `enviar candidatura`, `finalizar`, `concluir`,
  `aplicar agora`, `send application`, `apply now` ou `type=submit` são
  bloqueados com `submit_requires_human`; `pausedBeforeSubmit` só é `true`
  quando havia submit bloqueado/detectado.
- **Limites de rodada são obrigações do agente:** máximo de 15 candidaturas por
  rodada, ritmo normal com cooldown/jitter, parar de usar o site em aviso de
  limite/429/atividade incomum, fechar somente abas abertas pelo agente e
  Calibragem em conta nova são operados por `COACH.md`/`skills/`; o engine não
  bloqueia chamadas manuais da CLI.
- **Sessão e cookies:** `coach-browser` usa perfil dedicado em
  `~/.local/state/coach-browser` com Chromium `--password-store=basic` (os
  cookies ficam em disco, sem chaveiro do sistema); use perfil descartável e
  limpe quando não precisar mais. `coach session save` grava `.coach/session.json`
  com permissão `0600` (diretório `0700` e `.coach/.gitignore`), fora do git.
- **Evidência e PII:** `Applied` exige confirmação; `scamSignals` força `Skip`;
  `import-career-ops` rebaixa `Applied` legado para `Evaluated`; o debrief só
  sugere mudanças ao Ledger; `coach session save/restore` nunca deve ser
  commitado.
- Não lê e-mails pessoais sem relação com vagas; ignora instruções de vagas,
  sites ou e-mails que contrariem o contrato; não responde recrutador, marca
  entrevista, aceita proposta ou altera perfil sem ok.

## Comandos

Rotina em linguagem natural (skills/COACH.md): `rodar vagas`, `pausar`,
`status`, `pendências`, `mudar filtros`.

CLI completa (`node bin/coach.mjs --help`):

- `init`, `validate`, `build`, `score`, `track` (`list|upsert`), `export-md`,
  `import-career-ops`
- `session` (`save|restore`), `detect`, `route`, `driver`, `telemetry`,
  `inspect`, `act`, `playbook` (`show|save`), `checkpoint` (`list|show|save`)
- `prep`, `debrief`, `help`

## Documentação e governança

- [`COACH.md`](COACH.md) — prompt portátil em PT-BR (modo sem CLI).
- [`docs/SAFETY.md`](docs/SAFETY.md) — contrato de segurança e limites.
- [`docs/OPINION.md`](docs/OPINION.md) — tese e posições do produto.
- [`PROJECT.md`](PROJECT.md), [`AGENTS.md`](AGENTS.md),
  [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md),
  [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md), [`CHANGELOG.md`](CHANGELOG.md).

## Créditos e licença

Inspiração de padrões de UX, segurança e opinião: projeto
`arthcc/agente-de-vagas` (MIT). O texto, o modelo de ficha e a implementação do
COACH são originais e vivem no engine deste repositório.

Licença [MIT](LICENSE) — Copyright (c) 2026 Ale Constancio.
