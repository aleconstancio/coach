---
name: ats-gupy
description: Gupy ATS driver (Brazil). Profile-first portal with multi-step screening, radio groups, and immediate /reproved knockout detection.
license: MIT
---

# Gupy Driver
- **Traps:**
  1. `/reproved` in the URL or `"não avançou nesta etapa"` means immediate knockout (`outcome: "rejected_knockout"`) — record **`Rejected`**, NEVER `Applied`.
  2. Screening radio questions (`name="question-..."`) should be selected via `coach act --plan` `radios: [{ name, labelContains }]` + `clicks: [{ text: "Salvar e continuar" }]`.
- **HITL Gate:** Pause on behavioral/fit tests and final submit (`Candidatura finalizada!` confirms real submission).
