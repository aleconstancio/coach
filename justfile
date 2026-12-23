set shell := ["bash", "-euo", "pipefail", "-c"]

verify:
    for f in bin/*.mjs src/*.mjs tests/*.mjs; do node --check "$f"; done
    node --test tests/*.test.mjs

test:
    node --test tests/*.test.mjs

demo:
    node bin/coach.mjs validate --workspace examples/demo
    node bin/coach.mjs score --workspace examples/demo --jd examples/demo/jd-data-engineer.md
    node bin/coach.mjs prep --workspace examples/demo --jd examples/demo/jd-data-engineer.md --company "Loja Exemplo S.A." --role "Engenheira de Dados"
