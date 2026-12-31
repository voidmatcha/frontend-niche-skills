# UI regression protocol

Run `npm test` from `tools/ui-audit`. Keep fixtures and budgets fixed for comparisons. Require the expected fault signals and no unexpected ones. Treat an assertion failure, missing precondition or unavailable measurement separately from a clean control. Do not count parent tests as samples.

## Reduced open-source observations

Two local open-source builds supplied the cases in `cases.json`. A list view had an unnamed sort control and row toggles. A welcome page had a focusable input without a name. In the original pages at 1440 × 900, supply a temporary accessible name in the disposable DOM, rescan the same element and remove the name to reproduce the original result. Do not persist changes. The sort and input observations reproduced in all three engines. The unnamed row toggles appeared only in Chromium.

The regression replaces these pages with minimal markup. For each case in each engine, `benchmark.test.mjs` checks the original rule and repeats with a direct label and a referenced label. Score a miss if the expected violation is absent, a false positive if either named variant still reports the selected rule. These nine positive and eighteen negative checks measure only the named rules. They cannot establish whole-page accessibility or estimate prevalence.

## Submission decision

Require a repeatable trigger on the target version, a user task affected by the failure, and a matched control that isolates it. For the sort and toggle cases, verify which action a keyboard or screen reader user can identify. For the zero-size input, establish whether it participates in the intended interaction before suggesting a label or removing focusability. Hold all three as leads until impact and project expectations are established. A passing reduced case alone never qualifies a patch.

For the other tests compare each injected variant with its clean fixture in the same browser. Keep missing timing samples and unsupported emulation out of detection counts. Multi-signal cases measure a scenario as a unit. The load smoke test deliberately combines several symptoms and is scored separately.
