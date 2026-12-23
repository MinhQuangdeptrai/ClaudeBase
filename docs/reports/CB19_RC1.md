# ClaudeBase 1.9 RC1

**PARTIAL.** The package is available for local testing.

## Changes and native capabilities

| Area | Implementation and limits |
|---|---|
| Runtime | Composer runtime switch with separate model and effort controls. Existing Claude Code and AGY sessions remain independent. |
| Claude Code 2.1.355 | Native model IDs and the existing capability-checked effort slider. ClaudeBase remembers the selected effort for each model. Clawd remains the Claude Code mascot. |
| AGY 1.6.3 | Uses the ACP model selector and `thought_level` options reported by the session. ClaudeBase reads back `session/set_config_option` before starting the prompt, and journals confirmed settings. Legacy model selection remains available where the CLI exposes it. |
| Claude Code sub-agents | The panel uses native task IDs, lifecycle events and child message streams. It shows task details, transcript, tools and output for the active parent session. The Stop agent button uses SDK `stopTask`. Launch by asking in the parent chat. Direct per-agent messaging is unavailable in this panel. |
| AGY sub-agents | The installed ACP runtime did not expose an individually controllable sub-agent lifecycle. The GUI indicates this limitation. The CLI's `agents` command lists available agent configurations. |
| AgyPet | Not integrated. The upstream repository at `05d564128152e42da588ca321bea8b70c4c897cb` is MIT licensed. Its tracked example is Minimal Orb. The requested Classic Antigravity Skin and its asset license were unavailable. [Upstream](https://github.com/ironsnake-change/agy-pet) |
| DeskDive | Removed from the UI, IPC, Claude Code launch configuration and portable ZIP. No global MCP settings were changed. |

## Verification

- TypeScript and automated regression suite passed with 44 tests passing and two skipped. This includes native ConPTY coverage and fixtures for ACP option parsing and Claude Code agent attribution.
- On the packaged Windows repair before the final Claude effort persistence change, two real Claude Code Explore tasks ran concurrently in the same parent session and completed. The panel distinguished both tasks and displayed native tool activity and final output. Claude Code reported the read-only fixture contents correctly. The SDK-owned Native CLI read-only view returned to Chat while the turn continued.
- AGY 1.6.3 selected Gemini Helium and ACP confirmed `medium`. AGY read the real fixture, retained its transcript and selected configuration after restart, and reported `stopped` when cancelled.
- After extracting the final ZIP, the Claude Code composer restored Effort `low` after closing and reopening the app. Switching to AGY restored Gemini Helium and Effort `medium` for its existing session. A new real prompt after restart read and explained the Lua fixture, and the final build logged `effort-applied` before the prompt.
- Claude Code created, read and edited a disposable Lua file. The actual file and GUI diff totals were checked. Manager submitted while the main file turn was active and returned the correct result. Side Chat cancellation produced a separate stopped state.
- The built-in Browser opened a controlled page and a public site, recovered from a refused connection and displayed the result of text input and a click made by Claude Code. The assistant missed the result text in its summary even though the browser showed it.
- Individual sub-agent stop, native CLI interactive input, image attachments, tool permission dialogs, and every Clawd animation were not covered by end-to-end model testing in this batch. Test screenshots were inspected in the local application session. They are excluded from the package.
- Used the approved six Claude Code submissions and four AGY submissions across builds. The earlier Claude Code agent, Browser and file-editing scenarios were not repeated after the final effort-persistence-only change.

Source checkpoint `claudebase-pre-1.9`. The local pre-implementation diff is stored in Git metadata. Release checksums are in `ClaudeBase-1.9-rc1-SHA256.txt`.
