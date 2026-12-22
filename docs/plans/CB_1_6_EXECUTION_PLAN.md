# ClaudeBase 1.6 execution plan

Base 6420b00, private recovery stash ff3dd48, branch codex/cb16-diagnostics. Existing 1.5.1 panel, inline diff, view and session work is part of the input. Baseline native-enabled tests 35/35, typecheck clean. No Graphify output found. Main owns IPC, workspace locks, preferences and one isolated WebContentsView. Renderer owns queue and presentation. Engine starts one SDK/CLI turn, ConPTY owns interactive mode separately.

1. P0 M1–3. Add bounded metadata-only JSONL and authenticated local live queries. Use installed official TypeScript SDK over stdio, register with Codex CLI, test with protocol client online and offline. Reject sensitive raw errors, payloads, URLs and arbitrary paths. Confirm every screenshot locally.
2. P0 M4. Use isolated packaged app to reproduce failure paths, correlate IPC and check crash persistence before fixes. Preserve native permissions, cancellation and single writer rules.
3. P1 M5–9. Extend existing Playwright fixtures and panel tools. Test navigation, input, page capture, grant revocation, interrupted sessions without replay, measure comparable runs. Avoid public debugging ports, provider rewrites or a new automation engine. Respect single-tab limits.
4. P2 M10. Compare documented public behavior only. Skip optional M11. P0 M12–14. Run native tests, typecheck, package, inspect diff and security boundaries, record measured limitations and commits. Check workloads before shutdown. Preserve work if unsafe.

Acceptance requires actual protocol discovery, offline diagnostics after termination, identifiable errors without user data, no external browser substitution, no duplicated turns and reproducible test evidence. Unverified areas must remain explicit.
