# Política de segurança

## Versões suportadas

Somente a versão mais recente de `main` (e a linha `0.1.x`) recebe correções de
segurança.

## Como reportar

Reporte vulnerabilidades em privado pelos **GitHub Security Advisories** do
repositório `github.com/aleconstancio/coach` (aba **Security > Report a
vulnerability**). Não abra issue pública com detalhes exploráveis, dados
pessoais, cookies ou segredos.

Inclua: versão/commit, passos de reprodução, impacto esperado e, se possível,
uma prova de conceito mínima sem dados reais.

## Escopo

- **Prompt injection** em `COACH.md`, `skills/` ou páginas/e-mails lidos pelo
  agente que tentem mudar o contrato de `docs/SAFETY.md`.
- **Vazamento de PII/cookies/sessão**: `coach-ledger.json`, `.coach/session.json`,
  snapshot público, logs ou relatórios contendo dados sensíveis.
- **Bypass de gate**: CAPTCHA, 2FA, login, página expirada, Cloudflare,
  SmartApply travado, submit final ou clique em envio.
- **Autofill de dado sensível**: CPF, RG, documento, endereço, CEP, senha ou
  `taxId` preenchido automaticamente por playbook, heurística ou `plan.fills`.
- **Supply chain**: dependências npm, workflows de CI, scripts de release ou
  qualquer passo que possa publicar/alterar o repositório sem revisão.
- **Falsificação de evidência**: registrar `Applied` sem confirmação real ou
  importar status `Applied` legado como se tivesse evidência.

## Fora de escopo

- Ataques que dependem de credenciais do próprio usuário ou de dados já
  publicados por ele.
- Engine sob controle total de um humano que escolhe preencher dados
  manualmente no site (fora do preenchimento automático do engine).
- Problemas em sites/ATS de terceiros sem impacto no COACH.

## Divulgação

O maintainer confirma o recebimento pelo próprio advisory, corrige em branch
privada quando aplicável e publica a correção com crédito após a janela de
coordenação.
