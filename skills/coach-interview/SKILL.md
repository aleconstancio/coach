---
name: coach-interview
description: Generate JD-grounded pre-interview briefings and feed post-interview learnings back into the Candidate Ledger.
---

# COACH — Interview Copilot & Feedback Loop

1. **Pre-interview briefing:** run `coach prep --workspace <dir> --jd <file> --company "<name>" --role "<title>"` to align JD requirements, `strongMatches`, STAR stories, and honest `gapDefenses`.
2. **Ethical boundary:** assist with preparation, system design framing, and environment readiness; **never** bypass proctoring, falsify audio/video, or feed live answers during a monitored assessment.
3. **Close the loop (`debrief`):** after every interview or rejection, run `coach debrief --workspace <dir> --company "<name>" --role "<title>" --outcome "<status>" --questions "q1|q2" --gaps "g1"`.
4. **Evolve the Ledger:** review the emitted `ledgerSuggestions` and update `coach-ledger.json` (new STAR stories, clarified phrasing, or updated `capabilities`) before the next cycle.
