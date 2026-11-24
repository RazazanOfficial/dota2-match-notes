# Verification, UI/native evidence and handoff

Read only for the condition linked from AGENTS.md; this is not startup context.
Paths and commands below are relative to the repository root.

- Define observable acceptance criteria. Select checks for the touched behavior
  and failure paths; add meaningful regression tests for changed logic where
  appropriate. Never weaken an assertion or alter unrelated behavior to get green.
- Verify scripts in the current package manifests. Known commands include
  `npm run test:desktop`, `npm run test -w @dota-notes/api`, `npm run typecheck`,
  `npm run api:build`, `npm run test:native-replay` and `npm run test:companion`.
  These are available commands, not a checklist to run on every task.
  Web/shared changes may require `npm test` and `npm run build`. Use committed
  lockfiles; reinstall dependencies when needed, not before every trivial task.
- For native/installer work on Windows, run
  `node apps/desktop/scripts/prepare-native.mjs` before selected full native tests
  require the Companion resource; run applicable Cargo checks and build an installer
  when requested or needed for release acceptance. Backend/docs fixes do not require
  a desktop installer. API/asset rollout precedes distributing its client.
- For UI, inspect affected actual states and representative window sizes, fa/en, keyboard and
  reduced motion; use Figma when it helps. Browser screenshots do not validate
  Windows IPC, installation, Steam paths or the background task.
- Run `git diff --check` and inspect final scope. Report commands, pass/fail/skip,
  environment and untested acceptance cases. An unrelated baseline failure blocks
  a clean release claim; record it without silently fixing unrelated code.
- Match docs to changed contracts. Finish with outcome, material choices,
  verification, remaining risks and release status. Keep progress updates concise;
  long investigations must surface new evidence or a concrete blocker.

## Figma and tool access

Figma و ابزار تصویر در تسک مرتبط استفاده می شوند؛ متصل بودن حساب مجوز ایجاد یا تغییر هر فایل نیست.
قابلیت خواندن طراحی با مجوز نوشتن آن جدا بررسی شود. برای UI فعلی، component و design token موجود دوباره ساخته نشوند.
Playwright ظاهر/رفتار browser را بررسی می کند؛ Tauri، نصب، Steam و GSI به شواهد Windows واقعی نیاز دارند.
پیکربندی مدل، permissions، MCP و حساب ها در این بسته overwrite نمی شود. حالت فقط خواندن یک بازبین در متن دستور، sandbox فقط خواندن ایجاد نمی کند.
