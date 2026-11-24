# Responding to استقرار

Read only for the condition linked from AGENTS.md; this is not startup context.
Paths and commands below are relative to the repository root.

Consult the [current deployment runbook](../deployment-ubuntu.md) internally.

- A fresh deployment request, even only the word "استقرار", requires complete,
  directly executable Persian instructions in the reply. Read the canonical runbook
  internally; do not substitute a document reference or link for the actual steps.
- First state the impact for all four areas: Software (نرم افزار), VPS IRAN,
  VPS GERMAN and DATABASE. Distinguish code/schema changes from required publication:
  desktop assets can require Iran deployment even without an API logic change.
- Then give steps in this order: MeriJ's local computer/preparation, simple Git
  commit/push/merge commands, then only the affected VPS/DB operations in dependency
  order. Clearly label each machine; migrations and owner maintenance belong to Iran.
  Omit unrelated hosts, tests, builds, migrations, reinstalls and service restarts.
- Use plain commands with the actual branch and paths. Shell deployment blocks
  must stop on the first failed step, e.g. with `&&`; do not let a failed pull/build
  proceed into release preparation or restart. Keep necessary startup readiness
  checks bounded; a successful service start need not mean its port is ready yet.
- For an in-progress rollout or supplied terminal log, identify completed/failed
  steps and resume at the first incomplete step. Do not restart Git publication,
  rebuild a successful stage or repeat a deployment on a healthy host. Preserve
  conflicting local/generated files before resolving them; no broad reset/clean.
- Preparing these instructions does not authorize the agent to perform MeriJ's
  Git operations or live deployment. Report what remains for him to execute.
