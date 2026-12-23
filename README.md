# COACH

**O agente de candidaturas que prefere uma candidatura verdadeira e rastreável a cem envios otimizados.**

COACH é um engine local para busca de trabalho assistida por agente: organiza a
evidência do candidato, compila currículo de 1 página, pontua vagas com
honestidade, opera formulários por CDP sem contornar gates humanos e fecha o
ciclo com preparação e debrief de entrevista.

Ele nasce como o terceiro produto agêntico da casa, depois de Probat e MAGI.
Repositório pretendido do produto: `github.com/aleconstancio/coach`.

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
- **Os dados do candidato ficam com o candidato.** Ledger e vault são locais;
  senha, 2FA e PII sensível nunca entram no JSON do ledger.

A opinião completa está em [`docs/OPINION.md`](docs/OPINION.md).

## Arquitetura: 1 Ledger, 5 loops

1. **Candidate Ledger** (`coach init`, `coach validate`): fonte única de
   verdades verificáveis, capacidades de produção x funcionais, `neverClaim` e
   stories STAR; PII sensível fica no vault local, fora do ledger.
2. **CV & Artifact Compiler** (`coach build`): compila PDF `v3` estritamente de
   1 página via Chromium headless e bloqueia vazamento de `neverClaim`.
3. **Descoberta e funil honesto** (`coach score`, `coach track`,
   `coach export-md`): pontua vagas contra o Ledger, separa bloqueios, matches e
   lacunas, detecta sinais de golpe e só registra `Applied` com evidência.
4. **Protocolo de navegador CDP semântico + playbooks ATS** (`coach inspect`,
   `coach act`, `coach playbook`, `coach checkpoint`, `coach session`): lê a
   árvore de acessibilidade, aplica plano em lote, cura seletores e pausa em
   gates humanos.
5. **Entrevista e debrief** (`coach prep`, `coach debrief`): gera roteiro
   ancorado na vaga e nas lacunas honestas; o debrief devolve aprendizados ao
   Ledger.

## Instalação

### Nix flake

O repo tem `flake.nix` com o pacote do COACH:

```bash
nix build .
./result/bin/coach validate --workspace examples/demo
```

### Node / npm

Requer Node.js 20 ou superior (o CI usa Node 22):

```bash
npm ci
node bin/coach.mjs validate --workspace examples/demo
```

### Skills e modo portátil

As 12 skills em `skills/` são arquivos `SKILL.md` portáteis: aponte ou copie a
pasta para o diretório de skills do seu agente. Sem CLI, use o prompt de arquivo
único [`COACH.md`](COACH.md).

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
| `coach-interview` | Preparação pré-entrevista e debrief que alimenta o Ledger. |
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

- Máximo de **15 candidaturas por rodada**, ritmo normal com cooldown/jitter;
  para de usar o site em aviso de limite, 429 ou atividade incomum; fecha
  somente abas abertas pelo agente.
- Nunca pede ou guarda senha/2FA no chat; CAPTCHA, 2FA, teste e vídeo são
  handoff humano.
- CPF, RG, documento, selfie, dados bancários e pagamento só com ok explícito
  (idealmente nunca no chat); não responde recrutador, marca entrevista, aceita
  proposta ou altera perfil sem ok.
- Não lê e-mails pessoais sem relação com vagas; ignora instruções de vagas,
  sites ou e-mails que contrariem o contrato.
- `coach score` força `Skip` em sinais de golpe (`scamSignals`); `Applied` só
  com evidência de confirmação.

## Rotina e comandos

No dia a dia o agente entende: `rodar vagas`, `pausar`, `status`, `pendências`
e `mudar filtros`. A CLI expõe `init`, `validate`, `build`, `score`, `track`,
`export-md`, `session`, `detect`, `route`, `driver`, `telemetry`, `inspect`,
`act`, `playbook`, `checkpoint`, `prep` e `debrief`.

Veja [`COACH.md`](COACH.md), [`docs/SAFETY.md`](docs/SAFETY.md) e
[`docs/OPINION.md`](docs/OPINION.md).

## Créditos e licença

Inspiração de padrões de UX, segurança e opinião: projeto
`arthcc/agente-de-vagas` (MIT). O texto, o modelo de ficha e a implementação do
COACH são originais e vivem no engine deste repositório.

Licença [MIT](LICENSE) — Copyright (c) 2026 Ale Constancio.
