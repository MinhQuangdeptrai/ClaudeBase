# Delivery plan and investigation

1. [x] Extract Hermes locally, inspect CLI help, settings sources and official protocol support. Establish contracts and a reproducible dependency lock.
2. [x] Execution. Confirm the installed executable receives a prompt, streams structured events and resumes its ID. Exercise approval, denial, cancellation and process cleanup.
3. [x] Workspaces. Read native sessions by project, page older messages, rename and search, inspect actual Git state and bound file access. Exercise real repositories and Unicode paths.
4. [x] Desktop. Exercise trust, new and existing chats, Markdown, activities, permissions, switching and settings through the sandboxed renderer. Check dark/light and compact layouts.
5. [x] Delivery. Build a self-contained Windows x64 application directory and ZIP, test the packaged executable, measure load and restart, record results and remaining gaps.
6. [x] Image support. Verify Claude receives real pixels on Vilao. Stage encrypted clipboard and file images, show previews, test multiple attachments and cleanup. See [verification](VERIFICATION.md) for exact coverage.

7. [x] Version 1.1. Deliver the right panel, native process terminals, sandboxed browser, model discovery, command picker, effort, Ultracode and session-specific Full access. Verify the new packaged desktop independently of the existing installation.

8. [x] Version 1.2. Separate Effort from the external Clawd renderer, place Clawd above the composer, and verify browser failures, retry and navigation in the packaged UI.

9. [x] Version 1.4. Verify external Claude Pet resolution in the packaged app, keep one composer mascot, add the anchored model and context controls, observe project changes, fold finished traces and attach selection quotes. See [Windows results](RELEASE-1.4.md).

## Implementation map

The desktop is a thin CLI host. The only operations against Git are local read-only project inspection. There is no custom planner, agent runtime, model API, memory store or prompt for UI labels. The optional image path uses [native message blocks](https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode).

| Layer | Source | Responsibility |
| --- | --- | --- |
| Window | src/main.ts, api.ts, preload.ts | Single-instance lifecycle, frame checks, trusted folder picker, session admission, editor and console launch. Preferences contain paths, selected IDs, interrupted IDs, theme and model. |
| Execution | src/engine.ts, supervisor.cs | Point SDK at installed Claude, translate events, forward the user's decision to the waiting CLI. See [execution](engine.md). |
| Native history | src/history-worker.ts, workspace.ts, entries.ts | Read transcripts through the SDK outside the UI thread. Git and file actions are scoped to the chosen root. See [workspaces](workspace.md). |
| Images | src/attachments.ts, images.ts | Decode for preview in the sandbox. Validate size and image signatures. Hold encrypted files under Electron's per-user profile with random identifiers tied to the session. |
| Renderer | src/ui.tsx, messages.tsx, state.ts | Show only received events and local UI state. Render Markdown with raw HTML disabled. Block remote resources and navigation. No Node access. |
| Panel | src/Panel.tsx, FileView.tsx, browser.ts, terminal.ts, TerminalView.tsx | Keep project tabs, run a user-operated ConPTY per terminal and display websites in a separate sandboxed WebContentsView. No preload is installed on web pages. |
| Native controls | src/Controls.tsx, catalog.ts | Read local configuration and CLI metadata. Show capabilities and commands. Only the trusted app frame can request native controls. |
| Distribution | scripts/build.mjs, package.mjs | Compile the desktop, preload and worker. Package the SDK separately from the installed CLI. Preserve runtime notices and build a portable ZIP. |

## Upgrade 1.3

1. Capture the packaged 1.2 and native CLI timings with a deterministic loopback service and 1,200-message sessions.
2. Trace the delay before invocation. Reserve new session IDs directly and validate existing transcripts only for resumes. Batch visible text independently from the root component. Load the terminal on demand.
3. Restore images through native message references, recover failed Chromium views and keep permission and effort controls adjacent to the prompt.
4. Render structured events, file references and snapshots in compact rows. Use the same root checks for selection and context menus.
5. Read Git status on project selection, explicit refresh and turn completion. The worker in observations.ts takes a bounded pre-turn snapshot concurrently with CLI startup. Discard late snapshots. Render comparisons after the CLI ends without deferring the stop signal. No index writes.
6. Display only verified session events in Clawd and Agent Team. Use local artwork under the limitations in [CLAWD.md](CLAWD.md). Keep DeskDive opt-in and observational.
7. Verify the Windows runtime, controlled provider, actual Vilao image, ZIP and licensing. See [results](VERIFICATION.md).

## Maintenance

Use the [build commands](../README.md) after any dependency or protocol change. Keep the CLI and SDK version pairing under test. Add an isolated provider case to tests/engine-native.test.ts before enabling a new native control. Add permission or cancellation regressions to tests/engine.test.ts and exercise the packaged UI in tests/desktop.ts. Do not promote test fixtures into the application bundle.

## Reference review

The supplied hermes-agent-main snapshot (MIT, Nous Research) is extracted under .reference, excluded from Git and builds. No Hermes code is shipped.

- apps/desktop/electron/git-ipc.ts and src/api/sessions.ts split UI requests from privileged services. Keep Electron, isolated renderer and typed calls. Avoid the HTTP gateway, RPC rebinding, remote identities and Python runtime for a single-machine CLI.
- tui_gateway/session_lifecycle.py, prompt_turn.py and session_registry.py gate submissions with active ownership and generation checks. A single app instance, workspace reservations and live native session checks suit local execution. Allow independent projects in parallel.
- stream_segments.py identifies interim text and seals each segment. In a single ordered local stream use a transient buffer and replace with the authoritative message. tool_progress.py separates readable summaries and bounded, redacted details. Preserve tool IDs and parent links.
- server_requests.py correlates approvals and handles a lost transport as a refusal. Bind choices to one session and one pending ID. session_reaper.py budgets exit cleanup. Windows process ownership should survive even a renderer failure.
- hermes_state.py is a compatibility facade over persistence. Use Claude’s own persistence facade instead. session_history.py adapts stored content to the view. Avoid the cross-window synchronization complexity in composer-draft-stash.ts by keeping unsent drafts in memory only.
- methods_config.py, agent_callbacks.py and hermes_logging.py isolate display settings, extension events and redaction. Keep configuration in Claude, expose observed capabilities, avoid durable event logs and do not clone the plugin system.

## Decisions

Electron and TypeScript allow the official SDK, native dialogs, secure IPC and a tested Markdown renderer in one runtime. Higher baseline memory than a system webview is the tradeoff. No local HTTP server. The CLI is installed independently. Local claude.exe 2.1.355 supports print/stream-json input and output, partial messages, session-id, resume, permission prompts and manual/plan/acceptEdits modes. Print skips directory trust, so gate projects in the host. The TypeScript Agent SDK supplies the structured duplex protocol, canUseTool, native history and executable override. Use one bounded lifetime per submitted turn with native resume across turns, avoiding idle CLI workers. An independent native console covers interactive-only commands. Inherit the configured Anthropic endpoint and authentication, including Vilao. Do not copy secrets into preferences.

Official references
- https://code.claude.com/docs/en/cli-reference
- https://code.claude.com/docs/en/agent-sdk/typescript
- https://code.claude.com/docs/en/agent-sdk/user-input
- https://platform.claude.com/cookbook/claude-agent-sdk-05-building-a-session-browser
- https://code.claude.com/docs/en/llm-gateway
- https://www.electronjs.org/docs/latest/tutorial/security
