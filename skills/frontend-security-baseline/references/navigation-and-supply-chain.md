# Navigation & supply chain

## Contents

- [Reverse tabnabbing and the opener reference](#reverse-tabnabbing-and-the-opener-reference)
- [Open redirects: allow-list, never denylist](#open-redirects-allow-list-never-denylist)
- [Reproducible installs: `npm ci`, not `npm install`](#reproducible-installs-npm-ci-not-npm-install)
- [Lifecycle scripts run arbitrary code at install](#lifecycle-scripts-run-arbitrary-code-at-install)
- [Typosquatting, slopsquatting & dependency confusion](#typosquatting-slopsquatting--dependency-confusion)
- [Nothing shipped to the browser is secret](#nothing-shipped-to-the-browser-is-secret)
- [Find these in your codebase](#find-these-in-your-codebase)
- [Sources](#sources)

Two classes of "looks handled" bugs. Outbound navigation: browsers fixed the anchor default, so teams either cargo-cult the old fix or quietly reopen the hole the moment they switch to `window.open`. Supply chain: the dangerous code runs at **install** time, on the dev's machine or the CI runner, before anyone reviews a line — long before the bundle ships.

## Reverse tabnabbing and the opener reference

- On every outbound link that opens a new tab, set `rel="noopener noreferrer"`. `noopener` severs the new page's `window.opener` handle so it can't navigate your original tab to a look-alike phishing page; `noreferrer` additionally strips the `Referer` header. MDN (`noopener`): *"instructs the browser to navigate to the target resource without granting the new browsing context access to the document that opened it — by not setting the Window.opener property on the opened window (it returns null)."*
- Modern browsers already imply `noopener` for `target="_blank"` on these elements, so fresh anchor HTML is protected by default. MDN: *"Setting `target=\"_blank\"` on `<a>`, `<area>` and `<form>` elements implicitly provides the same `rel` behavior as setting `rel=\"noopener\"` which does not set `window.opener`."* Treat this as a baseline, not a reason to drop the explicit attribute: it doesn't add `noreferrer` (referrer still leaks), and it doesn't cover older engines, email/PDF/WebView surfaces, or framework router components that don't inherit the anchor default.
- The expensive regression: `window.open()` is **not** covered by that implicit default — it returns a usable `opener` unless you opt out. Code that migrates from `<a target="_blank">` to a JS click handler calling `window.open(url)` silently reintroduces the opener leak the team thought browsers had solved. Pass the features string: `window.open(url, '_blank', 'noopener,noreferrer')`. MDN (`Window.open`): *"noreferrer: If this feature is set, the browser will omit the Referer header, as well as set noopener to true."* (And never restore opener access — `rel="opener"` — for an untrusted destination.)

## Open redirects: allow-list, never denylist

- Don't redirect to a raw user-controlled URL. Prefer accepting a short name/ID/token mapped server-side to the real target. OWASP: *"Where possible, have the user provide short name, ID or token which is mapped server-side to a full target URL."* If you must accept a URL, validate the host against an allow-list of trusted hosts (OWASP sanctions a list of hosts or a regex; we additionally recommend a **real URL parser** over a hand-rolled regex, since regex host checks are error-prone), and otherwise show a "you are leaving this site" interstitial.
- The trap is reflecting `?next=`/`?returnUrl=` and "validating" it with `startsWith` or a denylist of bad hosts. Encoding tricks, the userinfo separator (`https://yoursite.com@evil.com`), and protocol-relative URLs (`//evil.com`) sail through string checks, turning your trusted domain into a phishing and OAuth-token-theft launchpad. OWASP: *"This should be based on an allow-list approach, rather than a denylist."*

## Reproducible installs: `npm ci`, not `npm install`

- Commit the lockfile and install with `npm ci` (or `yarn install --frozen-lockfile` on Yarn 1; `yarn install --immutable` on Yarn 2+, where `--frozen-lockfile` is a deprecated alias) in CI and production builds. These install strictly from the lockfile and abort on any mismatch, instead of silently resolving new versions.
- The trap: `npm install` in CI lets a `package.json`/lockfile mismatch — or a semver range — pull in a newer, never-reviewed version, defeating the point of having a lockfile (the same loose resolution that let the 2021 ua-parser-js account hijack reach projects whose caret ranges resolved one of its three malicious versions while they were live — a strict `npm ci` pinned to a reviewed lockfile would not have). OWASP: *"When they detect an inconsistency between the project's package.json and the lockfile, they compensate for such change based on the package.json manifest by installing different versions than those that were recorded in the lockfile. This kind of situation can be hazardous for build and production environments."*

## Lifecycle scripts run arbitrary code at install

- Set `ignore-scripts=true` in your project `.npmrc` to block automatic execution of dependency `preinstall`/`install`/`postinstall` scripts. When a specific package legitimately needs them (e.g. native builds like `sharp`), grant it via an explicit allow-list (e.g. `@lavamoat/allow-scripts`) rather than re-enabling scripts globally.
- This is the lowest-friction supply-chain vector — eslint-scope (a malicious `postinstall` that tried to exfiltrate `.npmrc` tokens), crossenv (sent environment variables "from its installation context"), and the Shai-Hulud worm (a post-installation script) all ran at install time: a poisoned transitive package runs the moment it's installed, with full access to SSH keys, cloud creds, and npm tokens, before any code review. (`ignore-scripts` does not stop build- or run-time injection such as the 2018 event-stream/flatmap-stream attack, whose payload executed during a downstream project's release build rather than on install — `npm ci`, lockfiles, and provenance/allow-list review cover that vector.) OWASP: *"bad actors may create or alter packages to perform malicious acts by running any arbitrary command when their package is installed… When installing packages make sure to add the --ignore-scripts suffix to disable the execution of any scripts by third-party packages. Consider adding ignore-scripts=true to your .npmrc project file, or to your global npm configuration."*

## Typosquatting, slopsquatting & dependency confusion

- Before adding any new dependency — especially one an AI assistant suggested — confirm it exists and is legitimate (`npm view <pkg>`: download counts, publish date, a real repository). Names are first-come, first-served with no proof of ownership, so one mistyped or hallucinated name (`node-fetch-promise` vs `node-fetch`) installs attacker code.
- Dependency confusion is the sharper edge: publishing a public package matching your **internal** name with a higher version makes the installer prefer the malicious public one. OWASP: *"A dependency confusion attack occurs when an attacker publishes a malicious package on the public npm registry using the same name as your internal private package, but with a higher version number."* The defense is scoped names pinned to your private registry: *"Always use scoped package names for internal packages (e.g., @yourorg/package-name instead of package-name)"* — and teams leak internal names through public `package.json` files and job postings without realizing it.

## Nothing shipped to the browser is secret

- Never hardcode API keys, credentials, internal IPs, or hidden admin routes in client-side JS — anything shipped to the browser is readable. Route privileged calls through a server-side proxy and keep the secret on the server. OWASP WSTG: *"many programmers also hardcode sensitive information in JavaScript variables on the frontend. Sensitive information can include (but is not limited to): Private API Keys."* An under-restricted key (e.g. a Google Maps key usable on unrestricted APIs) means *you* pay for the attacker's usage.
- Don't publish production source maps. Minification is not obfuscation — and a leftover `.map` file, reachable by appending `.map` to a JS URL, restores the full original source. OWASP WSTG: *"source map files or files for debugging if released to the production environment will make their source more human-readable. It can make it easier for attackers to find vulnerabilities from the frontend or collect sensitive information from it."*
- Build-time flags that strip internal/QA code fail open when they are serialized twice. webpack `DefinePlugin` treats a string value as a code fragment, so the usual form is `JSON.stringify(false)`; Next.js `compiler.define` already `JSON.stringify`s each value, so passing `JSON.stringify(false)` there yields the string `"false"`, which is truthy — every `if (__FLAG__)` branch ships. Pass raw values to `compiler.define` (or use `DefinePlugin` directly), and gate releases on a check that searches the production chunks for a marker string from the stripped code.

> Subresource Integrity for third-party `<script>`/`<link>` (and the
> `crossorigin`-or-the-load-fails trap) lives in
> [csp-and-headers](./csp-and-headers.md), alongside the rest of the header story.

## Find these in your codebase

The `window.open`, redirect-param, and CI-install probes live in the SKILL.md "Quick probes" triage block — kept there as the single source of truth. Every hit is a review point, not an automatic bug.

## Sources

- Build-time define: webpack [`DefinePlugin`](https://webpack.js.org/plugins/define-plugin/) ("If the value is a string it will be used as a code fragment"; examples use `JSON.stringify(true)`); Next.js pinned [`packages/next/src/build/define-env.ts#L60-L71`](https://github.com/vercel/next.js/blob/40f1d7814d8f1ab3d9e169b389015b8d6f258fb3/packages/next/src/build/define-env.ts#L60-L71) (`serializeDefineEnv` "JSON stringifies each value") and [`#L340-L348`](https://github.com/vercel/next.js/blob/40f1d7814d8f1ab3d9e169b389015b8d6f258fb3/packages/next/src/build/define-env.ts#L340-L348) (`compiler.define` entries join that env; checked 2026-10-09).
- MDN — [`rel="noopener"`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/noopener) (severs `window.opener`; implicit-`noopener` default for `target="_blank"`)
- MDN — [`Window.open()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/open) (`window.open` not covered by the anchor default; `noreferrer` omits `Referer` and sets `noopener`)
- OWASP — [Unvalidated Redirects and Forwards Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html) (map a server-side ID; allow-list not denylist; interstitial)
- OWASP — [NPM Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html) (`npm ci` over `install`; `ignore-scripts`; dependency confusion & scoped names)
- Yarn — [`yarn install`](https://yarnpkg.com/cli/install) (`--immutable` makes Yarn "abort with an error exit code if the lockfile was to be modified"; `--frozen-lockfile` is a backward-compatibility alias, "but it will be removed in a later release") · Yarn 1 — [`yarn install`](https://classic.yarnpkg.com/lang/en/docs/cli/install/) ("If you want to ensure yarn.lock is not updated, use --frozen-lockfile")
- GitHub Advisory — [GHSA-pjwm-rvh2-c87w: Embedded malware in ua-parser-js](https://github.com/advisories/GHSA-pjwm-rvh2-c87w) (three malicious versions: 0.7.29, 0.8.0, 1.0.0); maintainer report in [ua-parser-js#536](https://github.com/faisalman/ua-parser-js/issues/536) ("someone was hijacking my npm account")
- ESLint — [Postmortem for Malicious Packages Published on July 12th, 2018](https://eslint.org/blog/2018/07/postmortem-for-malicious-package-publishes/) (`eslint-scope@3.7.2` "contained the same malicious postinstall script")
- npm blog — [`crossenv` malware on the npm registry](https://blog.npmjs.org/post/163723642530/crossenv-malware-on-the-npm-registry) (typosquat "sending environment variables from its installation context")
- Palo Alto Networks Unit 42 — ["Shai-Hulud" Worm Compromises npm Ecosystem](https://unit42.paloaltonetworks.com/npm-supply-chain-attack/) ("a worm that executes a post-installation script")
- npm blog — [Details about the event-stream incident](https://blog.npmjs.org/post/180565383195/details-about-the-event-stream-incident) (payload altered code "When a developer at Copay runs one of their release build scripts")
- OWASP WSTG — [Review Web Page Content for Information Leakage](https://wstg.owasp.org/latest/4-Web_Application_Security_Testing/01-Information_Gathering/05-Review_Web_Page_Content_for_Information_Leakage/) (no hardcoded secrets in client JS; production source maps expose source)
