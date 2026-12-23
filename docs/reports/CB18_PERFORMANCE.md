# 1.8 performance and token investigation

## Startup PASS

Windows x64, packaged 1.8 RC1 development build, five independent disposable profiles followed by a second launch of each. tests/idle17.mjs measures Playwright launch to visible prompt, then Electron process metrics after 4 seconds and 100 sequential IPC pings. Fresh is a new profile with disk caches uncontrolled, not a cold OS reboot. No credentialed prompt was submitted in this benchmark. Medians with minimum and maximum follow.

| Metric | Fresh | Warm |
| --- | --- | --- |
| Startup ms | 1715 (1698–1770) | 1724 (1680–1774) |
| Summed working sets MiB | 408.4 (405.1–409.8) | 404.7 (404.2–406.4) |
| 100 IPC round trips ms | 10.2 (9.6–12.2) | 10.1 (9.5–10.4) |
| Frame interval p95 ms | 4.4 (4.2–4.5) | 4.3 (4.3–4.6) |

Fresh startup samples in ms were 1698, 1700, 1715, 1726 and 1770. Warm samples were 1680, 1689, 1724, 1748 and 1774. No meaningful warm speedup established.

## Live observations PARTIAL

Electron working sets exclude standalone CLI children and may double-count shared pages. Single observations in packaged GUI tests, before final telemetry and guard edits. AGY after model discovery 425 MiB, running 429, after five switches 441. During mixed execution 451 and 455 MiB, immediately after cancelling one runtime 453 and 458 MiB. These are short samples and cannot establish steady-state leaks. AGY first tool at 4.17 s from ready, first text at 11.67 s, two further chunks at +115 and +170 ms. In the reverse cancellation case AGY continued streaming 546 ms after Claude reported stopped. The M1 foreground edit ended at 21.995 s and Manager at 4.312 s relative to Side Chat stop. Provider time and desktop overhead are not separated.

DeskDive child observed during attended use and absent afterward. AGY history load recorded exit 0. Simulated early executable exit returned both the AGY owner set and CLI count to zero. No deliberate repetition of model prompts for timing.

## SDK usage PASS for arithmetic, NOT VERIFIED for billing

Read-only historical 1.7 RC1 disposable transcript. Count each distinct native assistant message ID once across content blocks. The first turn had 24772 + 36128 + 36234 + 36327 + 36450 = 169911 input tokens. The next had 36544 + 36943 + 37148 + 37484 + 37645 + 37749 = 223513. The SDK result outputs were 31 and 53, cache counters zero. The adapter assigns the final SDK input counter once. These inputs exactly match the sum across five and six native requests with growing context, consistent with repeated context accounting. No evidence of duplicate UI addition. Zero cache fields do not prove absence of upstream caching. Provider-side billing, effective discounts and monetary cost remain unknown.

The test budget was six Claude and four AGY GUI submissions inclusive of cancellations. Used six and three. A submission can result in multiple native requests. No extra model was used for rendering, inspection or summarization.
