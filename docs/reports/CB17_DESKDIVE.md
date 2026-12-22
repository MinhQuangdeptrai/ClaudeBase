# ClaudeBase 1.7 RC2 — DeskDive

PASS connection and one real tool call. The supplied DeskDive-main.zip identifies version 0.4.2. This build uses the [upstream Windows x64 release](https://github.com/lymvista/DeskDive/releases/tag/v0.4.2) matching that version. Archive SHA-256 matched the release checksum. The package includes notices, licenses and the 0.4.2 executable. src/deskdive.ts checks its size and hash on packaging, connection and before launch. No global setup, service installation or second model.

Use DeskDive beside the chat permission selector. Select Connect DeskDive and confirm the workspace. Submit one request. Claude Code owns its STDIO MCP server. The turn uses CLI default permissions, with local safety checks. Background, Side Chat and Manager cannot consume the reservation. Desktop access can expose screen data to your provider. Check local takeover and stop controls before any live desktop task.

PASS GUI test tests/deskdive.mjs with isolated DesktopCheck profile, Claude Code 2.1.355 and kaiz/deepseek-ai/deepseek-v4.1-flash-1017. Observed all six tools, ToolSearch, one approved session_status call, successful matching tool result, done and released reservation. No scripted assistant response. No remaining DeskDive process observed after close. Evidence in .test/desk-live.log, .test/desk-panel.png and .test/desk-live.png. NOT VERIFIED screen vision, actual keyboard or mouse control, annotation, stop or resume. No desktop screenshots sent in the status check.

PASS typecheck, packaged Windows build, archive inventory and whitespace checks. Unit 37 PASS, 0 FAIL, 2 SKIPPED. RC1 preserved. Revert by closing RC2 normally and reopening RC1.

- release/ClaudeBase-1.7-rc2-win32-x64.zip SHA-256 310D3F54C1A6BDD54596EAB067E496FD9EFC24AEC878F1722EC529702629F0FE
- release/ClaudeBase-1.7-rc2/ClaudeBase.exe SHA-256 4B3F1156818078C48F5F1D1190941B5F2BAA63D53F350B621F262F7EA66C8D7A
