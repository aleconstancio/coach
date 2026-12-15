---
name: coach-apply
description: JIT semantic CDP browser protocol (3-layer inspect -> section-batch act -> HITL diff -> checkpoint -> commit with evidence).
---

# COACH — JIT Browser Application Protocol

1. **Three-Layer Inspection (`inspect`):** run `coach inspect <url>` first to capture pruned `axTree` + DOM controls + active gates (`expired`, `cloudflare_wait`, `human_gate_captcha`, `login_required`). Pass `--screenshot <path>` only on opaque custom widgets.
2. **Batch Section Execution (`act`):** use cached ATS playbooks (`coach playbook show <ats>`) plus an optional `--plan <plan.json>` to fill an entire form section in one deterministic pass (`coach act <url> --workspace <dir> --cv <pdf> [--plan <plan.json>]`).
3. **Self-Healing (`deopt`):** if `selfHealRequired` is non-empty, inspect the failing field, resolve the updated selector, and persist it via `coach playbook save <ats> --file <map.json>`.
4. **Anti-Fatigue HITL Diff:** present **only** `reviewRequired` (`inferred`, `openQuestions`, `disclosures`, `selfHealRequired`) and active `gates` to the user — never ask the human to manually verify 40 objective contact fields. Pause on CAPTCHA, 2FA, audio/video, or missing vault facts.
5. **Durable Checkpoints:** if a human pause risks ATS session timeout, run `coach checkpoint save <id> --url <url> [--plan <plan.json>]` and `coach session save`.
6. **Commit with Proof:** record `Applied` only after final confirmation via `coach track upsert --company ... --role ... --status Applied --evidence "<confirmation>"`.
