---
name: coach-positioning
description: Unify candidate positioning, compile strictly 1-page v3 CV PDFs, and sync portals (Indeed, LinkedIn, Gupy) before batch applications.
license: MIT
---
# COACH — Positioning, CV Compiler & Portal Sync

1. **Ficha única e PT-BR primeiro:** `coach-ledger.json` é a única fonte de verdade e a ficha nasce em PT-BR. Mantenha o currículo principal em português e use a track `lang: "en"` com PDF em inglês quando a vaga pedir.
2. **Lead with role identity, not tool lists:** define 1–3 clear `tracks[]` in `coach-ledger.json`. Put database/cloud tooling in `skillGroups[]`, not the opening headline.
3. **Compile from Ledger:** run `coach build --workspace <dir>` to render 1-page `v3` PDFs via headless Chromium and enforce `pages === 1` by reading the PDF page count, plus `neverClaim` lint on rendered text.
4. **Portal Profile Sync (before any new application batch):**
   - **Indeed (`profile.indeed.com`):** click `button[aria-label="Abrir opções de currículo"]` -> `[role="option"]` `"Substituir arquivo"` -> confirm `"Substituir currículo"` -> upload the compiled `v3` PDF.
   - **LinkedIn (`linkedin.com/in/<handle>/`):** click `[aria-label="Editar introdução"]` and `[aria-label="Editar sobre"]`; edit `dialog[open] [contenteditable="true"][aria-label="Título|Sobre"]` and save. Close/reload between modals if a post-save verification `<dialog open>` intercepts clicks.
   - **Gupy:** align "Sobre Mim", structured experiences, and skill pills before running Gupy batches.
   - Run `coach session save` once logins and profiles are synced.
5. **Eliminate drift:** update `coach-ledger.json` first and recompile PDFs rather than hand-editing detached Markdown files.
