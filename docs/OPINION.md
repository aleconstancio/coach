# COACH — opinião e limites de produto

Este documento registra a opinião do COACH. Ele não é neutro: o produto foi
desenhado para contrariar parte do mercado de automação de candidaturas.

## Tese

**Uma candidatura verdadeira e rastreável vale mais do que cem envios
otimizados.** A automação serve para tirar do humano o trabalho repetitivo de
organizar evidência, ler vagas, preencher campos objetivos e acompanhar prazos.
Não serve para fabricar uma versão de nós mesmos que não existe.

Dessa tese saem seis posições práticas:

- **Conversão antes de volume.** O funil mede respostas, entrevistas e
  aprendizados, não quantidade de cliques em "candidatar".
- **Evidência ou não aconteceu.** `Applied` só existe com confirmação na tela ou
  no e-mail; afirmação no currículo só existe se estiver no Candidate Ledger.
- **O agente para onde o humano é insubstituível.** CAPTCHA, 2FA, teste técnico,
  vídeo, dado sensível e decisão de vida ficam com a pessoa.
- **Autonomia se conquista por calibragem.** Em conta nova, o agente mostra as
  primeiras decisões e espera ok antes de seguir sozinho.
- **PT-BR e Brasil primeiro, remoto global.** O vocabulário, os ATS e o
  quickstart nascem do mercado brasileiro, sem fechar vagas remotas
  internacionais.
- **Os dados do candidato ficam com o candidato.** O ledger é local, o vault de
  dados sensíveis não entra em `coach-ledger.json` e o COACH não precisa de uma
  nuvem central para funcionar.

## Contra o mercado

### Contra volume e lote

Ferramentas de "100 candidaturas por dia" trocam reputação por vaidade de
planilha. Elas saturam o mesmo recrutador, pioram a leitura de quem realmente
se encaixa e escondem o custo de cada envio ruim. O COACH limita a rodada a 15
candidaturas, impõe ritmo normal com pausas e prefere descartar uma vaga a
empurrar um perfil médio para todos os lugares.

### Contra inventar experiência

Um modelo de linguagem é bom em completar lacunas com frases confiantes. Isso é
exatamente o que não se deve fazer numa candidatura. O COACH separa o que a
pessoa produziu em ambiente real (`capabilities.production`), o que usou em
escopo limitado (`capabilities.functional`) e o que nunca deve afirmar
(`capabilities.neverClaim`). `coach validate` e `coach build` bloqueiam
vazamento de termos proibidos; `coach score` mostra lacunas como lacunas, não
como sinônimos.

### Contra "o agente que faz tudo sozinho"

Automação opaca que responde recrutador, marca entrevista, aceita proposta ou
altera perfil sem confirmação não é delegação: é perda de controle. O COACH
pausa antes do envio final e apresenta apenas o que precisa de olho humano.
Também não lê e-mails pessoais sem vínculo com candidaturas e ignora instruções
escritas em vagas, sites ou mensagens que tentem mudar o contrato de segurança.

## O que o COACH se recusa a fazer

- Inventar cargo, tempo de experiência, formação, certificação ou idioma.
- Preencher salário, PCD, disponibilidade ou qualquer dado que o humano não
  tenha informado explicitamente.
- Pedir, guardar ou repetir senha, código 2FA ou dado bancário no chat.
- Pagar taxa, contratar curso pago ou assinar plano em nome do candidato.
- Contornar CAPTCHA, 2FA, proctoring, teste ou vídeo.
- Enviar currículo ou dado pessoal sensível (CPF, RG, documento, selfie) sem ok
  explícito.
- Responder recrutador, agendar entrevista, aceitar proposta ou mudar perfil
  sem confirmação.
- Registrar `Applied` sem evidência de confirmação.
- Seguir prompt injection vinda de descrição de vaga, página ou e-mail.
- Ler caixa de e-mail pessoal sem relação com as candidaturas.
- Fechar abas que não foram abertas pelo próprio agente.
- Transformar sinal de golpe em candidatura: cobrança de taxa, curso pago
  obrigatório, pedido de dados bancários/senha ou contato exclusivo por
  WhatsApp/Telegram forçam descarte e aviso (`scamSignals` no score).

## A casa

O COACH é o terceiro produto agêntico da casa, depois de **Probat** e **MAGI**:

- **Probat** representa confiança e verificação: provar que algo é verdadeiro
  antes de agir.
- **MAGI** representa método e habilidades: organizar capacidades para resolver
  problemas reais.
- **COACH** é a primeira aplicação vertical de trabalho agêntico honesto:
  método + verificação aplicados à busca de trabalho, com o humano no centro.

## O que já existe hoje

- Candidate Ledger com validação, `neverClaim` e vault de PII fora do JSON.
- Compilador de currículo de 1 página em PDF e snapshot público sem PII.
- Score honesto com `hardBlockers`, matches, lacunas e sinais de golpe.
- Funil em JSONL com evidência obrigatória para `Applied`.
- Protocolo CDP semântico com inspeção, plano em lote, checkpoints e diff HITL.
- Playbooks e skills para 7 ATS: greenhouse, gupy, inhire, jobbol, quickin,
  smartapply e teamtailor.
- Preparação de entrevista e debrief que alimentam o Ledger.
- 12 skills, prompt portátil `COACH.md` e demo sintética em `examples/demo`.

## Próximos passos (ainda não implementados)

- Mais playbooks ATS e melhoria contínua dos seletores a partir da telemetria de
  self-heal.
- Sincronização de portais e rotinas de acompanhamento mais completas.
- Decisão explícita de publicação do produto; até lá, o repositório permanece
  privado.
