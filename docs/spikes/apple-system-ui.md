# What draws Georgian and Armenian on Apple systems

Spike for #747, extended by #753. Question: do `.SF Georgian` and `.SF Armenian`, the hidden per-script faces of San Francisco, draw Georgian and Armenian text for `system-ui`, and should the Apple stacks lead with it?

## Probe

`scripts/spikes/apple-system-ui.mjs`, run by the `system-ui` job of `.github/workflows/os-fonts-measure.yml` (manual) on `macos-15` and `macos-26` runners. For each family keyword it measures, in Playwright WebKit (27.2) and Chromium (159), the width of every Mkhedruli letter (U+10D0 to U+10F0) and every lowercase Armenian letter (U+0561 to U+0586) at `font-size: 1000px`, and compares it with the advance of the same letters in the font files found on the runner: the `SFGeorgian.ttf` and `SFArmenian.ttf` files (also in the iOS Simulator runtimes), Helvetica, Helvetica Neue, Arial Unicode MS, Mshtakan and Menlo.

The follow-up (#753) adds `scripts/spikes/system-ui-ios.mjs` (job `system-ui-ios`), which creates an iPhone Simulator on the latest iOS runtime of the runner, opens the probe page with `xcrun simctl openurl` (so the page runs in Mobile Safari itself, not in Playwright WebKit) and posts the measurements back to a local server, and a Firefox 159 run of the same probe (job `system-ui-firefox`) on `macos-15`, `macos-26`, `ubuntu-24.04` and `windows-latest`. Both also measure a two-word phrase per script as a whole and as its parts plus the standalone space.

## Result

| Family             | WebKit (macOS 15 and 26)              | Chromium (macOS 15 and 26)           |
| ------------------ | ------------------------------------- | ------------------------------------ |
| `system-ui`        | SF Georgian 33/33, SF Armenian 38/38  | SF Georgian 33/33, SF Armenian 38/38 |
| `-apple-system`    | SF Georgian 33/33, SF Armenian 38/38  | Helvetica Neue / Helvetica           |
| `ui-sans-serif`    | SF Georgian 33/33, SF Armenian 38/38  | Helvetica Neue / Helvetica           |
| `sans-serif`       | Helvetica Neue / Helvetica (Georgian) | Helvetica Neue / Helvetica           |
| `"Helvetica Neue"` | Helvetica Neue                        | Helvetica Neue                       |

All matches are within 1/1000 em (most exact). So on macOS `system-ui` draws Georgian and Armenian with SF Georgian and SF Armenian in both engines, while `sans-serif` and the named fonts do not. The SF faces cover 47 Georgian letters (with Mtavruli) and 78 Armenian letters, include the space, and ship in every measured iOS runtime (`data/ios-runtime.json`).

### Safari on iOS (Simulator, iOS 26.2 on macos-15 and iOS 26.5 on macos-26)

`system-ui`, `-apple-system`, `ui-sans-serif` and `ui-serif` draw Georgian with SF Georgian (33/33) and Armenian with SF Armenian (38/38), exactly as in WebKit on macOS; `sans-serif`, `serif` and the named fonts draw Helvetica (Neue). So the iOS-only Armenian stack `system-ui` has a font with the script in Safari.

### Firefox 159

| Runner          | `system-ui` Georgian and Armenian                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS 15 and 26 | Georgian: Helvetica Neue (33/33), not SF Georgian. Armenian: matches none of the probed fonts (not SF Armenian); `-apple-system` and `ui-sans-serif` give widths different from `system-ui` |
| Windows         | same widths as `"Segoe UI"` for both scripts                                                                                                                                                |
| Ubuntu 24.04    | same widths as `sans-serif` and different from `-apple-system` (DejaVu Sans is the default font; the runner has no Georgian or Armenian font)                                               |

So Firefox on macOS does not reach `.SF Georgian` and `.SF Armenian` through `system-ui`. There it falls through to the same Helvetica Neue that the next family in the Apple stacks names, so the stacks need no change.

### Spaces in a word

In the SF files the space advance of SF Georgian, SF Armenian and SF Pro is the same (205.08 units per 1000), and in Safari on iOS the standalone `system-ui` space has that width. The width of a two-word phrase equals the sum of its parts plus the space (difference 0), in Safari on iOS and in Firefox. So a space between Georgian or Armenian words adds no advance or kerning, and the space is a word boundary anyway. Which font supplies the space inside the phrase was not observed directly.

## Decision

- The Apple Georgian and Armenian stacks lead with `system-ui`, emitted as a keyword (a quoted `"system-ui"` is a family name and matches nothing). On iOS the Armenian stack is now `system-ui` alone, where no named Armenian font existed. On the other systems the keyword is harmless: it comes after the Windows fonts, and where it does not resolve to a font with the script the next family is tried.
- The fit engine cannot assume metrics for it: an `@font-face` fallback needs `src: local(...)`, and `local()` cannot name `.SF Georgian` or `.SF Armenian`. `system-ui` therefore only appears in the plain `:lang()` stacks, never as a size-adjusted fallback face. The SF faces are about 10 % narrower than Helvetica Neue for Georgian (for example ა is 470 against 518 units per 1000), so an adjusted Helvetica Neue face and a `system-ui` stack do not take the same width.

## Limits

- Safari on iOS was measured in the Simulator of the runner (the iOS runtime's own WebKit and fonts), not on a physical device. The iOS user agent in the Simulator reports 18_7 whatever the runtime.
- Firefox was measured on desktop only (macOS, Windows, Ubuntu without a Georgian or Armenian font); Firefox on Linux with Noto fonts installed and Firefox for Android were not.
