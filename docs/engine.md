# Execution and verification

## From submit to result

1. ClaudeBase locates the native `claude.exe` in the standard user installation or an absolute local PATH entry. A shell shim alone is insufficient. It verifies `--version` and rechecks after the file changes. It never looks for Claude inside the selected workspace.
2. For each submission the main process reserves the session before any asynchronous work. The [TypeScript SDK](https://code.claude.com/docs/en/agent-sdk/typescript) starts that executable in the trusted workspace with Claude Code's system prompt preset, inherited environment, user, project and local settings, native session ID or resume ID, and the chosen permission mode. The SDK's optional prompt suggestions are disabled. The app supplies no agent, custom prompt, tools, stored conversation or inference client.
3. The SDK maintains duplex communication during a turn, including waits for the user. Each subsequent turn resumes the CLI's own transcript. This avoids idle workers but adds startup latency, reruns startup hooks and ends the process scope of background commands. Use a separate native console for long-lived servers and terminal interactions.
4. [Text deltas](https://code.claude.com/docs/en/agent-sdk/streaming-output) are coalesced at word boundaries and replaced by complete assistant entries. Only received events can add tool IDs, parent links, results, retries, tasks, context and usage. Unknown message kinds are ignored. A stream ending without a result is a failure. CLI input/output counts describe the main agent's turn, excluding separately counted cache reads and writes. The CLI's cumulative USD estimate may include prior resumed work and differ from gateway billing. The context fields are shown when supplied by `/context`. The app sends no background prompt to calculate these values.
5. During stop or shutdown, outstanding decisions are declined. The SDK receives an abort signal and has a grace period before forced termination. A small Windows x64 supervisor puts itself into a [kill-on-close job](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) before launching Claude with an absolute executable, Windows argument quoting and inherited pipes. It waits on both the GUI process and Claude. Its exit closes the job's only handle and cleans up normally inherited descendants, even when the GUI process dies abruptly. This does not control services launched via an external broker, remote work or independent native console windows. Stopping does not roll back writes.

## Permission boundaries

Claude Code evaluates its own permissions and hooks before [asking the host](https://code.claude.com/docs/en/agent-sdk/user-input). A local hook may block a tool or a CLI rule may authorize it without an application prompt. Manual mode sets the SDK's explicit `default` mode. Accept Edits delegates edit permissions to the CLI. Plan delegates planning restrictions to the CLI. None of these options is a sandbox. Only trust projects whose settings, hooks and tools you are prepared to execute.

The renderer receives a best-effort redacted preview and a fresh request ID. Only an outstanding ID in that turn can approve the original arguments once. A clarification request can return text answers. A preview above 1 MiB or an unsupported MCP input form is declined. Use the native console for these requests. Secret masking is not exhaustive. CLI transcripts remain under Claude Code's own retention and privacy settings.

## Verification evidence

- **Real service.** Two harmless scratch-directory probes through the SDK and supervisor used the installed Claude Code 2.1.355 with the existing Vilao environment. Both produced streaming responses and native transcripts. The init event reported manual permissions, 452 skills and three MCP entries. The user's existing PreToolUse hook blocked the attempted scratch Write and echo command before host approval. No user settings were changed. These probes verify the gateway transport and hook behavior. They do not verify successful tool writes on Vilao. Temporary project directories were removed. Claude Code may retain its own probe transcripts.
- **Real CLI with deterministic provider.** The opt-in test uses the installed executable and a disposable configuration. A loopback HTTP fixture supplies fixed protocol events with no external inference. It verified creation, streaming, approved Unicode file content, native history and resume in a fresh engine, denied Write with no file, `/context` output and numeric context, authentication failure (HTTP 401), then interruption while the next request was pending. Five turns took about 14.2 seconds locally. The test sets zero retries to isolate the HTTP error. In normal use CLI retry policy applies, which can delay a final error.
- **Windows process tests.** Actual launcher tests passed literal argument and Unicode round trips, forced parent exit and cleanup of a live child and grandchild.
- **Synthetic tests.** Scripted SDK events cover stale or cross-session approvals, duplicate submissions, shutdown during clarification, missing installation, premature EOF, credential masking, failed turn recovery and launch options.
- **Coverage limits.** Other CLI versions, older gateway-specific behavior, remote MCP login, long-running background services and all third-party extension combinations remain unverified.

After dependency installation, run the unit and native tests from PowerShell.

```powershell
npm test
$env:CLAUDEBASE_NATIVE_TEST = '1'
node --import tsx --test tests/engine-native.test.ts
Remove-Item Env:CLAUDEBASE_NATIVE_TEST
```

The build step compiles `src/supervisor.cs` with the x64 .NET Framework compiler installed with Windows. Distribution builds place `native/supervisor.exe` outside the ASAR, under Electron's resources directory.
