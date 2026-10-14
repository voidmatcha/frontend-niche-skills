# Layout: expansion & direction

## Contents

- [Text expands](#text-expands)
- [Weight change on hover or active](#weight-change-on-hover-or-active)
- [RTL & language markup](#rtl--language-markup)
- [RTL retrofit in a codebase that already ships an RTL locale](#rtl-retrofit-in-a-codebase-that-already-ships-an-rtl-locale)
- [Sources](#sources)

The space copy lives in. Translated text changes length, height, and reading direction — layouts measured once in English break on all three axes.

## Text expands

Translated text is usually **longer** than English, and the shorter the source string, the larger the expansion — exactly the strings squeezed into buttons, tabs, and labels. W3C publishes IBM's average expansion rates (English → European languages):

| English source length | Average expansion |
|-----------------------|-------------------|
| up to 10 chars | 200–300% |
| 11–20 | 180–200% |
| 21–30 | 160–180% |
| 31–50 | 140–160% |
| 51–70 | 151–170% |
| over 70 | 130% |

(Values as published by W3C; the non-monotonic 51–70 row is in the source, not a typo here.)

- **Design for reflow** — no fixed-width containers or tight single-line squeezes for copy; let text wrap and grow. A button sized to fit "Save" will clip "Speichern".
- **Compound nouns don't wrap** — German/Finnish/Dutch fuse phrases into one long word ("Input processing features" → "Eingabeverarbeitungsfunktionen") with no break opportunity, so it overflows narrow columns/tabs instead of wrapping. A wrapping fallback belongs in `overflow-wrap: break-word`, which only breaks a word that cannot be placed on its own line without overflowing; `word-break: break-all` inserts breaks between any two characters of non-CJK text (CJK text is excluded), so it also splits Latin words that would have fit, such as an embedded "Bluetooth" in Japanese copy.
- **Height, not just width** — many scripts (Thai, Arabic, Devanagari, CJK) need taller glyphs and more line spacing than Latin; fixed-height rows clip them even when the character count is equal or smaller. (This is *why* the Japanese-text-overflow class of bug appears in real apps.)
- **Test with real translated copy**, not Lorem Ipsum or English. Pseudo-localization (padding + accents) is a cheap stand-in to catch clipping before translations land.

## Weight change on hover or active

Navigation items and tabs that switch to bold on hover or for the active item change their own width, and in a row laid out by content width every neighbor moves. The size of the jump depends on the label text, the script, and the font, so a row that looks steady in English can visibly shift in another locale.

- **The common fix reserves the bold width.** Render the label text again in a hidden pseudo-element: `content: attr(data-text)` (the `data-text` attribute carries the same string as the label), `font-weight: bold`, and `display: block; height: 0; visibility: hidden; overflow: hidden`. `attr()` used in `content` returns the originating element's attribute value, and `visibility: hidden` keeps a box that is not drawn but still takes part in layout, so the item's width is never narrower than its bold label.
- **Trap: bold is not wider in every script or font.** In one production web app, Hangul labels in the tested font measured slightly *narrower* in bold than in regular, so the box reserved only the bold width and shrank on hover; neighbors moved by 0.4 px. Reserve both: `::before` with the regular weight and `::after` with the bold weight, so the box takes the larger of the two in any locale.
- **Measured in the same app:** Spanish labels shifted neighbors by up to 11 px without the fix and 0 px with both widths reserved. The hovered label itself still widened symmetrically by up to about 5.5 px, because bold glyphs are wider and the text recenters inside the reserved box. That residual movement remains as long as a real bold face is used. A `text-shadow` faux bold keeps the glyphs in place, but it no longer matches the active item's real weight, so hover and active look different.
- These are measurements from one font stack, not a rule about any script. Measure the regular and bold widths of the real translated labels in the shipped fonts (for example `getBoundingClientRect().width` with each weight applied) for every locale, and assert that neighbor positions do not change on hover.

## RTL & language markup

- **Set `lang` and `dir` on `<html>` — they're separate mechanisms.** `lang` drives language-aware rendering, screen-reader pronunciation, indexing, and font selection; `dir` gives the Unicode bidirectional algorithm its base direction. Conflating them is a documented mistake.
- **You cannot derive `dir` from `lang`.** Some languages use both RTL and LTR scripts (Azerbaijani), and the IANA language subtag registry marks the script subtag as suppressible for languages like Hebrew (`he` carries `Suppress-Script: Hebr`, so RFC 5646 says that script subtag "SHOULD NOT be used for most documents in that language") — so the language tag alone doesn't tell you the direction. Set `dir` explicitly; it's *markup*, because the data may travel without its CSS.
- **Lay out with CSS logical properties**, not physical ones: `margin-inline-start`, `padding-inline`, `inset-inline-start`, `border-inline` map to the correct physical side per `dir`/`writing-mode`, so the UI mirrors automatically in Arabic/Hebrew. `margin-left` does not.
- Watch **`dir="ltr"` islands** inside RTL pages — email addresses, URLs, phone numbers, code — and ensure fonts cover every script you ship (font selection is more than first-in-the-stack).

## RTL retrofit in a codebase that already ships an RTL locale

Setting `dir` and using logical properties is the greenfield answer. A codebase that already shipped Arabic or Hebrew usually did it a different way, with per-language CSS overrides that mirror each component by hand, and the questions there are different.

- **Check whether the locale ships but `dir` never does.** The signal is an RTL locale bundle in the build alongside no `dir` anywhere in the rendered markup. Mirroring done purely in CSS can look right while the bidi algorithm still runs with an LTR base, so mixed-direction runs, trailing punctuation, and text field editing resolve wrong even on a screen that visually mirrors.
- **CSS `direction` is not a substitute for the `dir` attribute.** Direction is normally defined in the document rather than through the `direction` property, and the two do not behave identically: `dir` inherits from table columns into cells, `direction` does not, because CSS inheritance follows the document tree. Styles can also fail to load or be overridden; markup travels with the content.
- **Language-scoped override blocks fail by omission.** A `[lang="ar"] .card { ... }` block, or the preprocessor mixin equivalent, mirrors only the components someone remembered to write a block for. A new component inherits its physical properties and renders unmirrored with no error, no failing build, and no console warning. Nothing surfaces it except rendering that locale.
- **Count before proposing a migration.** Physical `margin-left`/`margin-right`, `padding-left`/`padding-right`, bare `left:`/`right:` offsets, and `text-align: left`/`right` against existing logical-property usage. The ratio is the difference between a bounded edit and a rewrite, and it decides whether a full conversion is even the right recommendation.
- **Order the retrofit by what pays first.** Set `dir` on the document root first: it fixes bidi resolution for text, form fields, and selection regardless of what the stylesheet does. Then convert only the components that genuinely mirror: containers, icon-adjacent spacing, positioned overlays. Symmetric spacing does not need touching, and logical properties are the destination rather than a prerequisite.
- **Watch for `direction` used as a layout trick.** Setting `direction: rtl` to push an ellipsis to the start of a string, or to truncate from the other end, borrows a text-direction mechanism for a visual effect. It changes bidi resolution inside that element, reordering punctuation and embedded LTR runs, and it collides with a real RTL retrofit later.

The regression that catches this class is rendering in the RTL locale itself. A snapshot taken in English exercises none of the mirroring paths.

## Sources

- W3C i18n — [Text size in translation](https://www.w3.org/International/articles/article-text-size.en.html) (IBM expansion table, compound nouns, character/line height); [Authoring HTML: text expansion](https://www.w3.org/International/techniques/authoring-html#textexpansion)
- W3C i18n — [Handling RTL scripts](https://www.w3.org/International/geo/html-tech/tech-bidi.html); [Declaring language in HTML](https://www.w3.org/International/questions/qa-html-language-declarations) (`lang` ≠ `dir`; direction not derivable from language; `dir` as markup; font selection)
- MDN — [`overflow-wrap`](https://developer.mozilla.org/en-US/docs/Web/CSS/overflow-wrap) (breaks only when an entire word cannot be placed on its own line without overflowing); [`word-break`](https://developer.mozilla.org/en-US/docs/Web/CSS/word-break) (`break-all` inserts breaks between any two characters, excluding Chinese/Japanese/Korean text)
- MDN — [`attr()`](https://developer.mozilla.org/en-US/docs/Web/CSS/attr) ("used with pseudo-elements, in which case the attribute's value on the pseudo-element's originating element is returned"; use outside `content` is experimental); [`visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/visibility) (`hidden`: "The element box is invisible (not drawn), but still affects layout as normal")
- MDN — [CSS logical properties for margins, borders, padding](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values)
- W3C i18n — [Structural markup and right-to-left text in HTML](https://www.w3.org/International/questions/qa-html-dir) (where `dir` belongs, and why inline markup is not enough)
- MDN — [`dir` global attribute](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/dir); [CSS `direction`](https://developer.mozilla.org/en-US/docs/Web/CSS/direction) (direction is normally defined in the document rather than via the property; `dir` inherits from table columns into cells while `direction` does not)
- IANA [Language Subtag Registry](https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry) (`Subtag: he` / `Suppress-Script: Hebr`; `az` has no `Suppress-Script`); RFC 5646 [§3.1.9 Suppress-Script Field](https://www.rfc-editor.org/rfc/rfc5646#section-3.1.9) ("This field indicates a script used to write the overwhelming majority of documents for the given language … SHOULD NOT be used for most documents in that language")
