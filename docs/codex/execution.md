# Scoped decisions and efficient execution

Read only for the condition linked from AGENTS.md; this is not startup context.
Paths and commands below are relative to the repository root.

## Start and resume from evidence

- At task start and after a meaningful pause, check the actual repository root,
  branch/HEAD and relevant working changes. Re-read affected files before editing;
  an old chat, restored worktree or remembered plan is not current source truth.
- Check applicable global/nested instructions. Read only the source and docs the
  task needs. Resolve discrepancies explicitly; never erase user changes or
  silently switch branches, stash, reset or clean to manufacture a clean state.
- Use `docs/README.md` to locate guidance when needed: `docs/HANDOFF.md` for current
  context, `docs/two-vps-architecture.fa.md` for service boundaries,
  `docs/deployment-ubuntu.md` for deployment, and the feature's own contract/tests.
  Verify dates and source behavior; old validation reports are historical.
- Distinguish observations, inferences and unknowns. Before a diagnostic, state
  the question it will answer. Repeating the same failed test needs a changed
  hypothesis, input or measurement. Never promise a root cause without evidence.

## Decide before substantial implementation

- Treat user-proposed implementations as hypotheses. Separate the desired outcome
  from the suggested mechanism. Explain material problems, evidence, alternatives
  and tradeoffs; confidence or insistence is not technical evidence. Do not
  manufacture objections to routine choices or keep debating a settled tradeoff.
- For ambiguous work, clarify only decisions that affect scope, correctness,
  design, cost or risk and cannot be resolved from available sources. Research
  version-sensitive or uncertain claims in primary documentation. Routine local
  facts should come from the repo and tools, not unnecessary web searches.
- Discussion/research/design-only requests do not authorize application edits or
  deployment. For a substantial feature, UI redesign, schema or architecture
  change, present scope, recommendation and acceptance criteria for agreement
  before implementation. Existing explicit agreement carries forward.
- After agreement, complete the authorized implementation, relevant checks and
  fixes without permission requests for each file, reversible edit or test. Ask
  again only for a material scope change or an unresolved consequential choice.
- Small explicit fixes need proportional investigation and verification, not a
  mandatory committee or new planning documents. A bug fix is not permission to
  refactor unrelated modules or upgrade every dependency.

## Efficient execution and token use

- Treat MeriJ's time and token budget as constraints. Each read, tool call,
  delegation and check must resolve a specific remaining question. Reuse current
  evidence for unchanged code/environment; do not repeatedly read instructions,
  rescan the repository, dump long logs or rediscover another agent's findings.
- Choose the smallest verification plan before running commands. Run the relevant
  regression checks and required typecheck/build once when the change is ready.
  Do not automatically climb from focused tests to full suites and back again.
  A passed suite already covers its individual tests; do not rerun them for a
  cleaner report. Repeat only checks invalidated by a substantive change or failure.
- Text/instruction-only edits normally need diff, link or syntax inspection, not
  application tests, dependency installation, builds, installers or live probes.
  Do not add speculative edge cases or cosmetic edits after validation merely to
  justify another verification round. Keep assertions and consequential checks.
- The lead owns one shared check plan and concise evidence record. Reviewers
  inspect the assigned diff by default; they do not duplicate the author's tests
  unless a concrete finding needs independent reproduction. Re-review only the
  affected fix, not the entire task. Do not launch agents for routine docs/Git/log
  interpretation or create task reports when the existing context is sufficient.
- Batch independent reads and return bounded output. Stop once acceptance and
  required checks are satisfied. If MeriJ stops or declines further tests, respect
  that decision, report the verification limit and do not retry through another
  tool or permission route. Do not hide failures or claim unexecuted checks passed.
