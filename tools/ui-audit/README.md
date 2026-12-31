# Optional local UI audit

Use a full checkout, Node 22.20 or newer and npm. From this directory run:

```sh
npm ci --ignore-scripts
npx playwright install chromium firefox webkit
npm test
UI_BROWSERS=chromium,firefox,webkit UI_READY_TEXT='Runs' npm run audit -- http://127.0.0.1:3000/
```

For Lighthouse set `CHROME_PATH` to a compatible Chrome or Chromium executable if needed. The default on macOS is installed Google Chrome. Elsewhere it is the Playwright Chromium executable. The test suite runs paired probes on three engines and a Chromium load smoke test with one run per fixture.

## Read-only report

Use a disposable, public-safe HTTP page on localhost or 127.0.0.1. Repeated visits must be safe. The page can load external resources and follow redirects before the final URL check. Never provide private pages, credentials, query strings or fragments. The runner performs no business actions. It rejects a changed destination except for an exact appended `#/` with `UI_ROOT_HASH=1`.

- The first JSON line groups overflow, axe violations and incomplete manual checks by engine and width (375, 768, 1440 CSS pixels). The default is Chromium. Optional `UI_READY_TEXT` waits for an exact visible label in Playwright.
- The second line reports three fresh mobile Lighthouse navigations in Chrome, independent of the label wait. Inspect `lcpMs` against your own load budget. The local median CLS budget is 0.1. Temporary reports are deleted. Redact URLs and local guide paths before sharing.
- Exit 1 with both records indicates a violation, overflow or failed CLS budget. Treat a thrown error or missing record as an incomplete run. A clean result leaves manual checks open.

## Opt-in interaction probes

Only use explicit adapters in a disposable project test. See the matching test modules for complete examples. Supply locators and callbacks that wait for the intended data, observe requests independently and fail on missing preconditions. Never infer actions from page text or report contents.

| Module | Contract to exercise |
| --- | --- |
| `interactions.mjs` | Tab and reverse Tab, Escape and focus return, newest response wins, loading clears on failure, one submission per attempt, retry and optimistic rollback |
| `media.mjs` | Simulated denial, missing device, interrupted track and retry with exactly one attached live track |
| `presentation.mjs` | German and CJK clipping, RTL order, synthetic composition, explicit theme colors, grid identity and render count, filter and scroll after back or reload |

Pass observed signals into the same router from a project test:

```js
import {probeDialog} from './interactions.mjs';
import {route} from './routing.mjs';

export async function checkModal(page, adapter) {
  const signals = await probeDialog(page, adapter);
  const screens = [{width: page.viewportSize()?.width, signals}];
  return {screens, guidance: route(screens, {failed: false})};
}
```

Keep raw signals even when the router limits follow-ups to three specialists plus general triage. Resolve guides only in a trusted pack. A missing guide leaves its path null. No guide is executed. Reproduce under matched conditions, isolate the failing action, confirm user impact and repeat with a control before proposing a fix.

The grid probe compares a test-supplied render counter and an optional click duration against local budgets. A missing timing sample is unknown. A single click cannot establish field INP. Theme probes cover identical foreground and background on opaque labels. Keep unsupported emulation manual. Confirm real IME, physical devices, permission prompts and assistive technology separately. See `evals/ui-audit/README.md` at the repository root for scoring.
