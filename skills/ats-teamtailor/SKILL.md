---
name: ats-teamtailor
description: Teamtailor ATS driver. Handles hidden consent checkbox under cookie banner and email confirmation.
license: MIT
---
# Teamtailor Driver
- **Traps:** `#candidate_consent_given` is often hidden under cookie banner and causes silent 422 if unchecked.
- **HITL Gate:** Confirm email verification link post-submit.
