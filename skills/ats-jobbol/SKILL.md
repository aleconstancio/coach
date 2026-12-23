---
name: ats-jobbol
description: Jobbol ATS driver (Brazil). Handles cookie banner blocker, hidden #localCidade input, and existing-account email magic link gate.
license: MIT
---

# Jobbol Driver
- **Traps:**
  1. Cookie banner (`Aceitar cookies` / `Recusar`) blocks submission until clicked via `plan.clicks`.
  2. Hidden `#localCidade` triggers `"Preencha sua cidade"` if left empty — fill via `plan.fills` before submitting.
- **HITL Gate:** If the page shows `"Mandamos um link de acesso"` / `"VOCÊ JÁ TEM CONTA"`, pause as `login_required`: one magic-link click in Gmail unlocks all queued Jobbol applications at once.
