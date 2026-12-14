# Script-aware stacks

When the web font has no glyphs for a script but does contain the space, the browser takes spaces from the web font and letters from a system font, so every word is shaped in pieces (Arabic text: 17.9 ms with the web font first against 7.2 ms with a system Arabic font first, [measured by Ivan Kristianto](https://www.ivankristianto.com/split-webfont-text-layout/)).

## What is emitted

For each script the web font cannot draw and the user ticks in the Tuning panel (opt-in, off by default), one rule is appended to the CSS, variables and Tailwind exports and to the WordPress `theme.json` (`styles.css`):

```css
:lang(ar),
:lang(fa),
:lang(ur) {
  font-family: "Segoe UI", "Tahoma", "Geeza Pro", "Noto Sans Arabic", sans-serif;
}
```

- The font list is the union of the system fonts that carry the script on the systems currently enabled in the audience, in system order, followed by the page's generic family. The web font is left out on purpose, so spaces and letters come from the same font.
- Scripts: Arabic, Hebrew, Syriac, Thaana, Devanagari, Bengali, Tamil, Gujarati, Gurmukhi, Telugu, Kannada, Malayalam, Odia, Sinhala, Tibetan, Thai, Lao, Khmer, Myanmar, Ethiopic, Georgian, Armenian, traditional Mongolian (`mn-Mong`), Japanese (kana), Korean (Hangul), Chinese simplified and Chinese traditional (selected by `zh-Hans`/`zh-CN`/`zh-SG` and `zh-Hant`/`zh-TW`/`zh-HK`/`zh-MO`; bare `zh` is left to the browser). A script is offered when the font has fewer than 20 letters of it.
- Candidates per system are curated in `src/modules/generator/lib/script-stacks.ts`; each is checked against the per-font coverage dataset (below) and dropped when its font file does not cover the script's main block (80 % of its letters; 90 % for kana and Hangul; 50 % of the variant-only characters for Chinese). A font without a dataset entry stays in the stack unverified.
- `:lang()` matches through the inherited `lang` attribute, so the rule applies to every element of a page declared in that language and overrides `font-family` there (including headings with a different family). Latin words inside those elements use the system font too.

- Next, Nuxt, Astro and Fontaine configs cannot express a selector: their header comment points to the CSS export when a rule exists.
- The ticked scripts are kept in the share link (with the Tuning part). A script the font covers is ignored.
- CLI: `--stack-scripts arabic,thai`; library: `stackScripts`; MCP `fit_font` and `get_export`: `stack_scripts`. A script is skipped when any given font covers it.

## Emoji and symbols

Emoji and symbols have no language selector, so `:lang()` cannot target them. The Tuning panel offers an opt-in "Emoji and symbols" option when the web font has fewer than 20 emoji. It appends the system emoji fonts of the enabled systems (Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji) to the font stack of every output, before the generic family, in every export format. An emoji font in the stack was chosen over a `unicode-range` face: it needs no extra `@font-face`, works in all formats and keeps the web font and its adjusted fallbacks first. If the web font itself contains the zero width joiner or variation selectors, the browser still takes those from it.

The option is kept in the share link (with the Tuning part). CLI: `--emoji`; library: `emoji`; MCP `fit_font` and `get_export`: `emoji`. It applies to each font with fewer than 20 emoji.

## Effect on CLS

The rule removes the web font from the stack for that script, so no swap happens for such text: the system font is final, and the web font load cannot shift it. Latin text on the same page keeps the adjusted fallback.

## Simplified and Traditional Chinese

The Unified Ideographs block is shared by both variants, so `chinese_hans` is measured on the characters that are in GB 2312 but not in Big5 (2380) and `chinese_hant` on those in Big5 but not in GB 2312 (8668). `src/modules/generator/lib/zh-variants.json` holds both sets as delta-encoded ranges; `node scripts/os-fonts/gen-zh-variants.ts` regenerates it from the Node `TextDecoder` GB 2312 and Big5 tables (a test checks the file against them).

`uncoveredScripts` counts those characters in the text: a stack is needed at 20 or more. When the text has 20 or more ideographs but neither variant reaches 20 (shared characters only), both stacks are kept. Text with 20 or more kana where kana are at least 20 % of kana plus ideographs is Japanese, and both Chinese stacks are skipped.

## Coverage dataset

`src/modules/os-fonts/data/script-coverage.json` holds, per font, how many letters of each script's main block the font draws (with the per-script `totals` stored once), and `script-coverage-sources.json` beside it holds the source file, its SHA-256 and, for downloads, the URL and license of each font (kept out of the bundle). It is regenerated with `pnpm os-fonts:scripts [extra font dirs...]` (reads the `cmap` of the font files; Windows fonts come from `%WINDIR%Fonts`, Noto fonts from a pinned google/fonts commit; entries for fonts it cannot find are kept).

- Verified: Segoe UI, Tahoma, Arial, Nirmala UI, Leelawadee UI, Myanmar Text, Sylfaen, Yu Gothic, MS Gothic, Malgun Gothic, Microsoft YaHei, SimSun, Microsoft JhengHei (Windows 11 files) and Noto Sans / Naskh for each script (Noto Sans CJK names alias the Noto Sans JP/KR/SC/TC files).
- macOS fonts (Geeza Pro, Arial Hebrew, the Sangam MN family, Thonburi, Hiragino Sans, Apple SD Gothic Neo, PingFang, Mshtakan, Arial Unicode MS) are measured on the macOS runner; see `src/modules/os-fonts/README.md`. iOS fonts (except the CJK ones, which keep the macOS measurement of the same family) are measured on the system fonts of the iOS Simulator runtimes on the macOS runners (iOS 18.5 to 26.5) and kept as entries of their own; the iOS lists name only fonts that Apple's system fonts page marks as a system font and that every measured runtime ships. Apple draws Georgian and Armenian through the hidden `.SF Georgian` and `.SF Armenian` faces, which CSS cannot name but `system-ui` reaches (probe in [`docs/spikes/apple-system-ui.md`](spikes/apple-system-ui.md)), so the Apple Georgian and Armenian lists lead with the `system-ui` keyword (emitted unquoted) and name the Helvetica Neue (Georgian), Mshtakan (Armenian) and Arial Unicode MS fonts after it, in the fit-cost order measured against Noto Sans Georgian and Noto Sans Armenian (see `src/modules/generator/lib/script-fit.test.ts`). Georgian is counted on the Mkhedruli letters (U+10D0 to U+10FF); text in the Asomtavruli, Nuskhuri or Mtavruli letters still selects the Georgian stack.
- Ethiopic, Tibetan, Odia, Mongolian, Syriac and Thaana (#748) are counted on their main blocks (326, 50, 53, 129, 34 and 39 letters); Ethiopic detection also takes the Ethiopic Supplement, Extended and Extended-A blocks, Syriac the Syriac Supplement. Mongolian is selected by `mn-Mong` only, so Cyrillic Mongolian (`mn`) keeps the browser's choice. Windows: Ebrima, Nyala, Microsoft Himalaya, Nirmala UI, Mongolian Baiti, Segoe UI Historic (draws Syriac) and MV Boli were measured on the runner (Nyala after installing the Ethiopic font capability). Estrangelo Edessa and Kalinga are on Windows 11's font list but were not on the runner image, so they are not named. macOS names Kefa III (Kefa before macOS 26, measured on the iOS 18 runtimes), Kailasa, Noto Sans Oriya, Oriya Sangam MN and Noto Sans Syriac; Apple marks Noto Sans Mongolian and Noto Sans Thaana as document support, so Mongolian and Thaana end in the generic family on macOS and iOS. iOS names Kefa III or Kefa, Kailasa, Noto Sans Oriya and Noto Sans Syriac. Linux names are those of `fonts-noto-core` on the Ubuntu 24.04 runner (Noto Sans Ethiopic, Oriya, Mongolian, Syriac, Thaana and Noto Serif Tibetan). Android names the AOSP `fonts.xml` families (Noto Sans Tibetan in Android 10 and 11, Noto Serif Tibetan from Android 12, the three Syriac variants); they are not in the coverage dataset except Noto Sans Tibetan. ChromeOS names Noto Sans Ethiopic, Oriya, Thaana, Mongolian and Tibetan (#764): every `notofonts` distfile of the ebuilds carries them, so the availability dataset lists them as preinstalled in every known version. Noto Sans Tibetan (50 of 50 letters) was measured from the `googlefonts/noto-fonts` archive, the family the distfiles ship. No frequency profiles or fit-cost data exist for them.
- Chinese simplified and traditional share one Unicode block, so the dataset cannot tell a Simplified-only font from a Traditional-only one; the two stacks differ by their curated candidates. Follow-up: #563.
- Where each candidate ships is recorded in the availability dataset (`os-fonts.json`, #760), from the same sources as the Latin fallbacks: the Windows and Apple lists, AOSP `fonts.xml` at the release tags, the `fonts-noto-core` file lists of Ubuntu 24.04 and 26.04 and Debian 12 and 13, and the files of every `notofonts` distfile of the ChromeOS ebuilds. `script-stacks.test.ts` checks every candidate against it and pins the ones that are not preinstalled in every known version (`system-ui` excluded). The stacks are not filtered by it: a font a version lacks is skipped by the browser, so offering it costs nothing. Unverifiable versions stay `partial` or `unknown`: Linux is `partial` for every Noto font because the Ubuntu 20.04 and 22.04 desktop manifests do not list `fonts-noto-core`, Windows 7 lacks Nirmala UI, Leelawadee UI, Myanmar Text and Segoe UI Historic (Windows 8.1 also the last), Noto Sans Arabic is not in AOSP, and Apple's lists do not name Kefa III on iOS. Fonts that cover a script but are not named (Arial, Tahoma and Arial Unicode MS on macOS) stay out on purpose: the stacks lead with the script-specific system font. What the dataset cannot say is which fonts to name and in which order: that stays curated (the `langs`, spans and preference order).

## Layout time

`pnpm perf:layout` (`scripts/perf/script-stack-layout.mjs`) lays out 200 paragraphs in real Chromium with a Latin-only web font (Source Sans Pro) and compares the current stack (web font first) with the script-aware stack, as the median of 15 forced layouts. It is a manual measurement, not part of `pnpm verify`; results depend on the installed system fonts (the stacks use the Windows candidates).

Chromium 158, Windows 11, one run:

| Text                               | Web font first | Script-aware | Ratio |
| ---------------------------------- | -------------- | ------------ | ----- |
| Arabic (`:lang(ar)` stack)         | 22.7 ms        | 10.1 ms      | 2.25x |
| Emoji-heavy (emoji fonts appended) | 24.3 ms        | 18.6 ms      | 1.31x |

Arabic is about twice as fast with a system Arabic font first, in line with the figures above. Emoji text gains less; the likely reason is that the browser already falls back to an emoji font for those characters, but the benchmark does not test that. On a machine without the listed system fonts the script-aware stack falls through to the generic family and the ratio is meaningless.

## Not covered yet

Fonts that no runner has (see the follow-up issues).

## Japanese and Chinese fit

On the `ja`, `zh` and `zh-Hant` locales a CJK file (a numbered slice, or a full file) is fitted on the letter profile of the locale instead of on Latin: the 500 most frequent characters of Japanese (kana, kanji, punctuation) the 700 of Simplified Chinese or the 700 of Traditional Chinese, measured against the advances of the CJK system fonts. The data is loaded on demand (`src/modules/generator/lib/cjk.ts`), so the initial JavaScript does not grow with it.

- The profile follows the interface locale, like the other scripts. A slice counts as Japanese or Chinese when it covers half of the locale's probe characters (the share the slice picker asks for). The Latin file of the pair keeps its Latin fit.
- Measured fonts: Yu Gothic, Microsoft YaHei, Microsoft JhengHei and SimSun on Windows, Noto Sans CJK and Noto Serif CJK (JP, SC and TC names) on Android, ChromeOS and Linux. They are offered only for `ja`, `zh` and `zh-Hant`, never for a Latin fit. A font has to draw 90 % of the profile to lead; Noto Serif CJK is measured on its Japanese subset and does not lead for Chinese, so Noto Serif CJK SC covers Simplified Chinese. The runner measurements add MS Gothic, MS Mincho, Meiryo, Yu Mincho and PMingLiU (Windows) and Hiragino Sans, Hiragino Mincho ProN, PingFang SC and TC and Songti SC and TC (macOS). A font is offered only where the availability dataset lists it as preinstalled in every known version: the Windows Japanese and Traditional Chinese fonts are Features on Demand, and Hiragino Sans is missing from the macOS 10.15 list, so those are measured but not offered yet.
- Bold faces use the measured bold variants of Yu Gothic, Microsoft YaHei, Microsoft JhengHei, Yu Mincho, Meiryo, Hiragino Sans and Mincho ProN, Songti and the Noto CJK fonts; Meiryo also has italic faces. The other CJK fonts have no bold or italic file and are fitted on their regular metrics.
- The preview and the layout-shift check use all files of a split family together: each file is registered with its own `unicode-range`, so a Latin file and a CJK slice (or a Vietnamese subset) draw one text.

## Georgian and Armenian fit

On the `ka` and `hy` locales a font that covers Mkhedruli or Armenian is fitted on the letter profile of the language (`UD_Georgian-GLC` and `UD_Armenian-ArmTDP`, see `src/modules/fallback-fit/README.md`) instead of on Latin, against the measured advances of the system fonts that draw the script: Segoe UI and Sylfaen (Windows), Helvetica, Helvetica Neue, Arial Unicode MS and Mshtakan (macOS), Helvetica and Helvetica Neue (iOS) and Noto Sans Georgian and Noto Sans Armenian (Android). Sylfaen and Arial Unicode MS are offered only for these two locales. A font with Georgian or Armenian letters that is fitted on another locale also gets a `unicode-range` face for the script, like Greek or Thai. The macOS and Windows stack lists follow the fit-cost order measured against Noto Sans Georgian and Noto Sans Armenian; `script-fit.test.ts` keeps them in that order.
