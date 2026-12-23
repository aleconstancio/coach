---
name: coach-interview
description: Generate JD-grounded pre-interview briefings and record post-interview learnings as Ledger suggestions.
license: MIT
---
# COACH — Interview Copilot & Debrief

1. **Pre-interview briefing:** run `coach prep --workspace <dir> --jd <file> --company "<name>" --role "<title>"` to align JD requirements, `strongMatches`, STAR stories, and honest `gapDefenses`.
2. **Ethical boundary:** assist with preparation, system design framing, and environment readiness; **never** bypass proctoring, falsify audio/video, or feed live answers during a monitored assessment.
3. **Record the loop (`debrief`):** after every interview or rejection, run `coach debrief --workspace <dir> --company "<name>" --role "<title>" --outcome "<status>" --questions "q1|q2" --gaps "g1"`.
4. **Debrief não altera o ledger sozinho:** ele grava `.coach/debriefs.jsonl` com `ledgerSuggestions`; o humano/agente revisa e aplica manualmente em `coach-ledger.json` (stories, phrasing, capabilities) antes do próximo ciclo.
