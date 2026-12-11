# font-kit

License gate and Reserved Font Name handling for the browser font kit (#176, #188). The conversion and subsetting codecs are added on top of this module; every transformation goes through `processFace`, so a codec never runs on a face the license does not allow.

- `gateFace(operation, bytes)` parses the source in place of the UI, recomputes the license rules with `analyzeLicense` and throws a `KitError` (`conversion-blocked` or `subsetting-blocked`, with the reason) for restricted embedding, bitmap-only and, for subsetting, the no-subsetting bit. Preview/print and editable embedding block nothing.
- `processFace(operation, bytes, { fileName, newFamily, transform })` gates, requires `newFamily` when an OFL Reserved Font Name font is converted or subset (`rename-required`; fonts without a Reserved Font Name are never renamed), runs the transform, then renames and verifies the result with `renameFont`.
- `renameFont` rewrites the `name` table of an sfnt: family, full, PostScript, typographic and dependent identifiers (including `fvar` and `STAT` name ids) change; copyright, trademark, designer and license fields stay untouched; `DSIG` is dropped and checksums are recomputed. The output is reparsed and must contain neither a reserved name nor lose glyph coverage or license metadata, otherwise `rename-unverified` is thrown and nothing is emitted. CFF-flavoured fonts are renamed too: `renameCff` rewrites the Name INDEX (PostScript name) and the FullName/FamilyName strings of the String INDEX, re-encodes the Top DICT (and CID FDArray Private operands) with fixed-width offsets shifted to the new layout, and the verifier checks that every referenced block (CharStrings, charset, FDSelect, Private and local Subrs) is byte-identical at its new offset. CFF2 and multi-font CFF sets are refused (`rename-unsupported`). Without declared reserved names the font's own family names are the reserved set: only the preferred family string (name id 16, else 1) and its first word are replaced, so every face keeps its style (`Foo Light` becomes `Zeta Sans Light`); the other family strings are only checked, and non-English records that still hold a reserved name are dropped. The output full name must keep the style of the source full name.
- `licenseEntries` and `readmeText` build one license file per output face (full standard text for a recognised license, the original terms unchanged for an unknown one) and the kit README, including the plain responsibility statement for unrecognised licenses and the rename note.

Limits (`MAX_KIT_*`, `KIT_TIMEOUT_MS`) are shared by the worker and the UI. The module has no UI and loads no WebAssembly.

## Engine

`createKitEngine({ loadSubsetWasm })` returns `runKitFace`, the only conversion and subsetting entry point: the license gate runs first, then WOFF/WOFF2/sfnt input is decoded (bounded), the face is converted or subset (`harfbuzz-subset.wasm` from `harfbuzzjs`, all name ids and languages kept, variation axes kept, result reparsed and required to cover exactly the requested characters the font has), a Reserved Font Name rename is applied and verified, and the sfnt is encoded to WOFF (`CompressionStream`) or WOFF2 (`woff2-encoder`, lazy). The caller supplies the WebAssembly bytes so the module stays free of bundler URLs.

Table checksums of the input are not trusted: every output recomputes them (directory checksums, `head.checkSumAdjustment`, WOFF `origChecksum`). A wasm out-of-memory is reported as `too-large` and the instance is discarded.

Before the subset wasm is even loaded, `assertSubsetComplexity` reads the sfnt table directory and refuses (`too-complex`) a font whose GSUB and GPOS lookup count times its glyph count exceeds `MAX_SUBSET_LOOKUP_WORK` (16 million) or that has more than `MAX_SUBSET_TABLES` tables, and rejects a malformed directory, duplicate tags and unknown sfnt versions as `invalid-font`. Measured on the subsetter: chained lookups cost about 70 ns per lookup and glyph, so a 126 KB GSUB with 3500 lookups over 4000 glyphs takes about 1 s; realistic fonts stay far below the limit (the large CJK variable fonts that fit the 10 MiB face limit have lookup work under 1 million), and the limit keeps one subset call to about a second instead of waiting for the `KIT_TIMEOUT_MS` deadline.

## Worker and client

`loadKitRunner()` lazily loads the client (`createKitRunner`), which runs each request in a fresh module worker (`kit.worker.ts`) with the `KIT_TIMEOUT_MS` deadline, `AbortSignal`-style cancel through `dispose()`, a copy of the input bytes (the caller's buffer is never transferred) and response validation. The worker fetches `harfbuzz-subset.wasm` same-origin and runs `createKitEngine`; every failure comes back as a typed code (`KitClientErrorCode`). The module root exports only types, limits, error codes and the manifest builders, so importing it does not pull a codec into the initial bundle.

## Archive

`buildKitArchive(faces, { operation, fontDisplay, inlineBase64 })` composes `fonts/`, one `licenses/<face>.txt` per output face, a generated `fonts.css` and `README.txt` with the shared `createZip`. File names are slugged and de-duplicated per face, the CSS names the final (renamed) family, the selected `font-display`, the real `unicode-range` of the subset and, optionally, the fonts as base64 (counted against the output budget).

## Generator panel

`FontKitPanel` (generator module, Export column, closed by default) converts the loaded fonts to WOFF2 or WOFF, or subsets them by script and custom ranges, and downloads `font-kit.zip`. Faces run one at a time through `loadKitRunner`; the archive is built by the lazily loaded `loadKitArchive`, so neither the worker nor the subsetting wasm is requested before a build. A font that carries a Reserved Font Name asks for a required new family name (no suggestion), and a blocked licence names its reason. `MAX_KIT_FACES` and `MAX_KIT_SOURCE_BYTES` are checked before any work starts.
