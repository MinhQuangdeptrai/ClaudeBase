# RC2 live verification

**Đạt trong phạm vi đã thử.** Claude Code CLI thật mở Browser, nhập và bấm nút, đọc mã ngẫu nhiên, sửa file Lua và đọc lại tab hiện tại. Không có yêu cầu cấp quyền trong ba lượt RC2. Không dùng câu trả lời giả lập cho các kết quả này.

## Evidence

Windows executable release/ClaudeBase-1.6-rc2/ClaudeBase.exe, version 1.6.0-rc.2. Claude Code 2.1.355 with kaiz/deepseek-ai/deepseek-v4.1-flash-1017 via the configured gateway. Separate user-data directory and disposable project. The operator typed prompts into the packaged GUI. The local server served an HTML form and generated a random code. It did not serve model responses. The model chose the tools. Provider usage applies.

1. Native transcript permissionMode bypassPermissions. Full access and Panel control on were visible at startup. The CLI called open_panel, navigate, fill, click, snapshot. The server received one submission for Orion. The random value eb90ca2f999f matched both the visible guest and the response. No stale reference error.
2. After inspecting the menu, the second turn ran under Auto. A configured Fact-Forcing Gate hook rejected the first Write. The model used Glob and retried, created check.lua, edited and read it. The file contained return 20 + 22. The hook was left intact.
3. Switched panel control off and back on with no dialog. Explicitly selected Full access. Native transcript permissionMode bypassPermissions. Edit changed the real file to return 20 + 23. Browser snapshot read the same loaded URL and code without navigating again. The UI displayed the matching answer. Diagnostics recorded three completed turns, no session approval events or app errors, browser close and app quit.

## Fixes and scope

- A recorded CLI system prompt could retain earlier off-state instructions and tool definitions on resume. Panel-enabled turns use the SDK's snapshot false option. This can reduce prompt cache reuse. A separate real-model run on the bridge build confirmed enabling after the first turn and reading a random code.
- Fill formerly invalidated unrelated controls. Retire the used reference and keep live node, session lease, signature, visibility and hit tests for other controls. A real pre-fix run had a stale click after fill. RC2 accepted both controls from the same snapshot.
- Foreground Chat defaults to native Full access and automatic panel control. The Ask before edits menu entry was removed. Normal file, command, panel and guest capture prompts can be skipped in Full access. Only use trusted workspaces and pages. Signed-in content can reach the configured provider. Native hooks and managed policies still apply. Manager, Side Chat, background writers and separate diagnostic screenshot confirmation remain restricted.
- Production packaging, typecheck and Git whitespace checks passed. ZIP SHA-256 69DA7ACDD4C29E2D7C2893885CD4B21FC2DDF7740ABB05C7F219676E46CC74E5. Use the RC2 folder, not the previous RC.
- Scope is the tested local form and file workflow. No claim of coverage for every external site, provider or ConPTY mode. Legacy fixtures expecting the old confirmation UX were not used for this live verification. The standalone live-browser test requires real tokens and a trusted disposable workspace. It is separate from the manual GUI verification.

The test app exited and the local form server was stopped. The latest user request authorizes a new safe shutdown. Windows positive shutdown timeouts imply force, so the delay runs separately before a non-forcing request. The OS may block shutdown if another application needs attention.
