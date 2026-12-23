set shell := ["bash", "-euo", "pipefail", "-c"]

verify: skills skills-test
    for f in bin/*.mjs src/*.mjs tests/*.mjs; do node --check "$f"; done
    node --test tests/*.test.mjs

skills:
    bash scripts/skills-check.sh

skills-test:
    bash scripts/skills-check.sh --self-test

test:
    node --test tests/*.test.mjs

demo:
    node bin/coach.mjs validate --workspace examples/demo
    node bin/coach.mjs score --workspace examples/demo --jd examples/demo/jd-data-engineer.md
    node bin/coach.mjs prep --workspace examples/demo --jd examples/demo/jd-data-engineer.md --company "Loja Exemplo S.A." --role "Engenheira de Dados"
