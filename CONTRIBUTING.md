# Contribuindo com o COACH

Obrigado pelo interesse. O COACH é um produto de trabalho agêntico honesto:
qualidade, evidência e limites de segurança vêm antes de volume de features.

## Antes de abrir um PR

1. Leia `PROJECT.md`, `docs/SAFETY.md` e `docs/OPINION.md`.
2. Rode `just verify` (checagem de sintaxe, testes, skills-check e self-test das
   skills) e `just demo`.
3. Se mexer em skills, rode `bash scripts/skills-check.sh` e confira o
   `--self-test`.
4. Se mexer em Chromium/browser, rode também `node bin/coach.mjs build` num
   workspace temporário com Chromium disponível.

## Regras do projeto

- **Zero PII real** em código, testes, exemplos, commits, issues ou PRs. Use
  nomes/domínios/telefones fictícios (`example.org`, números zerados).
- **Nunca auto-preencha** CPF, RG, documento, endereço, CEP, senha ou `taxId`.
  Campos sensíveis devem ir para revisão humana (`sensitive_pii_human_only`).
- **Applied exige evidência** de confirmação; não fabrique evidência em
  importadores ou testes.
- **Não burle gates** (CAPTCHA, 2FA, login, expirado, Cloudflare, submissão).
- **Skills** em `skills/<kebab>/SKILL.md`: `<= 40` linhas, frontmatter com
  `name` igual ao diretório, `description <= 260` caracteres e `license: MIT`;
  sem caminhos absolutos ou executáveis dentro de `skills/`.
- **Segredos** e `.coach/`/`.env`/`cv/` nunca entram no git.

## Commits e PRs

- Use **Conventional Commits** (`fix(browser): ...`, `docs(skills): ...`).
- Mantenha o PR pequeno e explique o comportamento observado/esperado.
- Atualize testes e documentação junto com a mudança.
- Descreva riscos de segurança no template de PR quando houver.

Ao enviar contribuição, você concorda que ela é licenciada sob MIT.
