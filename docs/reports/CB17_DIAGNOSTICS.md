# ClaudeBase 1.7 diagnostics and Developer Mode evaluation

## Registration and trust

PASS. The active Codex client discovered cb_health and returned stale history. The supported CLI command `rtk proxy codex mcp get cb_diagnostics` confirmed the existing enabled STDIO registration for scripts/diagnostics.mjs. No configuration edits or Desktop restart. Follow [setup](../DIAGNOSTICS-1.6.md) on a new machine. Reconnect a cached client to pick up new filters.

The independent Node process uses the official MCP SDK. It reads two local 1 MiB JSONL generations and contacts the Windows app through an authenticated named pipe. The profile ACL is the trust boundary. Same-account software can access local state. No shell, remote debugging, model or file mutation tools. Normal events batch for up to 200 ms or 64 records. Errors flush immediately. OS or disk failure can still lose evidence.

## Reproduce and inspect

Run from the repository with Node 26 and the installed dependencies.

```powershell
rtk proxy node --import tsx --test tests/telemetry.test.ts
rtk proxy node tests/diagnostics.mjs release/ClaudeBase-1.7-rc1/ClaudeBase.exe --cancel-startup
```

1. In an isolated profile start with cb_health. Unavailable precedes launch, live requires a valid summary, stale means only history is available. Journal rows are always historical.
2. Attempt a missing-transcript resume and dispatch a renderer error in the test profile. Inspect cb_get_errors, then cb_get_ipc_trace by correlationId to pair the request with the failure. Use cb_get_sessions and cb_get_logs by sessionId. A queue marker and drop share a taskId. Queue and runtime task IDs are independent, so correlate across stages by sessionId.
3. Repeat after fixes. Filter by taskId or provider in addition to existing filters. Provider denotes the emitting runtime (claude-code or claudebase), not the upstream model gateway. Default 15 rows, maximum 40. Use next as offset. New events can shift offsets.

## Evidence

- FAIL before fix. An incomplete JSON line swallowed the first error on restart. PASS after separating a torn tail before appending. All 3 telemetry tests passed including rotation, payload exclusion, forged fields and unauthenticated pipe rejection.
- PASS. Independent STDIO client discovered six tools. The isolated health fixture proved top-level and nested unknown values were discarded. The packaged 1.7 RC1 exposed live aggregate health. The induced IPC failure had two correlated entries. Recovery metadata survived rejected resume. Logs retained the failure after dedicated app exit with code 17. Queue telemetry was injected through the renderer API for filtering tests. No synthetic model responses or provider calls.
- FAIL on packaged 1.6 RC3 and PASS on rebuilt 1.7 RC1. Stopping a resume before launch cleared an unrelated recovery marker on RC3. RC1 retained it and recorded stopped with no CLI spawn event. PASS for separate Full access rejection on background, Manager and Side Chat, with a matching IPC failure for each.
- PASS single rebuilt RC1 sample. Fresh disposable profile with Playwright, launch to prompt 976 ms, 100 sequential prefs IPC median 0.20 ms and p95 0.60 ms, 50 main 10 ms timers p95 drift 6.18 ms. Four processes, 539 MiB aggregate working set at health sample. No inference about improvements.
- SKIPPED interactive cb_screenshot disclosure. Only run with --attended-capture when a person can inspect and approve the isolated window. The test no longer simulates consent or writes an image. The app asks for each capture. Do not share private images.

## M10

PASS evaluation. Reuse cb_health for build, process, CPU, memory, queue count, active IDs and guest flags. An optional read-only settings view can refresh on demand and show recent sanitized errors with correlation IDs. Avoid periodic polling, automatic screenshots, persistent exports or arbitrary command execution. SKIPPED additional UI and duplicate tools. NOT VERIFIED gateway attribution, cross-account isolation and attended capture.
