# Windows performance observations

PASS measurement only. Node 26.13.1 with Playwright Electron. Run `node tests/idle17.mjs <exe>` with no provider prompt. Each executable gets an empty workspace and profile, then a restart using that profile. Fresh means fresh profile, not flushed disk cache. The renderer waits for Prompt, settles 2.5 s and samples app metrics after 1.5 s. IPC is 100 sequential ping calls. Frame p95 is 30 idle requestAnimationFrame intervals.

|Version|Profile|Prompt ms|Aggregate CPU %|Working set MiB|100 IPC ms|Frame p95 ms|
|---|---|---:|---:|---:|---:|---:|
|1.6 RC3|Fresh|1811|0.66|420.8|13.6|4.2|
|1.6 RC3|Warm|1772|0.47|416.1|10.5|4.5|
|1.7 RC1|Fresh|1920|0.47|423.2|10.3|4.3|
|1.7 RC1|Warm|933|0.40|549.7|9.6|4.4|

One pair per version. Shared machine, concurrent QA activity and startup timing affect these samples. The larger RC1 warm sample warrants repeated sampling after discovery settles. A single sample cannot establish a leak or speedup. Independent RC1 diagnostics launch reached Prompt at 976 ms. Preferences IPC median 0.20 ms, p95 0.60 ms. Main timer drift p95 6.18 ms over 50 timers. See .test/perf16.log and .test/perf17.log.

## Live work
PASS two buffered turns. Browser 22492 ms, file 25289 ms including one hook rejection. First-text signals reached renderer for both, final blocks remained buffered. Reported input/output 169911/31 and 223513/53, cache reads/writes both zero. These are SDK counters across tool activity. They do not establish billing or a cause. Do not repeat paid calls solely for benchmarking. In src/engine.ts snapshot=false applies with panel grants to refresh resumed tool definitions. Keep it pending a controlled cache experiment that also changes grants between turns. Guest DOM output caps text near 6000 characters, 60 controls and 20 options per select. URLs omit query strings in summaries.

NOT VERIFIED actual snapshot byte distribution, streaming CPU overhead, time to switch long sessions, sustained memory slope and incremental diagnostic cost. Follow up with a repeated seat-matched benchmark before changing rendering or caching.
