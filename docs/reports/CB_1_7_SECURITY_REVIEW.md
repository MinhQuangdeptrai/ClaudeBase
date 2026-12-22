# Security review for 1.7 RC1

PASS scoped review and tests. No release blocker confirmed within the checks below. No penetration testing or policy changes.

- IPC and process isolation. src/main.ts validates the sending WebContents, main frame and exact local URL. Main and guest use sandbox, context isolation and no Node integration. Navigation and permission handlers restrict app navigation. src/browser.ts uses an isolated partition with web security, blocks downloads and checks navigation. Production adds no debugging switch. Playwright instrumentation is limited to dedicated test launches.
- Guest actions. Changed form owner, stale Enter and disabled optgroup regressions reproduced and fixed. Foreground lease controls the guest. Guest text remains untrusted, with no access to the privileged app renderer via the panel tool. No claim of general prompt injection resistance.
- Files and processes. Unit tests cover path escape, links, Windows devices and streams, private paths, image isolation, Unicode argv and abrupt parent exit. The engine uses argument arrays and shell false. Write reservations remain in main. The supervisor job contains children. No arbitrary diagnostics shell.
- Diagnostics. Random named pipe and key, bounded payload and connections, typed metadata and reconstructed fields. Unknown keys and test secrets excluded. Errors persist across a torn journal. Profile ACLs are the trust boundary. A local process running as the same user can read that profile. Keep live.json private. Human approval is required for cb_screenshot. No automatic sharing tested.
- Runtime controls. Full access preserved for foreground Chat and displayed in the UI. Three negative IPC tests reject elevation from background, Manager and Side Chat. A real PreToolUse hook blocked the first Write and remained intact. No auth settings, token files, native hooks or Codex settings modified.

## Remaining risks

|Severity|Evidence and mitigation|
|---|---|
|High impact configuration|Foreground Full access enables actions without routine prompts. Untrusted repositories and page instructions remain risky. Use trusted projects only, revoke panel control or select Plan mode before exploring untrusted content. Consider per-origin trust in a later migration.|
|Medium|Diagnostics protects against unrelated clients with a random capability, not malicious processes under the same Windows account. Restrict access to the Windows profile. No cross-account test.|
|Low|npm audit reported three low findings in the nested KaTeX, micromark-extension-math and remark-math chain, [GHSA-238p-pmpm-9mq7](https://github.com/advisories/GHSA-238p-pmpm-9mq7). No high or critical advisories. Runtime reachability not established. Avoid the suggested breaking forced downgrade and retest math with an upstream patch.|
|Medium operational|Sessions delete permanently on click as requested in RC3. Keep busy and draft guards. Rollback cannot recover deleted data.|

NOT VERIFIED all external pages, cross-frame dispatch races, other provider configurations, attended screenshot consent and independent Windows account isolation.
