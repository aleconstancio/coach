---
name: coach-onboarding
description: Build a Candidate Ledger from scratch by interviewing the user and ingesting existing CVs, repos, and constraints.
---

# COACH — Onboarding & Candidate Ledger

1. **Initialize workspace:** run `coach init --workspace <dir>` to create `coach-ledger.json`.
2. **Extract facts first:** read any existing CV, portfolio, or GitHub repos in the workspace before asking redundant questions.
3. **Separate truth tiers explicitly:**
   - `capabilities.production`: shipped systems, databases, languages, and leadership outcomes with concrete evidence.
   - `capabilities.functional`: tools studied or used in limited scope (declare honestly when asked).
   - `capabilities.neverClaim`: stacks or seniority claims the candidate explicitly rejects so `coach validate` and `coach build` block accidental hallucinations.
4. **Capture STAR stories early:** record 3–6 concrete stories in `stories[]` with `tags` (e.g., `sql`, `migration`, `leadership`, `hitl`) so `coach prep` can retrieve them per interview.
5. **Isolate sensitive PII:** never store tax IDs (`COACH_TAX_ID` / `CARREIRA_CPF`) or street addresses inside `coach-ledger.json`; keep them in environment variables or gitignored `.env` files.
6. **Verify:** run `coach validate --workspace <dir>` until `valid: true`.
