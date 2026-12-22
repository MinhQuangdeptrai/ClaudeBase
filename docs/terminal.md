# Integrated terminal

Open a trusted project, choose **Open in panel**, then select **Terminal** for PowerShell or **Claude Code terminal** for a new interactive Claude session. Both can stay open in the same project. Use the separate Claude console control to resume a specific existing session. Avoid running overlapping edits in the same checkout.

## Using it

- The shell starts in the selected project. ClaudeBase launches PowerShell 7 from its standard Program Files location if present, otherwise Windows PowerShell. The shell starts without a profile or logo. The Claude tab directly starts the detected native executable with the existing environment.
- Click inside the terminal to type. Select text and press Ctrl+C to copy. Without a selection Ctrl+C reaches the running process. Ctrl+V pastes plain text. Trailing line endings are removed. Multiline clipboard text requires confirmation and is joined into one line for review. Tabs become spaces. Control characters and pastes longer than 120,000 characters are rejected.
- If the Claude tab shows an **Insert** button, check that the native prompt is ready before clicking. The button inserts the validated slash command name. Review it before pressing Enter. The terminal never submits a prompt on launch.
- Resize or expand the panel for full-screen tools. Hiding a tab retains its shell and up to 4,000 lines of scrollback in memory. The eraser clears scrollback. An exited shell shows its exit code and a restart button.
- Closing a tab offers Keep running or Stop terminal. Reopen parked shells from Panels. Stopping a terminal or quitting the app ends managed processes, including child servers. Save any interactive work first. Closing a terminal does not undo file changes. Shell permissions are your Windows permissions. Graphical Claude approval controls do not govern commands you type here. Terminal output is shown as received. Avoid printing secrets. Shells and Claude may keep their own history.

## Implementation and troubleshooting

Windows x64 and the system ConPTY implementation are required. Use Windows 10 version 1903 or later. Rebuild with `npm run build` if the terminal reports an unavailable supervisor during development. For packaged installations, extract the whole directory, including `resources/native`. An exit code of 125 during startup can indicate a missing or incompatible shell, supervisor, or native module.

The Electron main process authorizes the canonical workspace, selects the detected CLI and creates an opaque terminal ID. Each terminal gets a separate Node helper using node-pty. This keeps native handles and the ConPTY output worker scoped to the terminal lifetime, including natural shell exits. The supervisor launches the shell in a Windows kill-on-close Job and monitors the helper. The helper terminates when the main process disconnects. Data is batched for 10 ms and the PTY pauses at 65,536 buffered characters until the IPC write drains. No terminal transcript is written by ClaudeBase.

The sandboxed renderer uses xterm.js and the fit addon, observes panel resizing and theme changes, and disables opening terminal hyperlinks. The renderer can send input and dimensions for an existing terminal ID. The main process supplies executable paths. The packaged helper resides inside the application ASAR. The native supervisor and node-pty runtime stay outside the archive.

## Verification

Run `npm test` on Windows, or run `node scripts/supervisor.mjs` followed by `node --import tsx --test tests/terminal.test.ts`. Three real terminal tests passed. They covered Unicode workspace paths, resizing, command input, exit codes, duplicate prevention, validation, descendant cleanup and abrupt main-process loss.

Separate smoke checks verified the Electron ASAR helper and system ConPTY with shell exit code 6, simultaneous PowerShell and installed Claude Code startup in a disposable profile, and an Electron component at 150% display scale. The component check exercised keyboard input, hide and restore, resizing, dark-to-light switching, a synthetic multiline paste event, exit and restart. The native Claude smoke stopped at the startup screen without sending a model prompt. These checks are independent of the final packaged application tests.
