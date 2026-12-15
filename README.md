# COACH — Agentic Career Operating Engine

Standalone, zero-PII end-to-end career engine and portable skill suite for coding agents.

## Architecture (1 Ledger, 4 Closed Loops)

1. **Candidate Ledger (`coach init`, `coach validate`):** single source of truth for verifiable claims, metrics, STAR stories, production vs functional capabilities, `never_claim` guardrails, and runtime-only PII vault references.
2. **CV & Artifact Compiler (`coach build`):** compiles strictly 1-page `v3` PDFs (Markdown -> HTML -> headless Chromium + `pdfinfo` check) and tailored per-JD variants without inventing facts.
3. **Honest Discovery & Funnel Store (`coach score`, `coach track`, `coach export-md`):** scores job descriptions against the Ledger (`hard_blockers`, `strong_matches`, `transferable_gaps`) and tracks state transitions in typed JSONL with mandatory submission evidence.
4. **Semantic Browser Protocol (`coach inspect`, `coach act`, `coach gate`, `coach commit`):** translates live ATS DOMs over CDP (`9222`) into clean semantic control JSON, performs deterministic widget fills, and pauses on human gates (CAPTCHA, 2FA, audio/video, missing personal facts).
5. **Interview Copilot (`coach prep`, `coach debrief`):** generates focused pre-interview briefings from JD + gaps + STAR stories and feeds post-interview learnings back into the Ledger.

## Quick Start

```bash
coach init --workspace ./my-career
coach validate --workspace ./my-career
coach build --workspace ./my-career
coach score --workspace ./my-career --jd ./jd.txt
coach prep --workspace ./my-career --jd ./jd.txt --company "Acme" --role "Data Engineer"
```
