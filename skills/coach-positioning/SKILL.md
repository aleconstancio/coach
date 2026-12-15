---
name: coach-positioning
description: Unify candidate positioning, compile strictly 1-page v3 CV PDFs, and keep site/LinkedIn/outreach aligned with the Ledger.
---

# COACH — Positioning & CV Compiler

1. **Lead with role identity, not tool lists:** define 1–3 clear `tracks[]` in `coach-ledger.json` (e.g., Software & Data, Backend, Applied AI). Put database/cloud tooling in `skillGroups[]`, not the opening headline.
2. **Compile from Ledger:** run `coach build --workspace <dir>` to render 1-page `v3` PDFs via headless Chromium and enforce `pdfinfo` page count (`pages === 1`) and `neverClaim` lint.
3. **Eliminate drift:** whenever positioning, metrics, or stories change, update `coach-ledger.json` first and recompile PDFs rather than hand-editing detached Markdown files.
4. **Inspect visually:** review compiled PDFs before distributing them to recruiters or portals.
