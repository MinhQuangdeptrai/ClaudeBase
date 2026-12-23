# AGY 1.6.1 on Windows x64

Local evidence takes precedence for this candidate. Consult Google's [ACP guide](https://antigravity.google/docs/cli/acp/) and [headless guide](https://antigravity.google/docs/cli/headless/) for the protocol and command-line alternatives. Status describes this integration with the inspected installation.

| Capability | Status | Evidence and boundary |
| --- | --- | --- |
| Locate and version | SUPPORTED | Command discovery, installed local app directory, version output and packaged Settings. Absolute PATH directories and trusted executable override. No install. |
| Conversation transport | SUPPORTED | agy help acp, real acp --stdio, initialize protocol version 1, session/new, session/prompt, updates and end_turn. Supervised child per operation. |
| Read and stream | SUPPORTED | Packaged GUI returned the random seed from a disposable file, native tool updates and three assistant chunks. No injected response. |
| History | SUPPORTED | loadSession advertised. session/load in a new process after app restart returned the same seed. Saved app-created sessions only. |
| Continue existing conversation | PARTIAL | Identity and replay verified. No second paid question on the same native conversation or account migration. |
| Model discovery and selection | SUPPORTED | agy models listed 23 IDs in this environment. ACP reported availableModels and accepted session/set_model. UI checks current availability. Live default reported gemini-4-neon-high. No quality comparison. |
| Permissions | PARTIAL | Session modes default, accept-edits and plan observed. Only Default accepted for chat. Client handles allow_once and cancellation. No live privileged write approval exercised. |
| Cancellation | SUPPORTED | Packaged stop during overlap, scoped stopped state, no cross-runtime interruption. Graceful cancel versus supervisor fallback timing not distinguished. |
| Native terminal | PARTIAL | Native help includes --conversation. Packaged ConPTY and Chat input lock observed. No live terminal message or full TUI command audit. |
| Authentication | PARTIAL | Installed native identity worked. No credentials collected. Login remains external. Invalid real credentials NOT VERIFIED. |
| Image input | PARTIAL | initialize advertised image prompt blocks. Adapter checks before forwarding. No provider vision test for AGY. |
| Quota and pricing | NOT VERIFIED | Native usage help does not establish actual billing. No inferred token or cost display. |
| Headless print, effort, sandbox, native settings | PARTIAL | CLI help documents these switches. No alternate print parser or shared Claude settings. Use native CLI for native-only features. |
| Remote MCP | PARTIAL | HTTP capability advertised. No server supplied by ClaudeBase. External configuration and authentication not exercised. |
| ClaudeBase Browser, Manager, Side Chat, DeskDive | UNSUPPORTED | Claude-specific bridges. No equivalent authenticated guest bridge in the inspected code. No exposure to AGY. |
| Fork, native deletion, import all conversations, audio | NOT VERIFIED | No action exposed solely from discovery metadata. |

No installation, global MCP registration or credential store was changed by the adapter. Native CLI activity can create its own history.
