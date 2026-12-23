# ClaudeBase 1.8 RC1 release report

**PARTIAL** · Windows x64 · branch codex/cb18-runtime · based on 9ab073d (1.7 RC2, including the RC1 work and DeskDive). No production rollout, global MCP registration, credential reset, or computer shutdown. The previous releases and existing unrelated work are retained.

## Results

| Area | Status | Outcome |
| --- | --- | --- |
| M0–1 | PASS for observed paths | Baseline typecheck, 37 passing tests and two skipped. Verified real Manager overlap, independent Side Chat stop, native/Chat switching and Lua edit before enabling AGY. No new Manager engine. |
| M2–5 | PARTIAL | Real AGY 1.6.1 ACP chat, model list, streaming, native history and ConPTY. Corrected history-load IPC. Native-only capabilities, AGY image understanding and write approvals have remaining gaps in verification. |
| M6 | PASS for live overlap and both cancellations | Separate project locks, local execution IDs, independent files and results. Real process loss during history replay recovered. Invalid real credentials NOT VERIFIED. |
| M7–8 | PASS for local regression | Browser and file fixtures, provider-specific diagnostics, stale recovery, IPC rejection and release. AGY panel control UNSUPPORTED. |
| DeskDive | PASS for attended task | Prior false Ready came from conflating reservation and connection. Subsequent ordinary turns hit the deny rule. Guarded one-message launch now checks native registration, Default permission and ownership. Real observation, one click and session stop confirmed. Physical takeover and resume NOT VERIFIED live. |
| M9 | PASS for measurement | Five fresh/warm pairs. Median startup 1715/1724 ms. Idle working sets 408/405 MiB. Mixed 451–455 MiB. Historical input 169911 and 223513 exactly reconciled across five and six calls. Cache fields zero. Billing NOT VERIFIED. |
| M10 | PARTIAL | Typecheck, formatting and 44 tests PASS, zero FAIL. Two opt-in native cases SKIPPED including the loopback provider suite. Live GUI checks used six Claude and three AGY submissions including cancellations. No scripted assistant or provider answers. |
| M11–12 | Release evidence | Use the external SHA256 file and source-tree report for final ZIP verification. The archive cannot contain a digest of itself. |

See [architecture](../architecture/MULTI_RUNTIME_ARCHITECTURE.md), [capability matrix](../research/AGY_CAPABILITY_MATRIX.md), [isolation and DeskDive evidence](CB18_RUNTIME_ISOLATION.md), [performance](CB18_PERFORMANCE.md) and [execution plan](../plans/CB_1_8_EXECUTION_PLAN.md). Live checks predate the final guard and telemetry edits. No additional live prompt was spent on the final ZIP.

## Distribution and rollback

Extract the entire release/ClaudeBase-1.8-rc1-win32-x64.zip and launch ClaudeBase-1.8-rc1/ClaudeBase.exe. Check SHA-256 before launch. A digest verifies byte identity against the build record, not publisher identity. Use trusted folders and binaries. AGY runs in native Default mode. Claude foreground Full access remains independent. DeskDive can transmit desktop pixels to the configured provider and act outside the workspace. Keep local consent and takeover available. Do not infer a safe desktop from a stopped chat alone.

For rollback stop active turns, confirm desktop release, exit ClaudeBase, and launch the preserved 1.7 RC2 folder. Native histories remain with their CLIs. 1.7 cannot open AGY conversations. Back up local preferences before downgrading. Do not run both versions against one profile simultaneously.

## Checkpoints and next work

75e07b6 plan, 9ca6e1b desktop registration and attended harness, 940b236 native runtime and isolation, 46180d0 process-loss test, b3dd936 technical reports. No dependency upgrade. Recommended next milestone is a controlled AGY credential-failure, permission-denial, vision and multi-turn continuation matrix, plus an attended physical takeover test. Keep panel control disabled for AGY pending an authenticated session-scoped bridge.

## Final distribution verification PASS

Production package built on Windows x64. The ZIP is 167546922 bytes. Extracted to a new empty folder and matched the executable, application ASAR, supervisor, ConPTY module and DeskDive to the build output. EXE file version 1.8.0.1. No live.json, preferences.json or log files found in the extracted release.

Launched the extracted executable. PASS for tests/preflight18.mjs (verified bundle, Disconnected, no Ready or Disconnect, AGY detection, no inherited controls or running writer), tests/diagnostics.mjs with both cancellation and runtime checks, tests/agy-live.mjs in restore-only crash mode (actual child loss, recovered history and native input lock), tests/browser.mjs and tests/live-files.mjs. This digest section is external to the ZIP. Previous 1.7 archives retained.

### SHA-256

    5B38E2B36A3E38256128A77805BAB6E65E68D2A5980F2AF26348CBC07B533573  ClaudeBase-1.8-rc1/ClaudeBase.exe
    753B4ABED78F07867A746A20B591EF1680C8D6D4E5E4284D511954F728FB964F  ClaudeBase-1.8-rc1/resources/app.asar
    FF7FE5B3B340EAC72747353A224D079B76DD8A61615CE8B344DE3C9B38BA3CA8  ClaudeBase-1.8-rc1/resources/native/supervisor.exe
    6F9F7020538253A05368073FFDC0C824F06A67348DF6F9BBB1AB80FB03F1879E  ClaudeBase-1.8-rc1/resources/deskdive/deskdive.exe
    EE8F4E6F4DAD71939EECFDA11DE249400E34BFEFE4C8B48AF13F3B5476F4035B  ClaudeBase-1.8-rc1/resources/native/node-pty/prebuilds/win32-x64/conpty.node
    5DDD2B4DA78409BBBA230A5545E47FB9A87BA401095543B7E96F0D48682F51A8  ClaudeBase-1.8-rc1-win32-x64.zip
