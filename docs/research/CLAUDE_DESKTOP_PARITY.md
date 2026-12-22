# Desktop reference matrix for ClaudeBase 1.7

1.7 update. PASS public worktree documentation check in the [desktop guide](https://code.claude.com/docs/en/desktop). Other public comparisons below are retained from 1.6 and were not independently reverified in this pass. No local Desktop inspection. NOT VERIFIED proprietary streaming implementation, process cost or crash guarantees. Prioritize P1 guest trust and safe restart over P2 worktrees. ClaudeBase now has tested stop-before-launch marker preservation and explicit recovery without replay.

Public evidence only. [Anthropic desktop guide](https://code.claude.com/docs/en/desktop) covers local sessions, review, navigation, permission controls, Browser, worktrees and the CLI comparison. No installation or local inspection of Claude Desktop. No visual claims beyond published behavior. ClaudeBase column combines repository inspection with tests identified in the mission report.

|Feature|ClaudeBase|Public reference|Gap|Difficulty|Dependency|Risk|Priority|
|---|---|---|---|---|---|---|---|
|Sessions|Local tabs, native history, workspace lock|Sidebar sessions, isolated worktrees|Worktree lifecycle|High|Git and path locks|Conflicting writes|P2|
|Streaming|SDK events and buffered rendering|Interactive turn and correction input, transport details unknown|No evidence for equivalent update cadence|Medium|SDK timing|Jank|P2|
|Diff|Inline hunks and Review|Diff comments and PR follow-up|Anchored review comments|Medium|Stable hunk identifiers|Stale patches|P2|
|Preview|User or CLI navigates to localhost|Preview of running project with verification|Launch configuration selection|Medium|CLI and project trust|Executing untrusted scripts|P2|
|Browser|One isolated view, DOM controls and consented capture|Tabbed browsing, per-site permissions|Origin grants and multiple targets|High|Stable per-tab ownership|Disclosure across sites|P1|
|Tool display|Activity events, tool results, approvals|Tool use and permission cards, exact rendering unknown|No measured animation parity|Low|Event metadata|Misleading activity|P3|
|Permissions|Foreground Full access with revocable panel control, restricted secondary sessions|Mode selection plus external site approvals|Per-origin controls|Medium|Navigation events|Unexpected access|P1|
|Background work|Other projects can continue, one queued follow-up|Parallel local sessions and scheduled tasks|No persistent scheduling|High|Runtime support|Duplicate execution|P3|
|Interrupts|Stop and queue on success|Stop and mid-turn corrections|Safe redirection during a turn|High|CLI support|Duplicate writers|P2|
|Interaction|Existing animations and tabs|Pane arrangements and shortcuts, motion details unknown|No verified motion gap|Low|Usability tests|Accessibility|P3|
|Developer workflow|Files, terminal, review, side question|Side questions, editor panes and CI tracking|Integrated CI context|Medium|Provider permissions|Credential access|P3|

## Browser integration decision

[Playwright CLI](https://github.com/microsoft/playwright-cli), [Playwright MCP](https://github.com/microsoft/playwright-mcp), [VS Code launch guidance](https://github.com/microsoft/vscode/blob/main/.agents/skills/launch/SKILL.md) and [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) provide patterns for attaching to a debugging target. A process-wide remote debugging port would expand the set of accessible surfaces. Keep Playwright in isolated QA launches. Production uses the existing per-chat SDK tool bridge and a fixed Electron guest reference. Native CLI mode has no equivalent authenticated connection to this in-process SDK server.
