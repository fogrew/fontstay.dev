# font-kit

License gate and Reserved Font Name handling for the browser font kit (#176, #188). The conversion and subsetting codecs are added on top of this module; every transformation goes through `processFace`, so a codec never runs on a face the license does not allow.

- `gateFace(operation, bytes)` parses the source in place of the UI, recomputes the license rules with `analyzeLicense` and throws a `KitError` (`conversion-blocked` or `subsetting-blocked`, with the reason) for restricted embedding, bitmap-only and, for subsetting, the no-subsetting bit. Preview/print and editable embedding block nothing.
- `processFace(operation, bytes, { fileName, newFamily, transform })` gates, requires `newFamily` when an OFL Reserved Font Name font is subset (`rename-required`), runs the transform, then renames and verifies the result with `renameFont`.
- `renameFont` rewrites the `name` table of a TrueType-flavoured sfnt: family, full, PostScript, typographic and dependent identifiers (including `fvar` and `STAT` name ids) change; copyright, trademark, designer and license fields stay untouched; `DSIG` is dropped and checksums are recomputed. The output is reparsed and must contain neither a reserved name nor lose glyph coverage or license metadata, otherwise `rename-unverified` is thrown and nothing is emitted. CFF-flavoured fonts are refused (`rename-unsupported`).
- `licenseEntries` and `readmeText` build one license file per output face (full standard text for a recognised license, the original terms unchanged for an unknown one) and the kit README, including the plain responsibility statement for unrecognised licenses and the rename note.

Limits (`MAX_KIT_*`, `KIT_TIMEOUT_MS`) are shared by the worker and the UI. The module has no UI and loads no WebAssembly.

## Engine

`createKitEngine({ loadSubsetWasm })` returns `runKitFace`, the only conversion and subsetting entry point: the license gate runs first, then WOFF/WOFF2/sfnt input is decoded (bounded), the face is converted or subset (`harfbuzz-subset.wasm` from `harfbuzzjs`, all name ids and languages kept, variation axes kept, result reparsed and required to cover exactly the requested characters the font has), a Reserved Font Name rename is applied and verified, and the sfnt is encoded to WOFF (`CompressionStream`) or WOFF2 (`woff2-encoder`, lazy). The caller supplies the WebAssembly bytes so the module stays free of bundler URLs.

Table checksums of the input are not trusted: every output recomputes them (directory checksums, `head.checkSumAdjustment`, WOFF `origChecksum`). A wasm out-of-memory is reported as `too-large` and the instance is discarded.
