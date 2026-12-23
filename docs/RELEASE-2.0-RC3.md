# ClaudeBase 2.0 RC3 · Visual Identity, Live Usage & Final Stabilization

The native Claude Code and Antigravity runtimes keep their own sessions. The common composer uses the same searchable model control and discrete effort control. The active runtime accents are terracotta (#D97757) and blue (#8AB4F8). The conversation stores its original runtime attribution. Unsupported capabilities remain distinguishable from available controls.

## Account data

For a Claude Code project whose effective provider is exactly https://api.vilao.ai, the main process requests the account balance from the same tracking endpoint as the supplied statusline. It blocks redirects and uses the effective Claude Code credential only when its Vilao origin and token match the user-level Vilao account. It never executes the statusline or passes credentials to the renderer. Session usage and native estimates stay separate from account balance.

Antigravity quota comes from the native CLI command agy usage --json. The UI uses its reported groups and windows. When the installed CLI omits subscription plan or reset data, those fields are unavailable. Account probes use no prompts. Status refresh is independently cached per active backend, deduplicated, limited to one request per 30 seconds even on manual refresh, and backs off on failure. The renderer can adjust the periodic interval from 1 to 60 minutes. Stale data retains the last refresh time.

## Asset sources and licensing

The runtime and model marks are ordinary UI indicators and names. Third-party product logos require an authentic asset and verified permission to redistribute it. The supplied Antigravity mascot repository is MIT for its published contents, which include Minimal Orb. The Classic Antigravity Skin remains unavailable with verified rights. The local Clawd library remains compatible with portable ClaudeBase. Its NOTICE excludes sprite and clip artwork from the code license, so portable distribution does not contain that artwork. Users who have rights to the assets can keep them outside the development tree using Settings → Clawd. The composer hides the mascot when the source is unavailable. See CLAWD.md.

### Sources checked

- [Antigravity official product site](https://antigravity.google/) and [Google product branding guidance](https://about.google/brand-resource-center/guidance/).
- [Claude Code source and terms](https://github.com/anthropics/claude-code), [Gemini CLI source](https://github.com/google-gemini/gemini-cli) and [DeepSeek-V3 source](https://github.com/deepseek-ai/DeepSeek-V3).
- [AgyPet source and MIT license](https://github.com/ironsnake-change/agy-pet) lists the Minimal Orb example.
- [Claude Pet notice](Claude-Pet-NOTICE.txt) and [Clawd integration](CLAWD.md) describe the runtime-local asset lookup.

## Upgrade and rollback

RC3 keeps SQLite schema 2 and the RC2 recovery mechanism. Before changing installations, close the application and native terminals, then back up the entire profile and any native CLI data you want to preserve. Keep the RC2 executable and its matching resources together for rollback. Open a disposable copy when testing the upgrade. The Git checkpoint is claudebase-pre-2.0-rc3.

The app restores the selected Claude permission mode from the last recorded turn in the conversation. Native settings, hooks and tool approvals still apply.
