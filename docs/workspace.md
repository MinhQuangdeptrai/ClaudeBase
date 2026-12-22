# Workspaces and native history

## Design

The desktop trusts a folder after a native confirmation. The main process passes the canonical path to `src/workspace.ts`. The history worker uses Anthropic's [TypeScript SDK session APIs](https://code.claude.com/docs/en/agent-sdk/typescript#listsessions) to read Claude Code's local store. It never submits prompts, edits JSONL or keeps a second message database. The SDK handles transcript chains and native rename metadata. The original session UUID is the resume key.

Each list is scoped to the chosen folder. Other Git worktrees stay separate. Programmatic sessions appear alongside terminal sessions. Path encodings can collide, so entries declaring a different working directory are rejected. Older entries lacking a working directory rely on the SDK directory filter. Use the original folder when looking for a missing session. Native cleanup and transcript availability are controlled by Claude Code.

Search matches the visible title, UUID and user or assistant text without indexing tool outputs, hidden thinking or attachment bytes. Each search reads one candidate transcript at a time. A new text search cancels a superseded search. A first page returns up to 60 displayable native messages, with a soft 512 Ki character target. Tool details are mounted on expansion. A single large text block can exceed the page target. The UI receives a paging cursor in `History.next`. Zero loads the newest messages. For earlier pages, the cursor marks the exclusive index from the start of the native message chain, so appended turns do not shift previous page boundaries. Refresh after an external branch change or compaction. A reader retains one SDK message chain keyed by project, session and modification timestamp for up to 15 idle seconds. Paging bounds renderer transfer and rendering costs while worker memory still depends on transcript size. The compiled application isolates these reads in Node worker threads with a 512 MiB old-generation limit per worker. Exceptionally large sessions may need the native console.

Live activity and saved history share `src/entries.ts`. Tool calls and results retain their IDs. Text, tool inputs and generated display titles pass through `src/redact.ts`. It masks known environment secrets and common credential patterns on a best-effort basis. Review all text before sharing screenshots or copied output. Native transcripts can contain sensitive content and follow Claude Code's own storage policy.

## Git and local files

The project view calls an absolute Git executable from PATH with argument arrays, literal pathspecs, optional locking disabled and machine-readable status. It strips environmental overrides for other checkouts and common secret variables. Subfolder views strip the repository prefix. Staged and working-tree patches have separate labels. Git-detected renames are paired. Last turn pairs unique exact moves. Other moves can appear as a deletion and an addition. Submodules are excluded. External diff and text conversion helpers are disabled. Use only trusted projects because repository settings and installed filters can affect Git.

Untracked regular files get a bounded text preview. Binary files, common credential filenames and large changes have explanatory messages. The preview limits are 256 KiB for new files and 512 Ki characters for combined patches. Git command output is capped at 4 MiB per invocation and each command has a 15-second timeout. Editor and preview requests check both lexical and real path containment. Directory junctions pointing outside the project, network paths, Windows device names and alternate streams are rejected. The desktop passes the canonical regular file to a known editor executable.

## Hermes reference

The supplied Hermes snapshot is MIT licensed by Nous Research. No implementation code was copied.

- `hermes_state.py` separates list, message, search and rename operations. `hermes_cli/web_server_sessions.py` keeps browsing queries distinct from owner-authorized mutations. ClaudeBase borrows that separation, leaving the SDK in control of native metadata.
- `hermes_cli/active_sessions.py` models live leases separately from persisted conversations. This motivates independent process reservations and history discovery.
- `hermes_cli/foreign_sessions.py` shows how to classify text, attachments and technical blocks. Its import path merges turns and normalizes roles for a different engine. ClaudeBase preserves the native conversation and maps only display blocks.
- `agent/runtime_session_store.py` and `web/src/lib/session-refresh.ts` illustrate single-owner persistence and stale-list detection. Desktop refreshes can read the SDK directly, avoiding an extra persistence host, cross-process write queue and polling server.

## Verification

Run `node --import tsx --test tests/workspace.test.ts` from the repository root. On Windows the workspace tests passed with Node 26.13.1, SDK 0.3.355 and Git 2.56.1. They use a disposable SDK configuration with a synthetic 150-message transcript plus a turn appended during paging, a compiled worker round trip, a real temporary Git repository and a Windows junction. They cover native rename preservation, Unicode search and paths, colliding project names, exact chronology, changed-file handling, secrets and invalid requests. The fixture suite does not exercise model execution.

Read-only checks also used existing local transcripts. A single Node run with bundled SDK and worker startup took 107 ms to list 23 sessions and 131 ms to retrieve a 41,308-character serialized page from a 41,992,054-byte transcript. Searching 23 sessions totaling 52,127,557 bytes for a random absent UUID took 100 ms in a separate direct TypeScript run excluding worker startup. These are local observations, not performance guarantees or packaged-app timings. No original transcript was renamed or edited in these checks.
A separate Electron 45.8.2 smoke check launched a temporary ASAR archive containing the compiled workspace and worker entry points with the SDK external. The worker successfully returned an empty list against an isolated empty profile. This checks worker startup in Electron independently of the final application package.

