# ClaudeBase 1.7 RC1 — PARTIAL

Đã đóng gói và kiểm tra trên Windows. Claude Code thật mở Browser tích hợp, điền mẫu, đọc đúng mã ngẫu nhiên rồi ghi, sửa và đọc file Lua. Đã chuyển Chat qua Native CLI hai vòng khi đang chạy, hủy lượt thứ ba và mở lại đúng phiên. Hook Fact-Forcing Gate chặn lần ghi đầu và Claude tự xử lý tiếp. Không nhập thay câu trả lời của Claude. Còn thiếu kiểm tra toàn bộ ConPTY, nhiều tab web, ứng dụng ngoài và chi phí cache. Đây là bản thử nghiệm.

## Baseline and checkpoints

PASS M0. Branch codex/cb17-reliability started at bdefed8 (1.6 RC3, direct deletion) after dc42419 (RC2). The preserved RC2 ZIP matched 69DA7ACDD4C29E2D7C2893885CD4B21FC2DDF7740ABB05C7F219676E46CC74E5 before and after. Existing edits to README.md and tests/compatibility.ts, desktop.ts and live-files.mjs remain outside the commits. Only the isolated permission hunk of desktop.ts was staged. No changes to Claude Desktop, Codex installation or existing MCP registrations.

|Checkpoint|Changes|
|---|---|
|6fa19dd|[Plan and dependencies](../plans/CB_1_7_EXECUTION_PLAN.md)|
|0b679d1|src/browser-controls.ts, tests/browser.mjs, [guest report](CB17_BROWSER.md)|
|8ce18bc|src/main.ts, state.ts, ui.tsx and tests/reliability.test.ts, [recovery report](CB17_RECOVERY.md)|
|60b4d8b|src/telemetry.ts, scripts/diagnostics.mjs and corresponding tests, [MCP evidence](CB17_DIAGNOSTICS.md)|
|c6f9124, 2db873b|package manifests, scripts/package.mjs, src/Settings.tsx, tests/idle17.mjs, live-browser.mjs and legacy foreground guard|
|0c51487|Launch failure reporting, release guide, architecture, parity, security and performance notes|

## Results and diagnosis

- PASS M1. Codex already discovers cb_health, cb_get_logs, cb_get_errors, cb_get_sessions, cb_get_ipc_trace and cb_screenshot. Registration check via `rtk proxy codex mcp get cb_diagnostics`. For a missing entry only, follow [STDIO setup](../DIAGNOSTICS-1.6.md). The process is read-only and separate. Unknown health fields are discarded. A crash-truncated JSONL record used to swallow the next error. The torn-tail test now passes. Provider filter names the runtime, not the upstream billing account.
- PASS M2 covered paths. Use `rtk proxy node tests/diagnostics.mjs release/ClaudeBase-1.7-rc1/ClaudeBase.exe --cancel-startup`. Reproduce missing transcript, inspect cb_get_errors then cb_get_ipc_trace by correlationId, fix and rerun on a fresh profile. A paired request/failure and stale history remained available after the controlled exit. Failure path of live-browser also queries MCP. Missing EXE initially triggered a Playwright launch failure before collection. A file preflight now yields ENOENT and an empty diagnostic list as expected.
- PASS M3, M5 and M8 targeted regressions. Early cancellation used to clear the previous recovery marker before a task owned it. RC3 reproduced the failure, RC1 retained the marker without launching a CLI. A rejected run IPC emitted no end event so a queued follow-up could survive and replay later. Both send paths now discard that follow-up once. Full access denied to Manager, Side Chat and background writers separately. NOT VERIFIED live simultaneous Manager submissions, persistent queue recovery, process termination during destructive writes or all native terminal transitions.
- PASS M4 host and guest tests. Form owner changes now invalidate references, disabled option groups reject selection and Enter consumes the reference. Delays, redirects, history, failure and guest crash recovery exercised. Local pages only. SKIPPED multiple independent guest tabs and external sites. Keep guest-only WebContentsView. No broad CDP endpoint or substitute browser.
- PASS M6 [measurements](CB_PERFORMANCE_BASELINE.md). Fresh profile launch 1811 → 1920 ms, warm 1772 → 933 ms. Warm working set 416 → 550 MiB. Only one sample per case. NOT VERIFIED sustained memory, cache cost and active render overhead. Keep snapshot=false while panel tools depend on current grants.
- PASS M7 scoped file watching, scroll, non-Git paths, unified row numbers and buffered rendering tests. SKIPPED live image understanding and a full legacy UI suite that supplies provider responses. The legacy approval flow still assumes an older foreground mode. NOT VERIFIED long conversations and all syntax colors on RC1.
- PASS M9 [future boundaries](../architecture/FUTURE_RUNTIME_INTEGRATION.md) and M10 diagnostic interface evaluation. SKIPPED additional runtime and optional developer UI. M11 public worktree reference checked in [matrix](../research/CLAUDE_DESKTOP_PARITY.md), remaining historical comparisons NOT VERIFIED this run. M12 SKIPPED.
- PASS M13 [scoped review](CB_1_7_SECURITY_REVIEW.md). npm audit yielded three low findings on one nested math dependency chain. No breaking forced update. SKIPPED diagnostic screenshot disclosure without attended consent. Full access remains high impact. Restrict it to trusted projects.

## M14 verification

|Class|Result|
|---|---|
|Automated baseline|PASS typecheck and 35 unit tests, 2 SKIPPED|
|Automated final|PASS typecheck, npm test 37 passed of 39, 0 failed, 2 SKIPPED. Separate native catalog run 4/4 including CLI initialization without a prompt. SKIPPED opt-in loopback provider fixture. Unit tests include deterministic event fixtures.|
|Build and checks|PASS production package, changed-source formatting, git diff --check, archive extraction and byte checks of EXE, app.asar and supervisor. No dedicated lint script.|
|Packaged integration|PASS isolated MCP including extracted ZIP, browser.mjs, live-files.mjs, idle17.mjs. Direct deletion via sidebar and tab on two separate copies of the disposable live transcript passed after restart and preserved other data. SKIPPED automated approval of diagnostic screenshots.|
|Real-model GUI|PASS live-browser.mjs default workflow. No model substitute. Paid re-run requires EXE and exact model ID. The optional --resume preamble and post-run failure handling were not part of this paid run.|
|Manual|PASS visual review of the isolated renderer screenshot. SKIPPED manual end-to-end operation. UI input used Playwright, with a read-only event listener. Guest captured separately.|

CLI 2.1.355 initialized kaiz/deepseek-ai/deepseek-v4.1-flash-1017 via api.vilao.ai with bypassPermissions. Disposable session a77cc766-6d45-46a5-ba97-610f16de9e99. The form test required a successful loopback request, actual guest title and URL, and matching random value in the answer. Four panel calls and two active round trips through read-only Native CLI, 22492 ms. Second turn retained the guest, completed Write/Edit/Read and left check.lua containing return 21 in 25289 ms. One real PreToolUse rejection, no application error rows in 135 diagnostic records. Both turns delivered first-text events. SDK input/output 169911/31 and 223513/53, zero cache counters. Third stopped after CLI initialization. Relaunch restored the code from native history with no active turn. Local evidence in .test/live17.log, real-form.png, real-guest.png, diag-final17.log, browser-final17.log, files-final17.log and unit17.log. Keep these local.

## Delivery and shutdown

PASS candidate packaging. The final ZIP refreshes release documentation, with the tested application binaries unchanged. [Install and rollback](../RELEASE-1.7.md). Extract fully into a new directory. To revert, close RC1 normally and run the preserved 1.6 RC3 or RC2 executable. SHA-256 values follow.

- release/ClaudeBase-1.7-rc1/ClaudeBase.exe — DD8F6129E2E7E76437955DF25FD149412FB96A7C9C695F07D38F658934747A55
- release/ClaudeBase-1.7-rc1/resources/app.asar — 201EB13E10DBBA4C4ED8D405A41E72FABFF5E86C6652B4950A79A25D0BB6E31E
- release/ClaudeBase-1.7-rc1-win32-x64.zip — CC132908BE9FEEC1B9A32387EDAB2F0CE6844992F713BFC265B61695D3652827

M15. Preserve uncommitted user changes. Recheck running workloads and saved reports before and after a separate 120 s delay. Only request non-forcing Windows shutdown if safe. See .test/shutdown17.log for the local decision. Shutdown completion cannot be certified from a running app.

Next priority is a real simultaneous Manager/foreground and native-terminal recovery test with an explicit provider budget, followed by repeated warm memory and cache measurements. Verdict PARTIAL.
