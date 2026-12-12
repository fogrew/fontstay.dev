# os-fonts

Which fonts ship with which operating system, as a schema-validated dataset (`data/os-fonts.json`) with a source URL on every entry. Only positive evidence is recorded: a missing entry means the version is unknown, not that the font is absent.

- `lib/model.ts`: types. `lib/validate.ts`: `validateDataset` / `assertDataset` (unit-tested, run against the bundled data).
- `lib/query.ts`: `osAvailability(font, os, dataset)` reports `preinstalled` (all known versions), `partial`, `on-demand` (Windows Feature on Demand) or `unknown`; `fontsAvailableOn` lists fonts per system.

The dataset covers a curated list of fallback-relevant families (`scripts/os-fonts/families.ts`) and is regenerated with `pnpm os-fonts:import` (network access required):

| System   | Versions                                | Source                                                                                                                               |
| -------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Windows  | 7, 8.1, 10, 11                          | Microsoft Learn font lists                                                                                                           |
| macOS    | 10.15, 11 to 26, current                | adrg/os-font-list (MIT) for 10.15, Apple Support "Fonts included with macOS" pages for 11 to 26, Apple system fonts page for current |
| iOS      | current                                 | Apple system fonts page                                                                                                              |
| Android  | 10 to 16                                | AOSP `fonts.xml` at release tags                                                                                                     |
| Linux    | Ubuntu 20.04 to 26.04, Debian 12 and 13 | desktop ISO manifests and the Debian GNOME live image package lists, mapped from package to families                                 |
| ChromeOS | R100 to R150, current                   | `chromeos-fonts` ebuild at release branches and `main`                                                                               |

`inferred: true` on an availability entry marks a status that is not read directly from its source. The Apple Support lists do not separate installed from downloadable fonts, so macOS 11 to 26 entries take `preinstalled` or `on-demand` from the current Apple system fonts page: presence in the release is real, the status is an upper bound. `current` is the latest Apple system fonts page and may be newer than 26. Apple Support pages and the ChromeOS release branches are fetched live, not pinned, so a regeneration can differ if they change.

Gaps (#172): iOS releases before the current one (no per-release Apple source), vendor Android builds, Fedora and other distributions, per-font local names.

## Metrics

`data/metrics.json` holds, per family, the vertical metrics (`hhea`, `typo`, `win`), the local names for `@font-face` `local()` and the glyph advances for Latin (including Vietnamese), Greek, Cyrillic, Arabic, Thai and common punctuation (code point runs plus an advance array).

The CJK fonts (Yu Gothic, Microsoft YaHei, Microsoft JhengHei, SimSun, Noto Sans CJK, Noto Serif CJK and the TC subsets of the Noto pair) are in `data/cjk-metrics.json`, loaded on demand by `loadCjkMetrics()` and used only for the `ja`, `zh` and `zh-Hant` profiles. They carry the advances of the kana and the ideographs of those profiles, not the whole font. Their Windows collections are larger than the font parser's size limit, so `pnpm os-fonts:metrics` blanks the glyph outlines of a member before parsing (the recorded SHA-256 is that of the original file). Noto Sans CJK is measured on the Noto Sans CJK SC subset (the Noto Sans CJK TC and Noto Serif CJK TC entries on the TC subsets), which draws the kana and the simplified ideographs; Noto Serif CJK on the JP subset, which does not cover every simplified ideograph, so it leads for Japanese only. Only metrics are committed, never font files; each entry records the source file, its SHA-256 and, for downloads, URL and license. Each entry (and each style variant) also carries `ratios`: the HarfBuzz-shaped width of the sample text (`en`, `ru`, and `el`, `ar`, `th`, `vi` for fonts that draw that script) over its advance-sum width, computed by `pnpm os-fonts:metrics` with `harfbuzzjs`. The optimizer uses them instead of measuring the visitor's installed fonts, so the result is the same on every machine. `osFontMetrics()` decodes them into `Uint32Array`/`Float64Array` pairs compatible with the fit engine.

`pnpm os-fonts:metrics [extra font dirs...]` regenerates the file with the production parser (`parseFontBuffer`), running it through a Vite server. It searches the system font directories (Windows `%WINDIR%\Fonts`, macOS `/System/Library/Fonts`, `/System/Library/Fonts/Supplemental`, `/Library/Fonts`, Linux `/usr/share/fonts`, plus the extra directories), downloads open-source fonts from pinned URLs (cached in the OS temp directory) and keeps previous entries for fonts it cannot find. Font collections use their Regular member (the first one when there is none), or the member of the family named by `member` in the source list. Helvetica, Helvetica Neue and Lucida Grande, the Apple CJK fonts and the Windows Japanese and Traditional Chinese fonts come from the runner measurements below.

Arabic and Thai system faces (#630): Android ships Noto Naskh Arabic and Noto Sans Thai (AOSP `fonts.xml`, Android 10 to 16), measured from the open Google Fonts variable files as a proxy for the AOSP static files. Geeza Pro and Thonburi (macOS, iOS) are proprietary and measured on the macOS runner; iOS uses the macOS files of the same family.

## Script coverage

`data/script-coverage.json` (with the source file, SHA-256, URL and license of each font in `data/script-coverage-sources.json`, kept out of the bundle) holds, per font file, how many letters of the main block of each script-stack script (Arabic, Hebrew, Devanagari, Bengali, Tamil, Thai, kana, Hangul, and the GB 2312-only and Big5-only ideographs for Simplified and Traditional Chinese) its `cmap` covers. `scriptCoverage(name)` looks a font up by family or alias. `pnpm os-fonts:scripts [extra font dirs...]` regenerates it from the sources in `scripts/os-fonts/script-sources.ts` (see `docs/script-stacks.md`).

## Runner measurements

Proprietary fonts are measured on GitHub-hosted runners, not on a personal machine. `.github/workflows/os-fonts-measure.yml` is manual (`workflow_dispatch`), not scheduled and not a required check. On `macos-latest` and `windows-latest` it lists the installed font files (`installed-fonts.json`), runs `pnpm os-fonts:metrics`, `pnpm os-fonts:scripts` and `pnpm os-fonts:import`, and uploads the generated data files and `runner.json` (image version) as artifacts. On Windows it first installs the `Language.Fonts.Jpan` and `Language.Fonts.Hant` capabilities (Meiryo, MS Mincho, Yu Mincho, PMingLiU; about 25 minutes). The scripts keep going when a font is missing or cannot be parsed, so a run reports what it could not measure.

`node scripts/os-fonts/merge-results.mjs <artifact dir>...` copies only the entries whose ids are not in the repository yet, so a newer runner image never silently rewrites existing measurements (`--replace=id,id` overrides that for chosen ids). For the import, regenerate `os-fonts.json` and keep only the new families.

Measured on `macos26` image 20261207.0551.1 (macOS 26, arm64) and `win25-vs2026` image 20261207.335.1 (Windows, x64): Geeza Pro, Thonburi, Apple Chancery, Snell Roundhand, Bradley Hand (the Bold file is the only one installed), Marker Felt, Brush Script MT, Helvetica, Helvetica Neue, Lucida Grande, Hiragino Sans (W3), Hiragino Mincho ProN (W3), PingFang SC and TC (from the system `PingFangUI.ttc`, variable, default instance), Songti SC and TC, MS Gothic, MS Mincho, Meiryo, Yu Mincho and PMingLiU. Script coverage also covers Arial Hebrew, Apple SD Gothic Neo, Mshtakan, Arial Unicode MS and the Sangam MN faces. PingFang and the Hiragino files use `hvgl` or `CFF` outlines, which the script blanks before parsing like the TrueType outlines of the large Windows collections.
