import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { create } from 'fontkitten';
import { createViteServer } from 'vitest/node';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = join(root, 'src/modules/os-fonts/data/metrics.json');
const cjkOutput = join(root, 'src/modules/os-fonts/data/cjk-metrics.json');
const variantsOutput = join(root, 'src/modules/os-fonts/data/variants.json');
const cache = join(tmpdir(), 'fontstay-os-fonts-cache');
mkdirSync(cache, { recursive: true });

const OUTLINE_TABLES = new Set(['glyf', 'loca', 'CFF ', 'CFF2', 'hvgl']);
const extraDirs = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const fontDirs = [
  ...extraDirs,
  ...(platform() === 'win32'
    ? [join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts')]
    : platform() === 'darwin'
      ? [
          '/System/Library/Fonts',
          '/System/Library/Fonts/Supplemental',
          '/System/Library/PrivateFrameworks/FontServices.framework/Resources/Reserved',
          '/Library/Fonts',
          join(homedir(), 'Library/Fonts'),
        ]
      : ['/usr/share/fonts', '/usr/local/share/fonts', join(homedir(), '.fonts')]),
];

const server = await createViteServer({
  root,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  resolve: { tsconfigPaths: true },
  optimizeDeps: { noDiscovery: true },
});

try {
  const { parseFontBuffer } = await server.ssrLoadModule('/src/modules/font-metrics/lib/parse.ts');
  const { corpusOf, shapedRatio } = await server.ssrLoadModule(
    '/src/modules/generator/lib/calibration.ts',
  );
  const { METRICS_SOURCES, SCRIPT_RANGES, CJK_POINTS } = await server.ssrLoadModule(
    '/scripts/os-fonts/metrics-sources.ts',
  );
  const { readTarGz, readZip } = await server.ssrLoadModule('/scripts/os-fonts/archive.ts');
  const { collectionMember, isCollection, preferredMember } = await server.ssrLoadModule(
    '/scripts/os-fonts/sfnt.ts',
  );
  const { hasOutlineVariations, shapedAdvances } = await server.ssrLoadModule(
    '/scripts/os-fonts/shaped-advances.ts',
  );
  const { MAX_FONT_BYTES } = await server.ssrLoadModule('/src/modules/font-metrics/lib/model.ts');
  const { VARIANT_SOURCES, STYLE_IDS } = await server.ssrLoadModule(
    '/scripts/os-fonts/variant-sources.ts',
  );

  const readFonts = (path) =>
    existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).fonts : [];
  const existing = { fonts: [...readFonts(output), ...readFonts(cjkOutput)] };
  const cjkIds = new Set(METRICS_SOURCES.filter((spec) => spec.cjk).map((spec) => spec.id));
  const existingVariants = existsSync(variantsOutput)
    ? JSON.parse(readFileSync(variantsOutput, 'utf8')).variants
    : {};
  const byId = new Map(
    existing.fonts.map((font) => [font.id, { ...font, variants: existingVariants[font.id] ?? {} }]),
  );

  const findLocal = (names) => {
    for (const dir of fontDirs) {
      if (!existsSync(dir)) continue;
      const entries = new Map(
        readdirSync(dir).map((name) => [name.normalize('NFC').toLowerCase(), name]),
      );
      for (const wanted of names) {
        const found = entries.get(wanted.normalize('NFC').toLowerCase());
        if (found) return { bytes: readFileSync(join(dir, found)), file: found };
      }
    }
    return null;
  };

  const download = async (spec) => {
    const key = createHash('sha256').update(spec.url).digest('hex');
    const cached = join(cache, key);
    let raw;
    if (existsSync(cached)) raw = readFileSync(cached);
    else {
      const response = await fetch(spec.url, { headers: { 'user-agent': 'fontstay-metrics/1.0' } });
      if (!response.ok) throw new Error(`${spec.url}: HTTP ${response.status}`);
      raw = Buffer.from(await response.arrayBuffer());
      writeFileSync(cached, raw);
    }
    if (spec.base64) raw = Buffer.from(raw.toString('latin1'), 'base64');
    if (!spec.member)
      return { bytes: raw, file: decodeURIComponent(spec.url.split('/').pop().split('?')[0]) };
    const archive = spec.url.endsWith('.zip') ? readZip(raw) : readTarGz(raw);
    const member = archive.get(spec.member);
    if (!member) throw new Error(`${spec.url}: missing ${spec.member}`);
    return { bytes: member, file: spec.member };
  };

  const runs = (codePoints) => {
    const result = [];
    for (const cp of codePoints) {
      const last = result.length - 2;
      if (last >= 0 && result[last] + result[last + 1] === cp) result[last + 1] += 1;
      else result.push(cp, 1);
    }
    return result;
  };

  const memberIndex = (bytes, family, subfamily) => {
    if (!isCollection(bytes)) return 0;
    const faces = create(new Uint8Array(bytes)).fonts.map((font) => ({
      family: font.familyName,
      subfamily: font.subfamilyName,
    }));
    if (subfamily && subfamily !== 'Regular') {
      const found = faces.some((face) => face.family === family && face.subfamily === subfamily);
      if (!found) {
        const names = faces.map((face) => `${face.family} / ${face.subfamily}`).join(', ');
        throw new Error(`no collection member ${family} / ${subfamily}; members: ${names}`);
      }
    }
    return preferredMember(faces, family, subfamily);
  };

  // a font offered only for some scripts keeps only those advances and ratios
  const measure = async (
    found,
    source,
    variation,
    localNamesOverride,
    memberFamily,
    memberSubfamily,
    onlyScripts,
  ) => {
    const index = memberIndex(found.bytes, memberFamily, memberSubfamily);
    const member = isCollection(found.bytes) ? collectionMember(found.bytes, index) : found.bytes;
    // outlines do not count in the metrics; large CJK collections lose theirs to fit the parser's size limit
    const stripped = member.length > MAX_FONT_BYTES;
    const bytes = stripped ? collectionMember(found.bytes, index, OUTLINE_TABLES) : member;
    if (bytes.length > MAX_FONT_BYTES) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const tables = [];
      for (let table = 0; table < view.getUint16(4); table++) {
        const record = 12 + table * 16;
        tables.push(
          `${String.fromCharCode(...bytes.subarray(record, record + 4))} ${view.getUint32(record + 12)}`,
        );
      }
      throw new Error(
        `too large after stripping outlines (${bytes.length} bytes): ${tables.join(', ')}`,
      );
    }
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const shaped = Boolean(variation) && !hasOutlineVariations(member);
    const font = parseFontBuffer(buffer, variation && !shaped ? { variation } : {});
    const wanted = [];
    const advances = [];
    const covered = new Map();
    const varied = shaped ? await shapedAdvances(bytes, [...font.codePoints], variation) : null;
    for (const [index, cp] of font.codePoints.entries())
      covered.set(cp, varied ? varied[index] : font.advances[index]);
    const modeled = varied ? { ...font, advances: Float64Array.from(varied) } : font;
    for (const [from, to] of SCRIPT_RANGES) {
      for (let cp = from; cp <= to; cp++) {
        const advance = covered.get(cp);
        if (advance !== undefined) {
          wanted.push(cp);
          advances.push(variation ? Math.round(advance * 100) / 100 : advance);
        }
      }
    }
    for (const cp of onlyScripts ? [] : CJK_POINTS) {
      const advance = covered.get(cp);
      if (advance !== undefined) {
        wanted.push(cp);
        advances.push(variation ? Math.round(advance * 100) / 100 : advance);
      }
    }
    const localNames = localNamesOverride ?? [
      ...new Set([font.names.fullName, font.names.postscript].filter((name) => Boolean(name))),
    ];
    const ratios = {};
    const drawn = (language) => {
      const letters = [...corpusOf(language)].filter((char) => /\p{L}/u.test(char));
      const present = letters.filter((char) => covered.has(char.codePointAt(0)));
      return present.length >= letters.length * 0.9;
    };
    const languages = ['en', 'ru', 'el', 'ar', 'th', 'vi', 'ka', 'hy', 'ja', 'zh', 'zh-Hant'];
    for (const language of onlyScripts ? ['en', ...onlyScripts] : languages) {
      if (!drawn(language)) continue;
      const ratio = await shapedRatio(bytes, modeled, language, { variation });
      ratios[language] = Math.round(ratio * 1e6) / 1e6;
    }
    return {
      count: wanted.length,
      isVariable: font.isVariable,
      entry: {
        source: {
          ...source,
          sha256: createHash('sha256')
            .update(stripped ? found.bytes : bytes)
            .digest('hex'),
        },
        localNames,
        unitsPerEm: font.unitsPerEm,
        hhea: font.hhea,
        typo: font.typo,
        win: font.win,
        codePoints: runs(wanted),
        advances,
        ratios,
      },
    };
  };

  let failed = 0;
  for (const spec of METRICS_SOURCES) {
    try {
      let found = spec.files.length > 0 ? findLocal(spec.files) : null;
      let source = found ? { kind: 'local', file: found.file } : null;
      if (!found && spec.download) {
        found = await download(spec.download);
        source = {
          kind: 'download',
          file: found.file,
          url: spec.download.url,
          license: spec.download.license,
        };
      }
      if (!found || !source) {
        console.log(
          `skipped ${spec.id}: font file not found${byId.has(spec.id) ? ' (kept previous entry)' : ''}`,
        );
        continue;
      }
      const onlyScripts = Array.isArray(spec.script) ? spec.script : undefined;
      const base = await measure(
        found,
        source,
        spec.variation,
        spec.localNames,
        spec.member,
        undefined,
        onlyScripts,
      );
      const variants = {};
      for (const style of STYLE_IDS) {
        const variant = VARIANT_SOURCES[spec.id]?.[style];
        if (!variant) continue;
        let variantFound = variant.files?.length ? findLocal(variant.files) : null;
        let variantSource = variantFound ? { kind: 'local', file: variantFound.file } : null;
        if (!variantFound && variant.download) {
          variantFound = await download(variant.download);
          variantSource = {
            kind: 'download',
            file: variantFound.file,
            url: variant.download.url,
            license: variant.download.license,
          };
        }
        if (!variantFound || !variantSource) {
          console.log(`skipped ${spec.id} ${style}: font file not found`);
          continue;
        }
        const measured = await measure(
          variantFound,
          variantSource,
          variant.variation,
          variant.localNames,
          variant.member,
          variant.subfamily,
          onlyScripts,
        );
        variants[style] = measured.entry;
      }
      const previous = byId.get(spec.id)?.variants ?? {};
      byId.set(spec.id, {
        id: spec.id,
        family: spec.family,
        ...(spec.script ? { script: spec.script } : {}),
        ...(spec.drawsOn ? { drawsOn: spec.drawsOn } : {}),
        ...base.entry,
        isVariable: base.isVariable,
        variants: { ...previous, ...variants },
      });
      console.log(
        `${spec.id}: ${base.count} code points, variants: ${Object.keys(variants).join(', ') || 'none'}`,
      );
    } catch (error) {
      failed++;
      console.log(`failed ${spec.id}: ${error instanceof Error ? error.message : error}`);
    }
  }
  if (failed > 0) process.exitCode = 1;

  const fonts = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  const variantMap = {};
  const baseFonts = fonts.map(({ variants, ...rest }) => {
    if (variants && Object.keys(variants).length > 0) variantMap[rest.id] = variants;
    return rest;
  });
  const write = (path, list) =>
    writeFileSync(path, `${JSON.stringify({ schema: 1, fonts: list })}\n`);
  write(
    output,
    baseFonts.filter((font) => !cjkIds.has(font.id)),
  );
  write(
    cjkOutput,
    baseFonts.filter((font) => cjkIds.has(font.id)),
  );
  writeFileSync(variantsOutput, `${JSON.stringify({ schema: 1, variants: variantMap })}\n`);
  console.log(`${fonts.length} fonts written`);
} finally {
  await server.close();
}
