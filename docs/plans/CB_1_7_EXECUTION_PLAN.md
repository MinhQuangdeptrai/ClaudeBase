# ClaudeBase 1.7 execution plan

Baseline bdefed8 on codex/cb17-reliability is RC3 including direct session deletion. RC2 dc42419 introduced foreground Full access and refreshed tools. RC2 archive hash matched the supplied digest. No Graphify output found. Preserve README.md and local changes in tests/{desktop.ts,compatibility.ts,live-files.mjs}. Build only to a new folder. Baseline typecheck PASS, unit 35 PASS and 2 opt-in SKIPPED.

|Order|Dependency|Work and exit test|
|---|---|---|
|P0 M0|checkout|Verify versions, archive, tests and registration. Preserve original artifacts.|
|P0 M1 / M13|M0|Test STDIO discovery, restricted pipe, correlation on failed resume, stale recovery, redaction, no silent screenshot. Review app/guest and permission boundaries.|
|P0 M2 / M3|M0|Separate disposable GUI checks from paid requests. Exercise foreground modes, rejected background grants, deletion, view changes, queue and error diagnostics. Never synthesize live replies.|
|P1 M4 / M5 / M8|M0|Local dynamic page tests, cancellation and recovery without replay. Verify exclusive ownership, no stale actions.|
|P1 M6 / M7|M0, final build|Compare identical isolated startup, IPC, resource and renderer probes. Exercise file views and history. Avoid cache changes without evidence.|
|P2 M9–11|P0 budget|Document boundaries and optional read-only developer surfaces. M12 skipped.|
|P0 M14|changes and review|Typecheck, tests, audit, formatting, Windows package, disposable live UI with random form challenge, file check, cancellation, restart. Record failures via MCP. Hold release on blockers.|
|P0 M15|M14|Report exact outcomes, checksums, rollback, commits, verify disk and workload safety before any delayed non-forcing shutdown.|

Risks include provider availability, paid tool turns, shared account policy, stale native processes, test drift and dirty fixtures. Keep policy and hooks, constrain live work to local test pages and scratch files, no signed-in pages. Preserve evidence and stop paid retries on repeat failure.
