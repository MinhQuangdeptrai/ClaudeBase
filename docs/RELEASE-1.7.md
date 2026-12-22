# ClaudeBase 1.7.0-rc.2 for Windows x64

DeskDive is beside the permission selector under Chat. Open the panel, select Connect DeskDive and confirm the workspace. The next message uses CLI default permissions and the bundled DeskDive 0.4.2 STDIO server. The reservation expires after that turn. Screen data can reach your provider. Keep physical takeover and local confirmations enabled. Stopping Chat does not prove desktop release. Check DeskDive itself. Licenses and notice are in resources/deskdive. No global MCP registration is needed.

Evaluation build. Extract the entire ZIP to a new directory, keep the resources folder beside ClaudeBase.exe and launch that executable. A working Claude Code CLI and existing provider configuration are required. Tested with CLI 2.1.355. No Claude Desktop installation required. Optional external pet assets are excluded from the ZIP.

## Important changes since earlier guides
Foreground Chat defaults to Full access and can operate the built-in Browser without a separate grant. Open trusted workspaces only. Switch to Plan mode or turn off panel control before untrusted tasks. Hooks still apply. Manager, Side Chat and background tasks cannot inherit Full access. Delete session immediately removes the local transcript and its subordinate transcripts. There is no undo. Chat and Native CLI views switch from the tab context menu. An active SDK writer retains input, the other view is read-only.

## Changes since RC3
- Invalidate stale form actions and prevent duplicate Enter or disabled option selection.
- Preserve previous interrupted markers on early stop. Discard queued follow-ups when startup fails.
- Preserve the first error after torn journal writes. Filter diagnostics by task and emitting runtime. Limit health metadata.
- Added disposable GUI probes and real Claude Code cancellation, switching and restart checks. See docs/reports for limitations.

## Rollback
Finish or stop active turns and close the app normally. Leave native transcripts and preferences in place. Launch the preserved release/ClaudeBase-1.6-rc3/ClaudeBase.exe or release/ClaudeBase-1.6-rc2/ClaudeBase.exe from its original folder. Do not run both versions on the same project simultaneously. No database migration or global configuration change is required.
