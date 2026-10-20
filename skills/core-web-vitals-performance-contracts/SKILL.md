---
name: core-web-vitals-performance-contracts
description: "Use when field or lab Core Web Vitals regress and the cause must be attributed: LCP is discovered late or blocked, CLS comes from unreserved media/fonts/injected UI/layout animation, INP is delayed by long tasks or heavy handlers, or slow TTFB gates the page. Covers whole-page LCP/CLS/INP/TTFB evidence and budgets. Use responsive-image-contracts for srcset/sizes/fetchpriority mechanics and ssr-hydration-mismatch for SSR streaming correctness. Wiring the web-vitals library for field capture belongs here; no sibling owns RUM."
---

# Core web vitals performance contracts

Core Web Vitals are three field metrics — LCP (loading), CLS (visual stability), INP (responsiveness) — whose p75 "good" thresholds are 2.5 s, 0.1, and 200 ms respectively — plus TTFB as an upstream diagnostic. This is a review lens for attributing a failing vital to a specific element, shift, or task and prescribing the narrowest fix; it is not a metrics tutorial (web.dev owns that).

## Checklist (lead with the trap)

1. **Name the real LCP element before you optimize anything.** LCP is whatever the largest in-viewport paint is on that load — often an `<img>`, but it can be a text block, a `<video>` poster, or a CSS `background-image`. Read it from a trace / `PerformanceObserver` / DevTools, not from "the hero looks big." A preload or `fetchpriority="high"` aimed at the wrong element wastes bandwidth and can demote the true LCP resource.
2. **The LCP resource must be discoverable early and never lazy.** It belongs in the initial HTML `src`/`srcset` so the preload scanner finds it; late-discovered ones (CSS `background-image`, script-loaded) need `<link rel="preload">` — and preloaded images still default to low priority, so pair with `fetchpriority="high"`. `loading="lazy"` on the LCP element is always a bug.
3. **Unblock the critical path and TTFB before micro-tuning.** Render-blocking CSS/synchronous `<script>` in `<head>` and a slow TTFB (aim under 800 ms) can make good LCP unreachable regardless of image work — check them and non-streaming SSR before blaming the asset.
4. **Attribute every layout shift to a source — don't just quote the CLS number.** Each shift traces to something concrete — an unreserved media/iframe/embed/ad box, a web-font swap with mismatched fallback metrics (FOUT reflow), a consent banner or toast injected above existing content, or an animation of layout properties. Fix the source, not the aggregate.
5. **Reserve space and animate on the compositor.** Give media and late/async content an explicit box (`width`/`height` or `aspect-ratio`), tame font swap with `font-display: optional` for body text or a metric-matched fallback via `size-adjust`, and animate `transform`/`opacity` — never layout properties.
6. **INP: break up long tasks and shrink handler work.** INP (good ≤200 ms, needs improvement 200–500 ms, poor >500 ms at p75; it replaced FID) has three phases — input delay, processing, presentation. A long task (>50 ms) overlapping the interaction inflates whichever phase it lands on. Do the minimum in `click`/`keydown`/`pointerdown` handlers, defer non-urgent work, and yield with `scheduler.yield()`/`scheduler.postTask()` so the browser can paint feedback first — feature-detect each method (`globalThis.scheduler?.yield`, `?.postTask`): not every engine ships the Scheduler API (check MDN compat; checked 2026-09-25), so keep a `setTimeout(0)`/`requestIdleCallback` chunking fallback. Watch `setInterval` and third-party timers that steal the main thread.
7. **INP: budget hydration and render bursts.** A large hydration pass or one big render/state update is a long task that inflates input delay exactly when users first interact (the main thread is busiest at startup). Attribute it with Long Animation Frames (`blockingDuration`) rather than guessing which script is at fault.
8. **Measure transfer on the real serving path after an asset-format change.** Swapping a format (a zipped animation for raw JSON, a raster for SVG) moves compression from the file to the server: check `Content-Encoding` and transferred bytes on the URL users actually hit, not file size. Framework asset prefixes cover build output only — Next.js `assetPrefix` "does not influence" files in `public/` — so static files can still come from an origin that does not compress them; prefix them yourself and re-measure.
9. **Do not hold first render on non-critical lookups.** Awaiting a geo/IP lookup, recommendation, or secondary locale before the first paint adds its full latency to FCP/LCP. Render the default, apply the result when it arrives, and make late consumers read the current value after subscribing (the race itself → async-effect-race-contracts).
10. **Check that bundle splits actually moved code.** A dynamic import does not leave the shared/entry chunk while any eagerly loaded module (an error page, the app shell) still imports the same module statically — confirm with build stats, not the source diff. `"sideEffects": false` lets the bundler drop unused re-exports, but files with import-time effects (CSS imports, global registration, polyfills) must be listed in the `sideEffects` array or they are pruned; compare rendered screens before and after.
11. **Keep synthetic visits out of field metrics.** A reporter that skips automated sessions by checking `navigator.webdriver` (true when the browser is controlled by automation) is defeated when a smoke script overrides that flag to exercise the reporting code; runs against production then add uniform fast-device samples to real-user percentiles. Leave the guard intact for production runs and check reporting in a non-production environment; if a production check must send, mark the beacon so the collector can drop it, and confirm at the collector what arrived instead of trusting client-side request interception for page-hide beacons.

## Quick probes

`rg` only surfaces candidates — attribution needs a trace: Lighthouse / PageSpeed Insights (lab + CrUX field), the DevTools Performance panel (LCP marker + Layout Shifts track), and the `web-vitals` library with Long Animation Frames in the field.

```sh
rg -n 'loading=.?lazy|data-src|data-srcset|lazyload' src/ app/ public/ 2>/dev/null   # LCP image deferred / JS-loaded?
rg -n 'fetchpriority|rel=.?preload' src/ app/ 2>/dev/null                             # is the LCP resource prioritized at all?
rg -n '<img|<iframe|<video' src/ app/ 2>/dev/null | rg -v 'width|height|aspect-ratio' # media with no reserved box -> CLS
rg -n 'font-display|size-adjust|@font-face' src/ app/ 2>/dev/null                     # FOUT reflow risk on swap
rg -n 'transition:|animation:|animate\(' src/ app/ 2>/dev/null | rg 'top|left|right|bottom|width|height|margin' # layout-animating -> CLS/jank
rg -n 'addEventListener\(.?.?(click|input|keydown|pointerdown)|onClick=|onInput=' src/ app/ 2>/dev/null # heavy interaction handlers -> INP
rg -n 'setInterval\(|scheduler\.yield|scheduler\.postTask|requestIdleCallback' src/ app/ 2>/dev/null    # long-task / yielding signals
```

## Boundary with sibling skills

- This skill: whole-page LCP/CLS/INP/TTFB budgeting — which element is LCP, whether it is discoverable + prioritized + unblocked, per-shift CLS attribution, main-thread/long-task/INP work.
- **responsive-image-contracts** — `srcset`/`sizes`/`fetchpriority`/`<picture>` mechanics; it owns image-load priority for the LCP `<img>`, this skill owns whether that image is even the LCP element and the whole-page budget.
- **ssr-hydration-mismatch** — hydration correctness and SSR streaming mechanics; this skill owns hydration *cost* as an INP/long-task source, that skill owns the mismatch itself.
- **css-transition-animation-contracts** — enter/exit animation lifecycle and completion events; this skill owns layout-property animation as a CLS/INP source.
- **client-error-observability-contracts** — error capture and payloads (stacks, source maps, rejections); it does not capture performance metrics. Field capture of vitals is wired here with the `web-vitals` library (`onLCP`/`onCLS`/`onINP`, the `web-vitals/attribution` build for root-cause data, `navigator.sendBeacon` to an analytics endpoint); no sibling owns RUM.

## PR-worthiness gate

Count a Core Web Vitals finding only when all hold:

1. There is evidence the metric is actually failing — field/CrUX data or a lab trace — not a hunch that code "looks slow."
2. The finding is attributed to a specific element, shift, or task, not to the aggregate score.
3. The fix is narrow: one preload/`fetchpriority`/de-lazy on the true LCP element, one reserved-box/`aspect-ratio`/`font-display`, or one handler split/yield.

Reject weak findings:

- A hero image with `fetchpriority="high"` and no lazy attribute is a positive control, not a defect.
- `loading="lazy"` on below-the-fold images is correct and expected.
- A CLS number with no attributable source is not yet a finding — get the trace first.
- INP micro-tuning with no field signal is speculative; measure before prescribing.

## Output shape

- **Vital**: LCP | CLS | INP | TTFB.
- **Attribution**: the actual LCP element / shifting element / blocking task, with file/line plus trace evidence.
- **Symptom**: late-discovered or lazy LCP, render-blocking or slow TTFB, unreserved box, FOUT reflow, injected banner, long task/heavy handler, hydration burst.
- **Fix**: smallest change — preload + `fetchpriority`, de-lazy, `aspect-ratio`, `font-display`, reserve a box, split/yield the task.
- **Verification**: re-measure (Lighthouse, DevTools trace, or field `web-vitals`) and confirm the target metric moved.

## Sources

- webpack Tree Shaking guide (`sideEffects` flag; side-effectful files and `*.css` listed in an array) — <https://webpack.js.org/guides/tree-shaking/>
- Next.js `assetPrefix` (covers `_next/static`; "does not influence" files in the `public` folder — "you'll have to introduce the prefix yourself") — <https://nextjs.org/docs/pages/api-reference/config/next-config-js/assetPrefix>
- LCP metric and Optimize LCP (preload scanner, never lazy-load the LCP image) — <https://web.dev/articles/lcp> , <https://web.dev/articles/optimize-lcp>
- Fetch Priority API (preload keeps low priority without it) — <https://web.dev/articles/fetch-priority>
- CLS metric and Optimize CLS (reserve space, late-injected content) — <https://web.dev/articles/cls> , <https://web.dev/articles/optimize-cls>
- Best practices for fonts (`font-display: optional`, `size-adjust`) — <https://web.dev/articles/font-best-practices>
- INP metric (good ≤200 ms, poor >500 ms at p75, replaced FID, three phases) — <https://web.dev/articles/inp>
- Web Vitals overview (LCP 2.5 s, INP 200 ms, CLS 0.1 "good" thresholds, p75) — <https://web.dev/articles/vitals>
- `web-vitals` library README (`onLCP`/`onINP`/`onCLS`, attribution build, `sendBeacon` to an analytics endpoint), pinned — <https://github.com/GoogleChrome/web-vitals/blob/01e8b5d444810e2b81afd2b1b0194399185499a7/README.md>
- Optimize INP, long tasks, and input delay (yield, third-party timers) — <https://web.dev/articles/optimize-inp> , <https://web.dev/articles/optimize-long-tasks> , <https://web.dev/articles/optimize-input-delay>
- TTFB and Optimize TTFB (under 800 ms, streaming SSR) — <https://web.dev/articles/ttfb> , <https://web.dev/articles/optimize-ttfb>
- Find slow interactions in the field (Long Animation Frames, `blockingDuration`) — <https://web.dev/articles/find-slow-interactions-in-the-field>
- MDN — Scheduler: `yield()` method (feature detection) — <https://developer.mozilla.org/en-US/docs/Web/API/Scheduler/yield>
- MDN — Navigator.webdriver ("indicates whether the user agent is controlled by automation", so co-operating pages can take alternate code paths during automation): <https://developer.mozilla.org/en-US/docs/Web/API/Navigator/webdriver>
