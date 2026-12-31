# Frontend report triage examples

Use this reference when the report is vague or multi-symptom and examples help calibrate routing.

## Example outputs

### WebView paint vs layout

Report: "Button still works after app resume, but text disappears in React Native WebView."

- Likely classes: `webview-bridge-pages` high; `design-to-code-fidelity` low unless reference mismatch exists.
- Evidence: native WebView video, DOM box metrics, hit-test result, screenshot after resume.
- First verification: confirm whether box receives taps while child paint disappears.

### Browser iframe handshake and sizing

Report: "Our embedded widget is blank for some partners; when it does load, the iframe height flickers and login disappears in Safari."

- Likely classes: `iframe-embed-contracts` high; `frontend-security-baseline` medium only if the underlying cookie/CSP policy needs a site-wide change.
- Evidence: parent iframe attributes, guest response headers, exact parent/guest origins, READY/init message trace, height messages, and third-party storage behavior.
- First verification: reproduce with two real origins and reject a wrong-origin/wrong-source message before changing layout code.

### Modal warning and scroll leak

Report: "Console says aria-hidden blocked because focused element is hidden; after closing drawer page cannot scroll."

- Likely classes: `overlay-focus-scroll-contracts` high, `a11y-contract-testing` medium.
- Evidence: active element before/after open, aria-hidden/inert timing, body overflow before/after close.
- First verification: keyboard open/close test with focus restore and body style assertions.

### Form stays invalid after correction

Report: "URL field shows invalid after I fix it; submit stays disabled."

- Likely classes: `constraint-validation-contracts` if native validity APIs are used; `js-form-validation-contracts` if a library owns form state.
- Evidence: component code around validity/error state and submit disabled logic.
- First verification: invalid -> valid edit sequence test.

### Payment page concern

Report: "Checkout embeds a Stripe iframe but also loads analytics and chat widgets."

- Likely classes: `payment-page-client-security` high; `frontend-security-baseline` possible for broader script/CSP review.
- Evidence: runtime script inventory, PAN/CVV field ownership, CSP/SRI/header state.
- First verification: inspect runtime DOM/network while entering test card data; do not infer PCI scope from source files alone.

### Analytics count anomaly

Report: "GA4 shows one page with far more views per user than any other page; the network tab shows no `collect` request when we navigate away, so the tag must be firing somewhere else."

- Likely classes: no single owner until the hits are reproduced. `frontend-security-baseline` possible if logout deletes an analytics opt-out or consent cookie (pre-login pages then count again); `browser-page-lifecycle-bfcache-contracts` possible if Back/Forward restores re-run page-view code.
- Evidence: a network capture with "Preserve log" on that spans page hide and unload, including `sendBeacon` and `fetch(..., { keepalive: true })` requests, plus the cookies present before and after each step.
- Trap: GA4 groups most events into batches of up to 20, sends held events when the user leaves the page, and does not batch in debug mode. A capture that stops at navigation, or one taken with debug mode on, does not show what production sends.
- First verification: reproduce the hits for one real sequence (cold load, log in, log out, leave) before attributing the count to a mechanism inferred from aggregate reports.

## Why this skill exists

41 focused skills can feel like too much when a raw user report mentions several domains at once:

- "The modal is visible, but keyboard focus is behind it."
- "Korean users press Enter and search submits too early."
- "The checkout page uses Stripe, but it also loads analytics."
- "The CSV export opens in Excel and runs weird formulas."

Without a triage layer, agents may choose the first keyword they see or load too many skills. This skill keeps the pack usable by ranking likely failure classes first.

## Routing quick reference

| Report | Good route | Avoid |
| --- | --- | --- |
| "Clickable but invisible in WebView" | Separate layout, hit-test, paint, and host lifecycle evidence. | CSS retry or desktop Chrome-only fix. |
| "aria-hidden warning in modal" | Inspect active element, hidden subtree, focus restore, and scroll lock. | Generic a11y checklist without runtime state. |
| "CSV export user data" | Inspect final spreadsheet cells and formula policy. | Calling every CSV string a vulnerability. |
| "Payment page loads third-party scripts" | Inventory runtime scripts and PAN/CVV boundary. | Declaring payment compliance from source alone. |
| "Hydration warning after login redirect" | Separate URL state, auth state, and first-render determinism. | Treating it as only router or only SSR before evidence. |

## Evidence status

This document contains synthetic routing examples, not external OSS defect evidence. Use it to pick follow-up skills and evidence gaps. Use [`skill-evidence-coverage.md`](../../../docs/skill-evidence-coverage.md) to see each skill's evidence status. Use [`oss-validation-cases.md`](../../../docs/oss-validation-cases.md) and per-skill references when you need source-backed examples.

## Sources

- Google Analytics Help, [GA4] About events, "Understand event grouping": most events are "grouped together (or batched), where each batch has up to 20 events"; "Containers loaded in debug mode never batch events"; "Events that are held by your device are sent when a user leaves a page" (checked 2026-10-14): <https://support.google.com/analytics/answer/9322688>
- MDN, `Navigator.sendBeacon()`: intended for sending analytics data, and "the most reliable way" to send end-of-session data is on `visibilitychange` to `hidden`: <https://developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon>

### Automated UI reports

Report: "The list loaded. At two widths the sort control fails button-name, and a region warning repeats for every row. Layout shift passed."

- Start with `a11y-contract-testing`. Check the rendered role, accessible name and keyboard path on the sort control after data arrives.
- Use `semantic-markup-contracts` for the shared page structure. Inspect landmark boundaries before treating individual rows as independent defects.
- Compare the same sort and results after correction. A passing shift measurement gives no reason to start a performance investigation.

Report: "A narrow screen overflows, the filter resets on reload, and the load exceeded the layout shift budget."

- Use `core-web-vitals-performance-contracts` for the shift. Locate the moving element and timing.
- Keep overflow unresolved until a normal and a long label, or the table and page scroll containers, isolate the trigger. Use `i18n-copy-and-layout` for a translation-specific break or `large-list-data-grid-contracts` for grid-specific sizing.
- For the filter, establish the intended persistence rule. Compare the displayed selection, URL and restored data before choosing a storage or cache investigation. If the filter lives inside a dialog and only focus restoration fails, use `overlay-focus-scroll-contracts` instead.

Control: "No violations, all budgets met, manual contrast check pending." Report the open check. Do not invent a defect or load a specialist solely to fill a slot.
