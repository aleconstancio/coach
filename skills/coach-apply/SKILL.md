---
name: coach-apply
description: Semantic CDP browser protocol (inspect -> score -> act -> human gate -> commit with evidence).
---

# COACH — Semantic Browser Application Protocol

1. **Inspect before clicking:** run `coach inspect <url>` to obtain clean JSON of visible controls, buttons, and active gates (`expired`, `cloudflare_wait`, `human_gate_captcha`, `login_required`).
2. **Fill deterministically:** run `coach act <url> --workspace <dir> --cv <pdf>` to populate contact fields, URLs, runtime vault PII, and file uploads without guessing raw DOM selectors.
3. **Respect the Human-in-the-Loop (HITL) boundary:**
   - Answer open questions strictly from `coach-ledger.json` (`answers` + `capabilities`). Never invent experience.
   - **Pause and hand back to the user** on CAPTCHAs, 2FA/email codes, audio/video steps, or missing personal data.
4. **Commit only with proof:** never mark `Applied` without final confirmation evidence. Record via `coach track upsert --company ... --role ... --status Applied --evidence "<confirmation>"`.
