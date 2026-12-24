# ClaudeBase for Windows

ClaudeBase is an independent graphical interface for your installed Claude Code. All model requests, context, permissions, tools, edits, hooks, skills, MCP and agent work remain in Claude Code.

## Start

1. Extract the entire **ClaudeBase-1.5-win32-x64.zip** archive. Double-click **ClaudeBase.exe** in the extracted folder. Keep the adjacent DLLs, resources and locales with it. This portable build is unsigned. No Node installation or development command is needed to use it.
2. Make sure the native Windows **claude.exe** is installed and working for your account. The app checks your user installation and PATH. Open Settings to see the detected version and path.
3. Select **Open folder** or a recent Claude project. Verify the full path in the trust dialog. Only approve folders whose project settings, hooks, tools and MCP servers you trust. Claude Code can run code with your account's access.
4. Start a new session or choose a native session from the sidebar. Write a request and press Enter. Shift+Enter adds a line. The suggestion buttons only fill the input. They never submit it automatically.
5. Open activity rows to inspect inputs and results. **Allow once** answers the pending Claude request. **Deny** refuses it. Existing Claude rules and hooks can act before this dialog. Read commands carefully. Redaction can hide sensitive parts of arguments.
6. Use **Review** to review Git status and text diffs, then click the arrow to open an existing project file in VS Code or Notepad. Changes include work from other applications. When Files is open it follows local edits. Refresh is available as a fallback.

## Workspace in 1.5

- Chat buffers assistant text through turn completion. Approvals, agent activity, errors and tool results remain live. The right-edge navigator jumps between loaded turns. Use **Load earlier messages** to extend the range.
- Use + next to a project, pin or archive via the session menu, and drag session tabs or cycle with Ctrl+Tab. Tabs and tags are local metadata. Closing a tab keeps a running task alive. Unsent drafts remain in process memory only.
- **Manager Clawd** searches trusted projects locally. Its Home Chat starts Claude Code only when you submit. Approving a read-only search sends up to twelve titles and matching snippets. Review the search scope before allowing it. A queued follow-up runs once on success only. No autonomous dispatch.
- **Environment Doctor** checks inherited command resolution without modifying PATH. If WindowsApps shadows Python, check the version from py or the full interpreter path. See [compatibility evidence](docs/ENVIRONMENT-1.5.md).
- **Performance** shows measured UI and CLI timings. Balanced is the default. **CLI Updates** checks the official release feed on demand. Use the original installer for unrecognized installations.
- **Deep Dark** is the default for new profiles. Choose it under Appearance if your previous theme is retained.

Close an older instance before launching 1.5. Both use the same profile and native Claude history. The new distribution lives in a separate folder.

**Clawd** uses the separately cloned [Claude Pet library](docs/CLAWD.md). Its artwork is excluded from both distributions. Settings → Clawd controls visibility and motion. Read [the 1.5 verification and limitations](docs/RELEASE-1.5.md) before deploying.

Select part of a message and click **Reply** to quote it in the current composer. Review or remove the reference before sending. Copy below a response includes the original Markdown. Settings → Advanced shows the available text with sensitive values redacted. Click **Worked for** to reopen a turn's activity. Older transcripts may only have an Activity label.

The circle beside the token totals opens **Context Inspector**. It shows the most recent CLI estimate for this session. Missing measurements are marked unavailable. **Compact now** requires a saved idle session, an empty composer, CLI support and explicit confirmation. Running it may consume tokens.

After opening a trusted project, use **Panels** at the top right or **+** inside the panel. Drag the left edge to resize it. The expand button fills the workspace. The panel icon hides a tab while keeping it alive.

- **Files** shows uncommitted Git changes and measurable text line counts next to paths. It expands folders and previews bounded UTF-8 text. Select the paperclip in a preview to reference the file in chat. The preview skips sensitive files and links.
- **Panels → Claude control** enables Claude Code's in-process MCP tools for the current foreground Chat after confirmation. You can also use the pointer button in Browser. Enable before submitting a message. The status bar turns access off immediately, including during a turn. Switching chats revokes access. Manager, Side Chat, background turns, Plan, DeskDive and Native CLI receive no panel tools.
- Once enabled, Claude Code can open Files at a line, select a Review scope or file, open Terminal for you, and prepare an unsent Side Chat draft. Commands and file edits still use Claude Code's native tools. The browser can open automatically, navigate, read visible text and controls, scroll, fill, click, select or press Enter. Interaction requests go through Claude Code permissions. Use Ask mode to review them. Page text may include private information and is sent to your configured provider. Use trusted sites only. Password and file inputs are excluded. Handle sensitive steps manually. Content inside frames, canvas or closed shadow roots may not be available. No additional model or remote debugging service runs.
- **Browser** loads HTTPS sites and local HTTP development servers. Enter a URL or click a localhost port. A failed load stays visible until you retry or navigate. The home icon clears the preview and its navigation history. The panel never starts a server. It uses a separate in-memory browser session, with no access to the app bridge. Downloads, popups and permission requests are blocked.
- **Terminal** starts an interactive PowerShell in the project. Ctrl + backtick toggles it from chat. A terminal runs with your Windows account privileges. Choose Keep running to reopen it later or Stop terminal to terminate its managed tree.
- **Chat and Native CLI** switch immediately from the tab context menu. Native CLI also has a View Chat button. Switching views never sends /exit or cancels work. The SDK and ConPTY cannot attach to each other's running process. During a Chat turn, Native CLI shows read-only SDK events. Return to Chat for approvals or cancellation. After the turn, use Start interactive CLI to take input in the terminal.
- With Native CLI running, Chat shows the last saved transcript for the same UUID. It checks for changes every three seconds while visible. Live terminal output and interactive prompts stay in the original terminal, including while hidden. Return there to type or respond. Chat input unlocks after the native process exits and history is reconciled. Use /exit in the terminal when ready to release ownership. The right-side Terminal remains a separate PowerShell.
- **Review** compares uncommitted files, branch commits and the last observed turn. Changes during a turn can include concurrent user edits. No automatic rollback.
- **Computer Use** is opt-in under Settings → MCP Servers. Selecting a trusted DeskDive executable and confirming permits one Ask-mode turn to start it through Claude Code. This can share screenshots with your provider. Read the [limitations](docs/RELEASE-1.5.md) first. No driver or external MCP executable is bundled.

**Full access** is in the permission menu next to the prompt. This explicitly requests Claude Code's bypassPermissions mode. It can run commands and change or delete files outside the project without prompting. The host asks for confirmation, highlights the selection, and clears it on session selection, project switch or restart. It does not modify Windows privileges. Deny prompts is also available for refusing anything that would need interactive approval.

The **model** menu displays the configured IDs from Claude settings and any models reported by the CLI. The default selection follows Claude. Hover over truncated text or open the menu to see the full ID. An explicit override stays selected until changed. **Effort** shows a horizontal slider with Default and the reported levels for the selected model. Click a label, drag the thumb or use the arrow keys. The popover applies changes immediately for the next submission. Thinking and Ultracode have separate controls. The chat retains requests in memory. Claude Code may cap effort or ignore unsupported options. Ultracode can increase token use. See [model and command details](docs/catalog.md).

Type a slash to see suggestions. Use the arrow keys and Tab to insert a command. The slash button opens the searchable list with Chat and Terminal filters. For terminal commands, wait until the interactive CLI is ready before clicking Insert. The button types the command without submitting it.

## Images

Focus the prompt and paste a screenshot with **Ctrl+V**, drop image files onto the conversation, or click the **image icon** for a multi-file picker. Click a thumbnail to enlarge it. The × removes it. Use the paperclip for ordinary file references inside the project.

Supported image types are PNG, JPEG, GIF and WebP. Treat animations as first-frame only. Use up to eight images per message, at most 5 MiB each, 15 MiB combined and 8,000 pixels per side. Large images may be resized by Claude Code. Individual gateways and models may impose smaller limits. Remove images or change the model if the provider rejects the request.

Sending shares the images, including any embedded metadata, with Claude Code and its configured provider. No separate vision API or recognition service is involved. The app encrypts temporary copies and keeps the key only in memory. Successful completion, removal, forgetting a project or exit clears the corresponding temporary data. A failed or interrupted turn keeps attachments available for retry. Startup removes stale encrypted copies. Claude Code owns its native transcripts and media retention. Session previews load on demand from available native image blocks.

## Sessions and controls

- **Ctrl+N** starts a new session. **Ctrl+K** searches the current project's session titles, IDs and conversation text. The pencil renames a saved native session. Refresh to pick up CLI changes. Load earlier messages for longer histories. Project minus buttons forget local trust and navigation metadata without deleting the project or Claude's data.
- The stop square or **Esc** interrupts a running turn. Escape closes an open dialog or clears search first. Check for partial edits before resuming. Closing the app stops managed turns. Sent sessions return from Claude's own storage. Drafts are in memory until exit.
- Independent project folders can run simultaneously. One managed turn or embedded Native CLI at a time is allowed per project. The interactive panel terminals are independent and remain running while hidden. Avoid overlapping folders or opening the same session elsewhere.
- **CLI default** inherits model selection. Choose an alias or a custom gateway model ID. **Ask before edits** uses Claude's standard policy. **Accept edits** allows supported file edits automatically. **Plan mode** requests Claude's native planning restrictions. Full access resets on session change.
- The slash icon inserts a command. Inspect context with **/context** or ask the CLI to compact with **/compact**. These are explicit Claude operations and may consume tokens. Additional commands and skills come from the CLI initialization event. The app sends no discovery prompt.
- **Ctrl+,** opens appearance, CLI details, and shortcuts to existing settings, hooks, instructions and MCP files. For interactive sign-in, switch to Native CLI. Exit that session before quitting the app.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| CLI unavailable | Install or update the native Claude Code executable, then restart the app. A command shim alone is insufficient. |
| Sign-in, 401, model or gateway error | Use the native console to check authentication. ClaudeBase inherits Claude settings and the environment including Vilao. If variables exist only in a shell profile, an Explorer launch may lack them. Use Claude's own persistent configuration or launch in that environment. Do not paste secrets into prompts. |
| Missing session | Reopen the original folder and refresh. Native cleanup, a different config directory or an unavailable transcript can prevent recovery. Use native resume for unsupported sessions. |
| No approval prompt | Existing rules, managed policy or hooks may already allow or deny the tool. Inspect the result. The app does not override those decisions. |
| Blank changes list | Verify Git for Windows is available and this is a working tree. Large, binary and likely credential files have limited previews. |
| Tool or background service ends between turns | Use Native CLI for interactive work. Each GUI submission owns a CLI process for that turn. |
| Image issue | Try a smaller PNG with a vision-capable model. For file-manager clipboard entries use drag-and-drop or the image picker. Check free disk space. |
| Interrupted or busy | Close other owners of the session. Refresh after the CLI has saved. Recheck files and explicitly continue. No edits are automatically undone. |

## Build and verify

Use Windows x64, Node.js 26 with npm, Git, Windows tar and the .NET Framework x64 compiler. The development and packaging scripts target Windows. From the source root run these PowerShell commands.

```powershell
npm ci
npm start
```

Close the app before packaging. Electron downloads its runtime on first use. Use the following commands for validation and delivery.

```powershell
npm run typecheck
$env:CLAUDEBASE_NATIVE_TEST = '1'
npm test
Remove-Item Env:CLAUDEBASE_NATIVE_TEST
npm run package
npm run test:desktop -- release/ClaudeBase-1.5/ClaudeBase.exe
node tests/browser.mjs release/ClaudeBase-1.5/ClaudeBase.exe
node tests/live-files.mjs release/ClaudeBase-1.5/ClaudeBase.exe
node tests/bench.mjs release/ClaudeBase-1.5/ClaudeBase.exe .test/bench.json
node tests/profile.mjs release/ClaudeBase-1.5/ClaudeBase.exe .test/profile.json
node --import tsx tests/upgrade.ts release/ClaudeBase-1.5/ClaudeBase.exe
node --import tsx tests/compatibility.ts
```

The native and desktop tests require an installed Claude CLI. They isolate configuration and use a local test provider. They make no intentional calls to a paid model. The desktop test opens real windows and substitutes the project-selection and trust dialog responses. Without the opt-in variable, npm test skips the native provider test. The build produces release/ClaudeBase-1.5 and release/ClaudeBase-1.5-win32-x64.zip.

See [architecture and development](docs/PLAN.md), [execution](docs/engine.md), [workspaces](docs/workspace.md) and [verification](docs/RELEASE-1.5.md). The original ClaudeBase code is MIT licensed. The packaged folder includes Electron and Chromium notices and THIRD-PARTY.txt. The Anthropic SDK is subject to Anthropic's terms. Claude Code is installed separately. The Hermes archive was reviewed as a reference only.
