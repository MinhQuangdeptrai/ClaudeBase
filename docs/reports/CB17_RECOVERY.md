# Recovery and Manager queue review

## Reproduction and changes

- **FAIL before, PASS isolated retest** — When a saved chat was starting, Manager could queue a follow-up before the run IPC resolved. Rejecting startup produced no end event. The follow-up remained eligible for a future unrelated successful turn. An in-memory fixture ran the renderer dispatch and delivery functions against a deliberately rejected startup promise. The queue retained the second request before the patch. Both foreground and background rejection handlers now clear the affected queue, report the cancellation and emit the existing dropped-task audit. The same fixture then observed exactly one cancellation and an empty queue. No model response was involved.
- **FAIL before, PASS isolated retest** — Stopping while a resume checked the transcript released its workspace reservation and incorrectly cleared the previous crash marker. The isolated event fixture lost the earlier ID. The diagnostics test also reproduced the failure against RC3. The end handler now checks task ownership before clearing the marker. The fixture retained the old ID on pre-launch stop and removed the matching ID on active stop. Run the packaged diagnostics regression with `--cancel-startup` to check the stopped event, absence of child launch and marker persistence together. See the mission report for packaged results.

## Boundaries and evidence

- **PASS** — The dispatch fixture used a Full access target and observed a manual background request. Code inspection confirmed the main process rejects Full access on background, Manager and Side Chat requests. Manager and Side Chat reserve independent reader IDs. Background writers still take the workspace lock. Manual maps to native default permissions. Panel grants require a foreground writer.
- **PASS** — `npx --no-install tsx --test tests/reliability.test.ts` passed 5/5. The queue regression checks cancellation once, no replay on retry and sibling isolation. Typecheck, changed-file Prettier and whitespace checks passed.
- **NOT VERIFIED** — This review did not run a live provider or forcibly terminate a live writer. It does not establish restart recovery for every provider or ConPTY. Queues remain volatile. No prompts are persisted or replayed. Existing native session liveness checks depend on CLI registry and PID information.
