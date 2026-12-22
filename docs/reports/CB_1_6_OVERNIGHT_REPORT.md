# ClaudeBase 1.6.0-rc.1 overnight report

**PARTIAL — Đã có bản Windows thử nghiệm, chưa nên thay bản ổn định.** 37/37 bài kiểm thử đạt. Codex đã đăng ký sáu công cụ chẩn đoán. Đã sửa lỗi mất dấu phiên cũ khi mở lại một phiên thiếu lịch sử. Ứng dụng khôi phục sau khi bị ngắt mà không gửi lại tác vụ. Browser tích hợp nhận lệnh và trả ảnh thật qua Claude Code CLI trong thử nghiệm cục bộ. Chưa xác minh với nhà cung cấp thực, chưa hỗ trợ nhiều tab web hay điều khiển Browser từ Native CLI. Không cài Claude Desktop và không khởi động lại Codex.

## Scope and baseline

Windows x64, Node 26.13.1, Claude Code 2.1.355, Agent SDK 0.3.355, MCP SDK 1.32.3. Main started at 6420b00 with 26 modified and five untracked paths, including 1.5.1 session, web, diff and test work. A private Git stash ff3dd486da8354775dfbdca151df2dc3063e7e3e was immediately reapplied and retained for recovery. Do not pop it over this branch. No Graphify output was found. Baseline typecheck and 35 native-enabled tests passed (19.943 s).

Branch `codex/cb16-diagnostics`. 50124d0 records the [plan](../plans/CB_1_6_EXECUTION_PLAN.md). ab8d214 isolates the pre-existing 1.5.1 implementation prerequisites. b787573 adds the logging, diagnostics and recovery changes. b4ae600 adds the browser, validation and documentation changes. This report is committed separately. Compare ab8d214..b4ae600 for the mission changes. The existing README.md, tests/compatibility.ts, tests/desktop.ts and tests/live-files.mjs edits were left unstaged and matched the recovery snapshot. Some fixture runs use these local versions.

## Architecture and milestones

|Milestone|Result and evidence|
|---|---|
|M0|PASS. Reviewed main and sandboxed renderer, IPC validation, CLI/SDK lifecycle, ConPTY ownership, browser isolation, existing local audit, session locks and tests.|
|M1|PASS for core telemetry. Fixed metadata schema, bounded batching, two JSONL generations, error flush, task and request correlation, queue, CLI and browser transitions. No per-token logs. Stack frames retain numeric positions only.|
|M2|PASS for six required tools. Official SDK, independent STDIO, authenticated Windows named pipe, capped replies and offline journal. Health includes aggregate performance, process, queue and browser state.|
|M3|PASS via independent client. Added cb_diagnostics with Codex CLI and verified its exact command via codex mcp get, discovery and cb_health. Default profile returned unavailable with no app evidence. The same script with an isolated profile passed live and stale cases. Active Desktop hot reload NOT VERIFIED.|
|M4|PASS for reproduced recovery and renderer faults below. No speculative latency changes.|
|M5|PASS for isolated packaged fixtures. Extended existing Playwright coverage, failure diagnostics and benchmark checks.|
|M6|PARTIAL. Production targets the authorized WebContentsView, including consented viewport screenshots. One web surface only. Native ConPTY lacks the in-process bridge.|
|M7|PARTIAL. Rejected resume preserves prior metadata. Live-turn process kill followed by relaunch showed one start, interrupted marker and zero replay. No new orphan sweeper or persisted prompt queue.|
|M8|PARTIAL. Comparable measurements below. No material speedup claimed. Long soak and provider latency NOT VERIFIED.|
|M9|PASS for minimal scope. Diagnostic records identify claude-code or claudebase. The application still uses its existing runtime detection and capability catalog. No second runtime, abstraction framework or model calls added.|
|M10|PASS. [Public parity matrix](../research/CLAUDE_DESKTOP_PARITY.md). No local Claude Desktop research or installation.|
|M11|SKIPPED. Optional Codex Desktop analysis omitted.|
|M12|PASS for executed checks below. Remaining gaps keep the verdict PARTIAL.|
|M13–14|Report, local commits, preserved input and conditional shutdown. Actual power-off cannot be attested by the running process.|

Engineering changes include AGENTS.md, package.json and lock, scripts/{package,diagnostics}.mjs, src/{main,engine,browser,panel-tools,api,preload,diagnostic-pipe,telemetry}.ts, src/{Sessions,Settings,ui}.tsx, tests/{diagnostics,bench}.mjs, tests/{upgrade,telemetry.test}.ts and the linked docs. No global Claude configuration changes.

## Reproduction and fixes

1. Seed an interrupted workspace then submit a different missing native session for resume. The first packaged run logged an IPC run failure and a failed session. The old interrupted marker disappeared because the reservation catch handler cleared it even before a new turn was accepted. Capture the old selection and recovery marker at reservation and restore on failed startup. The rejected run still returns an error. The final protocol fixture matched both IPC records by correlation ID and confirmed the old marker survived.
2. A synthetic renderer error produced no record through isolated preload listeners. Register listeners in the page context and send only a fixed event category over validated IPC. The final fixture observed renderer error, failed session and failed IPC, without the test secret.
3. Initial Windows pipe half-close returned stale while running. A bounded newline request with the connection open for the reply fixed the live query. Invalid authentication could not invoke capture.
4. The first crash harness killed the launcher and hit a locked Electron profile. Target the fixture main process after an exact userData check and await close before reopening. The successful retry verified no automatic replay. This was a harness issue.
5. A benchmark path check skipped expanding completed activity on 1.6 and incorrectly counted zero. Detect the actual collapsed control and enforce the same assertions. The rerun observed two active and two completed agents.

## Diagnostics usage and security

See [setup and isolated test commands](../DIAGNOSTICS-1.6.md). Registration used the supported CLI equivalent of `codex mcp add cb_diagnostics -- "C:\Program Files\nodejs\node.exe" D:\ClaudeBase\scripts\diagnostics.mjs`. Existing registrations were left in place. Use a fresh client if discovery is cached. The standalone server requires this trusted checkout and installed dependencies.

- cb_health returns live metrics or a stale/unavailable indicator. cb_get_logs and cb_get_errors page through metadata. cb_get_ipc_trace filters calls by method or correlationId. cb_get_sessions groups the latest matching journal event per session. cb_screenshot asks locally for a single renderer image.
- A random per-launch pipe name and key live in the user profile. No HTTP listener or arbitrary commands. The same Windows user account is the trust boundary. Avoid sharing live.json. The log reader reconstructs allowlisted fields. No raw prompts, environment, headers, tokens, workspace paths, URL values or error messages enter the new journal.
- At most 64 events per batch, 200 ms timer, 1 MiB per generation, 40 results per query. Abrupt loss can drop recent normal events. Disk failures are best effort. History is bounded and is not authoritative runtime state. Health CLI counts are reservations, not an OS process census.
- Images are sensitive. They are never persisted by the diagnostic service. A one-time native confirmation gates sharing even under bypass mode. The SDK emitted a warning in full-access tests that ordinary canUseTool callbacks may be skipped. Keep sensitive actions under explicit checks. Screenshots are not automatically scrubbed. No general proof of absence of secrets in arbitrary screen content.
- The browser uses a separate in-memory partition. Existing navigation, DOM refs, viewport scrolling, trusted clicks, session grant and revocation remain. Browser tool screenshot returns a bounded JPEG from the guest only after local consent and target revalidation. No debugging port added to production. External browser aliases are limited by the existing SDK turn policy. No general OS sandbox guarantee for independent shell commands.

## Test evidence

Results are from local Windows runs. Test providers were loopback fixtures with real CLI processes. Test logs and images remain under .test, outside Git.

|Check|Result|
|---|---|
|TypeScript, production build, packaging, diff whitespace|PASS. npm run typecheck, npm run package, git diff --check. No lint script configured, lint SKIPPED.|
|CLAUDEBASE_NATIVE_TEST=1 npm test|PASS 37/37, zero failed or skipped, 20.024 s. Includes installed CLI, attachments, session approval, resume, abort, redaction, log rotation, malformed journal and unauthenticated pipe rejection.|
|tests/diagnostics.mjs|PASS all six tools, live state, denied and approved capture, renderer and IPC failure, pagination, offline after exit code 17, retained recovery marker. diagFinal.log, cb16.jpg.|
|tests/upgrade.ts --recovery|PASS forced fixture termination during a pending CLI request, relaunch with no duplicate request. recoverFinal.log.|
|tests/upgrade.ts --panels|PASS actual packaged guest, DOM snapshots, text input, trusted click, scroll, JPEG content in tool result, navigation, same guest ID, panel changes, revocation and alias isolation. panelFinal.log and controlled-browser.png. No live model vision claim.|
|tests/upgrade.ts --hotfix and default|PASS writer lock, concurrent Manager/Side Chat, cancellation, permissions, hidden completion, mode switching, syntax, inline diff and counts. Five workspaces and explicit queue. hotfix16.log, upgrade16.log.|
|tests/desktop.ts, browser.mjs, live-files.mjs|PASS fixture chat, terminal, retained tabs, cookie continuity, blocked popups, browser crash/retry, failure handling, Git and non-Git edits and watcher disposal.|
|tests/compatibility.ts --lua|PASS matching native and harness read results. Native exit 2582 ms, SDK end 2628 ms, packaged rendered 2893 ms. Different end points.|
|tests/profile.mjs and bench.mjs|PASS before and after, including corrected completion assertion.|
|Real provider, multi-tab web control, Native CLI guest automation, long-running soak|NOT VERIFIED or unsupported. No private page submitted for testing.|

Broader UI and performance fixtures ran on the RC before final native terminal logging and queue-reset instrumentation. The final packaged build reran diagnostics, hard-stop recovery and panel automation. The local executable folder also retains the previously installed optional Clawd sprite. The portable ZIP intentionally excludes that local resource.

## Performance

Same Windows machine and local harness, 1.5.1-browser vs 1.6 RC. Two runs each, no statistical claim. Values from bench16-before.json and bench16-checked.json. Native and packaged event cadences differ. The desktop intentionally buffers updates.

|Measurement|Before|After|
|---|---|---|
|Startup ms|1727 / 1713|1730 / 1718|
|Desktop first event ms|2632 / 2621|2677 / 2596|
|Input p95 ms|8 / 8|9 / 9|
|Idle working set MiB|405 / 408|408 / 406|
|Still CPU % in profile|0.019|0.024|
|Scroll p95 ms, frames over 17 ms|4.3, 0 of 180|4.3, 0 of 180|
|Watcher burst ms|531|500|

The final diagnostic fixture measured 100 prefs IPC round trips at 0.20 ms median and 0.50 ms p95. A 10 ms main timer had 6.09 ms p95 drift over 50 samples. Node journal stress including rotation took 55, 50 and 49 ms per 10,000 writes. No equivalent pre-instrumentation timing for these probes. Avoid inferring a speedup or a leak from short samples.

## Release and verification

**PARTIAL.** Run release/ClaudeBase-1.6-rc/ClaudeBase.exe or extract release/ClaudeBase-1.6-rc-win32-x64.zip (SHA-256 D77D4D384FB199A76F249EF4043DB8E88A6E697EC5214C3650AB53DA3D537DB8). Keep 1.5.1 as rollback. The report lives in the source checkout and was written after packaging.

1. Open the RC with other ClaudeBase instances closed. Check cb_health in a fresh client, send a harmless test, and inspect cb_get_sessions. Close the app and check stale history.
2. In Chat enable Panels → Claude control, open a safe local page, request a snapshot and click, then request a screenshot and review the confirmation. Revoke access. No direct model requests are made by diagnostics.
3. Next priority is site-specific grants and verified tab identity before expanding beyond one guest. Validate a real provider separately with non-sensitive data, then run a longer stability soak.

## Shutdown decision

Mission-owned builds and tests finished. No remaining ClaudeBase, supervisor or Claude CLI fixture was found on the preflight scan. No active transfer, build or unsaved-work indicator was identified. Open desktop applications may still veto shutdown. The [Windows command reference](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/shutdown) and local help confirm that positive shutdown timeouts imply forced closure. To respect the explicit no-force instruction, use a separate 120-second delay and request /s /t 0 without /f only after final checks. Skip on detected blockers. No application is individually terminated for shutdown.
