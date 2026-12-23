---
name: ats-inhire
description: InHire ATS driver (Brazil). Handles react-dropdown-select, districtBr city re-render, and hCaptcha gate.
license: MIT
---
# InHire Driver
- **Traps:** Selecting country renames `district` to `districtBr`; `.react-dropdown-select` requires click -> type -> click option.
- **HITL Gate:** Always pause before hCaptcha and open question wizard (`Continuar inscrição`).
