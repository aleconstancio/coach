#!/usr/bin/env bash
set -euo pipefail

# COACH skill hygiene gate.
# Usage: scripts/skills-check.sh [--self-test]
# Root defaults to repo root; override with SKILLS_ROOT for self-test fixtures.

SELF_TEST=0
if [ "${1:-}" = "--self-test" ]; then
  SELF_TEST=1
elif [ "${1:-}" != "" ]; then
  echo "Usage: $0 [--self-test]" >&2
  exit 2
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="${SKILLS_ROOT:-$REPO_ROOT}"
SKILLS_DIR="$ROOT/skills"

check_root() {
  local root="$1"
  local dir="$root/skills"
  local errors=0
  local count=0

  fail() {
    echo "skills-check: $1" >&2
    errors=$((errors + 1))
  }

  if [ ! -d "$dir" ]; then
    fail "missing skills directory: $dir"
    return 1
  fi

  while IFS= read -r -d '' skill_dir; do
    count=$((count + 1))
    local name
    name="$(basename "$skill_dir")"
    if ! [[ "$name" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
      fail "$name: directory name must be kebab-case"
    fi
    local md="$skill_dir/SKILL.md"
    if [ ! -f "$md" ]; then
      fail "$name: missing SKILL.md"
      continue
    fi

    local lines
    lines=$(wc -l < "$md" | tr -d ' ')
    if [ "$lines" -gt 40 ]; then
      fail "$name: SKILL.md has $lines lines (max 40)"
    fi

    local fm
    fm=$(awk 'NR==1 && $0=="---"{in_fm=1; next} in_fm && $0=="---"{exit} in_fm{print}' "$md")
    if [ -z "$fm" ]; then
      fail "$name: missing YAML frontmatter"
      continue
    fi

    local fm_name fm_desc fm_license
    fm_name=$(printf '%s\n' "$fm" | sed -n 's/^name:[[:space:]]*//p' | head -n1 | sed 's/[[:space:]]*$//')
    fm_desc=$(printf '%s\n' "$fm" | sed -n 's/^description:[[:space:]]*//p' | head -n1 | sed 's/[[:space:]]*$//')
    fm_license=$(printf '%s\n' "$fm" | sed -n 's/^license:[[:space:]]*//p' | head -n1 | sed 's/[[:space:]]*$//')

    if [ "$fm_name" != "$name" ]; then
      fail "$name: frontmatter name '$fm_name' must equal directory"
    fi
    if [ -z "$fm_desc" ]; then
      fail "$name: missing description"
    else
      local desc_len=${#fm_desc}
      if [ "$desc_len" -gt 260 ]; then
        fail "$name: description has $desc_len chars (max 260)"
      fi
    fi
    if [ "$fm_license" != "MIT" ]; then
      fail "$name: license must be MIT"
    fi

    if grep -Eq '(/home/|/Users/)' "$md"; then
      fail "$name: contains absolute home path"
    fi
    if grep -Eq '(^|[[:space:]]|["`(])/(etc|tmp|var|usr|opt|root|bin|sbin)/' "$md"; then
      fail "$name: contains absolute path"
    fi
  done < <(find "$dir" -mindepth 1 -maxdepth 1 -type d -print0 | sort -z)

  if [ "$count" -eq 0 ]; then
    fail "no skills found in $dir"
  fi

  local exe
  while IFS= read -r -d '' exe; do
    fail "executable file inside skills: ${exe#$root/}"
  done < <(find "$dir" -type f -perm /111 -print0)

  if [ "$errors" -gt 0 ]; then
    echo "skills-check: FAILED ($errors error(s))" >&2
    return 1
  fi
  echo "skills-check: OK ($count skills)"
  return 0
}

if [ "$SELF_TEST" -eq 0 ]; then
  check_root "$ROOT"
  exit $?
fi

# --self-test: temp fixtures; never touches the repo.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

make_case() {
  local case_dir="$1"
  mkdir -p "$case_dir/skills/demo-skill"
  cat > "$case_dir/skills/demo-skill/SKILL.md" <<'EOF'
---
name: demo-skill
description: Fixture skill for the checker self-test.
license: MIT
---
# Demo skill
Useful fixture.
EOF
}

run_check() {
  local case_dir="$1"
  SKILLS_ROOT="$case_dir" bash "$0" >/dev/null 2>&1
}

assert_pass() {
  if ! run_check "$1"; then
    echo "skills-check self-test: valid fixture was rejected" >&2
    exit 1
  fi
}

assert_fail() {
  if run_check "$1"; then
    echo "skills-check self-test: invalid fixture was accepted ($2)" >&2
    exit 1
  fi
}

# 1. Valid fixture
ok="$tmp/ok"
make_case "$ok"
assert_pass "$ok"

# 2. Name mismatch
c="$tmp/bad-name"
make_case "$c"
sed -i 's/^name: demo-skill/name: other-skill/' "$c/skills/demo-skill/SKILL.md"
assert_fail "$c" "name mismatch"

# 3. Missing license
c="$tmp/bad-license"
make_case "$c"
sed -i '/^license: MIT$/d' "$c/skills/demo-skill/SKILL.md"
assert_fail "$c" "missing license"

# 4. Description > 260 chars
c="$tmp/bad-desc"
make_case "$c"
long_desc="$(printf 'x%.0s' {1..261})"
sed -i "s/^description:.*/description: $long_desc/" "$c/skills/demo-skill/SKILL.md"
assert_fail "$c" "long description"

# 5. More than 40 lines
c="$tmp/bad-lines"
make_case "$c"
for i in $(seq 1 36); do echo "line $i" >> "$c/skills/demo-skill/SKILL.md"; done
assert_fail "$c" "too many lines"

# 6. Absolute home path
c="$tmp/bad-path"
make_case "$c"
echo "See /home/someone/project." >> "$c/skills/demo-skill/SKILL.md"
assert_fail "$c" "absolute home path"

# 7. Executable inside skills
c="$tmp/bad-exec"
make_case "$c"
printf '#!/bin/sh\necho hi\n' > "$c/skills/demo-skill/run.sh"
chmod +x "$c/skills/demo-skill/run.sh"
assert_fail "$c" "executable file"

echo "skills-check self-test: OK (7 fixtures)"
