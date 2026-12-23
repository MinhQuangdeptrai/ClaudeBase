# Native runtime ownership in 1.8 RC1

The renderer presents two explicit routes. The existing Electron main process owns validation, workspace reservations, process cleanup and diagnostics. No additional AI engine, shared agent loop or transcript database is involved.

| Boundary | Claude Code | AGY |
| --- | --- | --- |
| Entry | run, approve, stop, onEvent | agyRun, agyApprove, agyStop, onAgy |
| Execution | Engine, SDK and installed Claude Code | AgyTurn, installed agy acp --stdio, JSON-RPC v1 |
| Identity | Native session UUID plus task UUID | Local UUID bound to root and native conversation UUID, new execution UUID per operation |
| History | Existing Claude Code transcript reader | Native session/load updates on demand. Only routing metadata in preferences |
| Interactive | ConPTY, native resume | ConPTY, --conversation and registered native UUID |
| Permissions | Existing foreground modes. Restricted readers. Desktop in Default only | Native Default, one-time ACP permission decisions. Unknown requests fail closed |
| Panels | Existing in-process MCP and optional isolated DeskDive | No injected servers. No Claude panel tools |

## Ownership

Only the packaged main frame can invoke IPC. A workspace can have one Chat or native CLI writer. AGY writers occupy the existing lock under an AGY-prefixed value. Reader-only Manager and Side Chat retain their existing restrictions. Different trusted roots can run simultaneously. A desktop reservation excludes other task launches. A hidden view retains ownership. Native CLI owns input until it exits. Changing views never translates a running process into another protocol.

The AGY adapter checks session IDs on updates, binds approvals to an execution and a one-time key, and rejects requests with unsupported fields. The renderer ignores events for other executions. Stop sends session/cancel when possible, then bounds the wait and closes only the owned supervisor. The workspace lock covers child closure. On restart, interrupted native conversations can be selected for replay. An operation that never acquired a native ID cannot be recovered. No prompt is resubmitted automatically.

## Trust limits

AGY child processes receive a minimal Windows environment. Claude model and permission settings are never forwarded to AGY. Claude launch filters AGY-specific variables. Each installed CLI retains access to its own local account and native configuration. Shared OS user privileges, files and tools mean this is application isolation, not an OS sandbox. Choose trusted executables and workspaces. Native extensions outside ClaudeBase remain subject to native policy.

The diagnostics journal reconstructs allowlisted fields. Filter by provider, sessionId and taskId. Each IPC request has its own correlationId. Health separates AGY owners from Claude owners. Past rows do not prove liveness. No request bodies, raw environment, approval arguments or screenshots belong in diagnostics.

## Why AGY Browser is unavailable

The built-in Browser uses an Electron guest and Claude SDK in-process tools with short-lived owner grants. ACP advertises MCP transport support, but a transport alone does not give that guest a session-bound authenticated bridge. This release exposes no CDP port, browser proxy or delegated desktop permission to AGY. Future adapters must supply their own verified capabilities and ownership checks.
