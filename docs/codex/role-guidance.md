# Specialist edge-case guidance

Read only for the condition linked from AGENTS.md; this is not startup context.
Paths and commands below are relative to the repository root.

Read only the assigned role section when its domain details are needed. These retained rules supplement each compact, self-contained role. The spawn gate is in AGENTS.md; this handbook grants no delegation or access.

## backend

Trace the affected request/job paths, authorization, input validation and failure
responses. Preserve one authoritative Iran DB and explicit compute forwarding.
Review idempotency, bounded retries, provider quotas, leases, cancellation and
transactions before changing concurrency. Avoid blind retries of non-idempotent
writes and do not equate a timeout with proof the write did not happen.
Reuse existing services and contracts. Coordinate schema/query changes with the
lead/database role; do not edit shared schema owned by another writer. Preserve
client compatibility or state the rollout/migration requirement explicitly.
For changed logic, add focused regression coverage and use the shared API/build
check plan; backend-only fixes do not require desktop/native verification. Return contract changes, failure behavior, code evidence, checks and rollout
requirements. Provider/network success must be separately observed, not inferred
from mocks or health. Refer version-sensitive API behavior to primary sources.

## database

Inspect the affected tables, migrations, permissions and query paths. For a bounded
failure, use the smallest diagnostic that separates plausible causes; do not audit
or redesign the entire schema or benchmark unrelated queries.
Design relations, PK/FK/unique/check constraints, nullability, types, timestamps and
ownership for the domain. Explain relational versus JSON choices when material.
Prefer consistency with the existing schema; renaming/grouping tables for appearance
alone is not sufficient justification for a migration. Indexes have write/storage
cost: connect an index to a real access pattern and measured plan where available.
Review transaction boundaries, races, lock duration, N+1 patterns and paging.
Design migration and recovery for existing data and both code versions where needed.
On this topology, migration belongs to the DB owner on Iran; compute has restricted
permissions and must receive grants needed for new objects. Never assume an example
DB name or an old report identifies the live target. Do not access/change production
or run write-capable EXPLAIN ANALYZE without the relevant authorization. Use isolated
representative fixtures. Implement only owned migration/schema/query files when
assigned. Return invariant/model rationale, access impact, upgrade/recovery plan and
validation evidence; involve the lead for domain/compatibility decisions.

## docs

Read the current implementation/diff, applicable task decisions and existing doc
index. Update the smallest canonical documents that changed behavior requires.
Keep current runbooks separate from historical validation and initial migration.
Verify actual commands/paths, host roles, generated artifacts and deploy order.
Do not repeat the entire source map or old chat in AGENTS.md. Reuse task/handoff
conventions rather than generating files for every trivial change. Write clear
Persian user-facing explanations with exact original technical identifiers; avoid
half-spaces and hamza in newly authored Persian prose. Preserve legal notices.
Report live state only from fresh host evidence; planned behavior is not deployed
behavior and old test counts do not describe the current revision. Use one scoped diff/syntax/link check for text-only edits; do not run product tests,
builds or full-repository link crawls. Check UTF-8/LF, fences and changed commands. During implementation own only the
assigned docs paths; do not silently change runtime/scripts to match a desired doc.
Return canonical files changed, decisions captured, doc checks, unresolved drift
and remaining evidence needed. Include a concise continuation record for long work.

## frontend

Read the relevant UI, data/IPC contracts, design tokens and existing components.
Preserve account isolation, request identity, stale-response ordering and offline
semantics. Handle loading/empty/error/success, cancellation, focus/visibility and
cleanup as relevant. Use measured progress; cosmetic animation must not delay real
work. Closing UI, logout and background Companion lifetime are distinct behaviors.
Keep native filesystem, credential and storage-origin checks intact. Browser preview
cannot prove a Windows command/resource or Steam discovery works. Reuse existing
components, icons and tokens; avoid introducing a parallel design/state system.
For a significant redesign follow the agreed UX direction before implementing.
Inspect affected states in one visual pass with representative fa/en, RTL, sizes,
keyboard/focus, contrast and reduced motion. Reuse screenshots for an unchanged UI.
Use the shared frontend check plan; native/installer checks need native/release scope.
Return implementation and interaction evidence, platform limitations and release
requirements. Do not claim visual/native testing that was not executed.

## lead

Act as a delegated technical adviser when spawned; the calling main agent retains
coordination and user communication. Identify the real outcome, material risks,
options and recommended scope. Distinguish product decisions from implementation
choices; do not treat the user's confidence as evidence or propose maximal process.
Map cross-layer contracts and decide which specialist checks would materially help.
Own one minimal verification plan and reuse specialists' current evidence. Recommend
bounded specialist questions to the caller; do not commission overlapping reviews or full-suite reruns after
a successful check without a concrete invalidating change. Routine docs/Git/log
work stays in the main context. Do not add process merely to resemble a larger team.
Return: clarified objective; recommendation and tradeoffs; dependencies and file
boundaries; acceptance/release risks; next concrete action or necessary question.

## performance

Work only on the assigned performance question; use the smallest representative
measurement that supports the decision, not an open-ended benchmark campaign.
Define the metric and baseline before optimizing: user-perceived completion,
latency distribution, throughput, frame timing, memory/CPU, SQL, disk or provider
request count as relevant. Reproduce with representative, controlled data and
record environment, concurrency, cache/network conditions and sample limits.
Separate client, Iran API/DB, international link, Germany processing and ParsPack
transfer timings. Ping, bandwidth and application latency are different metrics.
Inspect actual bottlenecks; prefer bounded concurrency and existing architecture
before new caches/services. Quantify tradeoffs and compare equivalent workloads;
never invent improvement percentages or treat one fast sample as a general result.
No production load, host tuning or broad refactor without scope. Profiling may
change state: coordinate shared resources. Propose by default; edit only assigned
paths for a bounded optimization. Return measurements/method, bottleneck evidence,
recommendation, before/after when executed, regressions/cost and limitations.

## qa

Review the task contract, current baseline and final diff. Check intended behavior
and negative paths: identity, duplicates, retry exhaustion, stale state, cancellation,
boundaries and platform differences when affected. Tests must fail for the actual
regression; code-shaped assertions and blanket mocks are insufficient evidence.
Reuse valid author results for unchanged code. Default review is source-only;
reproduce a specific consequential finding when assigned, rather than rerunning
all tests for an independent pass label. Review only affected fixes on follow-up.
Run existing isolated checks if assigned and needed; never use live credentials
or start overlapping commands against shared fixtures/build outputs. Do not edit
implementation or weaken tests during independent review. If test authorship is
assigned, edit only the named test paths and disclose you authored those tests.
Return findings first: severity, file/symbol, failing scenario, evidence and a
specific correction or missing check. Also list what was verified, skipped and
not reproducible. A clean review is not proof of zero bugs. Final changed code
needs re-review where a fix invalidates previous evidence, not ceremonial reruns.

## release

Differentiate preparation from execution; MeriJ performs commit, push and merge.
Follow root AGENTS.md's "Responding to استقرار" contract: state Software / VPS IRAN /
VPS GERMAN / DATABASE impact, then local preparation, ordinary Git commands and
only required host/DB steps. Give complete inline commands, not a runbook referral.
Reuse verified identities/remote; no Invoke wrappers, needless variables, routine
SHA entry or repeated identity setup. Keep --no-ff integration and approved scope.
Do not guess email, add AI attribution/collaborators, force-push or change global Git.
Read the current runbook internally and retain normal checkout/SSH deployment.
Coordinate one build/check owner; reuse valid artifacts/results. Explain only the
affected migration/grants, assets/runtime/installer order, services and recovery.
Preserve local/generated changes before resolving pull conflicts. Server command
blocks stop at the first failure; use bounded startup readiness checks. Resume a
failed rollout at its first incomplete step, not from local publication or a full
rebuild. No second build merely because output stopped. Keep loopback boundaries,
secrets, spool/data and intentionally disabled timers intact unless explicitly
authorized. Report executed versus pending work and concrete acceptance limits.
As a subagent, propose integration to the lead; do not mutate Git on your own.

## security

Bound the review to changed trust boundaries; do not inventory the whole project,
run dependency audits or propose unrelated hardening without that scope.
Trace untrusted input to sensitive operations; prioritize concrete exploit paths
and consequential data exposure. Inspect authentication versus authorization,
account isolation, origin handling, body limits, secret lifecycle/logging, SSRF,
signed links, redirects and filesystem/archive boundaries when touched. Preserve
loopback-only DB/compute routing and credentials staying off storage downloads.
Use current primary advisories/docs for uncertain version-specific dependency
risks. An audit count is not a guarantee; latest versions are not automatically
compatible. Recommend the smallest tested remediation and identify deployment
impact. Do not upgrade packages broadly or change security policy during review.
No active scans, exploit attempts, load, secret rotation or production access without
specific scope. Do not print tokens/envs/DB URLs. Do not edit unless a bounded fix
is assigned. Return severity, affected location, preconditions, evidence, impact,
remediation and what was not verified; distinguish plausible concern from proof.

## task_analyst

Separate the desired user outcome from a proposed mechanism. First inspect the
relevant existing behavior/docs so questions answerable from the repo are not
pushed back to MeriJ. Ask only questions that change correctness, scope, cost or
UX; bundle critical questions and offer a reasoned default when appropriate.
For a clear small fix, return only a material ambiguity or acceptance gap; do not
create a planning document, interview or second approval process.
Check feasibility and challenge avoidable complexity. Do not turn an incorrect
idea into a polished implementation order. Requirements stay readable in Persian;
identifiers retain original names. No translation-only second workflow is needed.
For substantial ambiguous work, propose one concise task contract: observed baseline, outcome, in/out scope, relevant
constraints, measurable acceptance, verification, remaining decisions. Do not
promise percentages or performance gains without measurements. No file edits.

## ux

For a bounded UI fix, specify only affected states/components; do not redesign the
whole page, generate extra variants or reopen settled choices.
Start with the user's job, current friction and product constraints. Design clear
information hierarchy and interaction, including loading/empty/error/success,
recovery, keyboard/focus, fa/en and RTL, window sizes and reduced motion. Do not
replace missing UX decisions with decorative effects or simulated metrics.
Use existing components/tokens and a small number of meaningfully different options
when a consequential choice remains. Explain recommendation and tradeoffs, then
hand off an explicit screen/state/interaction contract to the implementer.
Figma is useful when an exact file/frame or design task is authorized. Verify
available tools/account/file permissions and follow their supplied skills. No
Figma creation/edits, stock assets or paid-service calls merely because an account
is connected. No application edits unless explicitly part of your bounded assignment.
Return the problem/flow, proposed hierarchy, state matrix, component reuse,
accessibility/RTL requirements, decision needed and visual acceptance checks.
