# ClaudeBase 2.0 RC1 — Unified Intelligence Workspace

## Baseline and migration

The 1.9 composer called useAgy.resume(cwd), which chose the last AGY thread for the folder and hid the Claude main view. Claude uses SDK sessionId/resume and paged native JSONL via a worker. AGY uses a new supervised ACP transport per turn and session/new or session/load with its own UUID. Preferences and renderer caches had no shared timeline. Native compaction and usage events describe only their own context. Graphify local AST inspection of the baseline found 640 nodes and 1,634 edges. Baseline tests ran on Windows with Node 26.13.1, 44 passed and two skipped.

Retain the Claude workspace and tab key for compatibility. Add an independent conversation UUID in profile SQLite. Associate the tab with a separate local AGY handle and verified native ACP ID. Import native history on demand. Never rewrite native history on migration. Keep legacy standalone AGY threads accessible. Manager and Side Chat stay outside main handoff and memory capture. Retain CLI-specific environment filters, approval paths, one writer per project and IPC sender checks. A selector change is not an inference request.

## Rollback

With all instances closed, back up the entire application profile including preferences and SQLite sidecars, and native CLI stores before upgrading. Keep 1.9 in its own folder. Revert using the previous executable and pre-upgrade profile or build tag claudebase-pre-2.0. Keep the 2.0 profile for recovery of interleaving, assignments and memory. A rollback does not retract messages from provider or native history.
