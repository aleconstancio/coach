# Demo sintética do COACH

1. Tudo aqui é fictício: candidata, empresas, links, e-mail e telefone usam domínios e números de exemplo.
2. Na raiz do repo, valide a ficha: `node bin/coach.mjs validate --workspace examples/demo`.
3. Pontue a vaga fictícia: `node bin/coach.mjs score --workspace examples/demo --jd examples/demo/jd-data-engineer.md`.
4. Gere o roteiro de entrevista: `node bin/coach.mjs prep --workspace examples/demo --jd examples/demo/jd-data-engineer.md --company "Loja Exemplo S.A." --role "Engenheira de Dados"`.
5. Rode os três passos de uma vez com `just demo` e edite os arquivos à vontade, mantendo qualquer dado real fora do repositório.
