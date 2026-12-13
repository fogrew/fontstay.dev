# What draws Georgian and Armenian on Apple systems

Spike for #747. Question: do `.SF Georgian` and `.SF Armenian`, the hidden per-script faces of San Francisco, draw Georgian and Armenian text for `system-ui`, and should the Apple stacks lead with it?

## Probe

`scripts/spikes/apple-system-ui.mjs`, run by the `system-ui` job of `.github/workflows/os-fonts-measure.yml` (manual) on `macos-15` and `macos-26` runners. For each family keyword it measures, in Playwright WebKit (27.2) and Chromium (159), the width of every Mkhedruli letter (U+10D0 to U+10F0) and every lowercase Armenian letter (U+0561 to U+0586) at `font-size: 1000px`, and compares it with the advance of the same letters in the font files found on the runner: the `SFGeorgian.ttf` and `SFArmenian.ttf` files (also in the iOS Simulator runtimes), Helvetica, Helvetica Neue, Arial Unicode MS, Mshtakan and Menlo.

## Result

| Family             | WebKit (macOS 15 and 26)              | Chromium (macOS 15 and 26)           |
| ------------------ | ------------------------------------- | ------------------------------------ |
| `system-ui`        | SF Georgian 33/33, SF Armenian 38/38  | SF Georgian 33/33, SF Armenian 38/38 |
| `-apple-system`    | SF Georgian 33/33, SF Armenian 38/38  | Helvetica Neue / Helvetica           |
| `ui-sans-serif`    | SF Georgian 33/33, SF Armenian 38/38  | Helvetica Neue / Helvetica           |
| `sans-serif`       | Helvetica Neue / Helvetica (Georgian) | Helvetica Neue / Helvetica           |
| `"Helvetica Neue"` | Helvetica Neue                        | Helvetica Neue                       |

All matches are within 1/1000 em (most exact). So on macOS `system-ui` draws Georgian and Armenian with SF Georgian and SF Armenian in both engines, while `sans-serif` and the named fonts do not. The SF faces cover 47 Georgian letters (with Mtavruli) and 78 Armenian letters, include the space, and ship in every measured iOS runtime (`data/ios-runtime.json`).

## Decision

- The Apple Georgian and Armenian stacks lead with `system-ui`, emitted as a keyword (a quoted `"system-ui"` is a family name and matches nothing). On iOS the Armenian stack is now `system-ui` alone, where no named Armenian font existed. On the other systems the keyword is harmless: it comes after the Windows fonts, and where it does not resolve to a font with the script the next family is tried.
- The fit engine cannot assume metrics for it: an `@font-face` fallback needs `src: local(...)`, and `local()` cannot name `.SF Georgian` or `.SF Armenian`. `system-ui` therefore only appears in the plain `:lang()` stacks, never as a size-adjusted fallback face. The SF faces are about 10 % narrower than Helvetica Neue for Georgian (for example ა is 470 against 518 units per 1000), so an adjusted Helvetica Neue face and a `system-ui` stack do not take the same width.

## Limits

- WebKit and Chromium of Playwright, not Safari or Chrome themselves, and macOS rather than iOS: iOS uses the same CoreText system font cascade and the same SF files, but it was not probed on a device.
- Firefox was not probed.
- Whether a word is shaped in pieces when the space comes from SF Pro and the letters from SF Georgian was not measured.
