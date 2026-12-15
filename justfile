set shell := ["bash", "-euo", "pipefail", "-c"]

verify:
    for f in bin/*.mjs src/*.mjs tests/*.mjs; do node --check "$f"; done
    node --test tests/*.test.mjs

test:
    node --test tests/*.test.mjs
