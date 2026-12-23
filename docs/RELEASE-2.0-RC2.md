# ClaudeBase 2.0 RC2 · Efficiency & Reliability

## Usage and context

Open Usage Center in Settings or from the usage indicator. Claude SDK result usage is per submitted turn for the main loop. Some turns make multiple main model requests. The SDK reports separate input, output, cache reads and cache creation. Cache categories are included once in the view's combined input total. Model totals and cost estimates from the SDK can be cumulative after resume. Read them on the turn detail without adding them across resumed turns. AGY ACP does not supply equivalent token and cost counters in the integration. Prices keyed by exact model ID and configured provider label produce optional main-loop estimates. They do not reconstruct invoices. Exports omit raw transcripts, paths, session identifiers and replayable payloads.

Open Context beside the composer or from Panels to see the current draft, recent conversation transfer, memory records and image references. The preview uses current project data. A change to the project or notes can alter the next payload. Independent manager and Side Chat requests use their existing scoped input. They never import main-context memory. Presets apply to the next outgoing context payload. Native model limits and caches remain under the runtime's control.

## Storage and recovery

RC2 verifies SQLite integrity before opening the workspace. For RC1 databases it creates a verified SQLite backup in the profile backups folder before applying schema version 2. The migration adds turn metrics, prices and the memory delivery index in one transaction. Existing IDs and transcripts retain their format. If opening fails, quit or select a verified ClaudeBase backup. Restoring saves previous database and sidecar files with a unique suffix and restarts the app. Keep the entire profile backed up. Restore application preferences and native CLI data independently as needed.

For rollback, close both versions and use the pre-migration database with RC1. Restore from a matching full-profile backup to include preferences and local UI state. An older schema does not retain new turns after the backup. Keep the active RC2 profile separately if you need those records.

## Markdown

Memory can watch the configured vault for changes. Automatic sync waits for edits to settle and periodically checks for missed events. A vault conflict exposes Keep ClaudeBase and Use Markdown. Keep ClaudeBase saves the alternate Markdown version as a separate note. Use Markdown updates the local record. Deletion prevents future retrieval. Earlier prompts, native transcripts and audits can retain older copies. Secrets are filtered by heuristics.
