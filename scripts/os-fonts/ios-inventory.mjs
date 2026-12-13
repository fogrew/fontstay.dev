import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { create } from 'fontkitten';
import { createViteServer } from 'vitest/node';

const root = fileURLToPath(new URL('../../', import.meta.url));
const VOLUMES = process.env.IOS_RUNTIME_VOLUMES ?? '/Library/Developer/CoreSimulator/Volumes';
const FONT_FILE = /\.(ttf|ttc|otf|otc)$/i;
const OUTLINE_TABLES = new Set(['glyf', 'loca', 'CFF ', 'CFF2', 'hvgl']);
const FONT_ROOTS = [
  'System/Library/Fonts',
  'System/Library/PrivateFrameworks/FontServices.framework',
];

// scripts the stacks do not cover yet, measured so the gaps are on record
const EXTRA_SPANS = {
  georgian_full: [
    [0x10a0, 0x10ff],
    [0x1c90, 0x1cbf],
    [0x2d00, 0x2d2f],
  ],
  ethiopic: [[0x1200, 0x137f]],
  tibetan: [[0xf00, 0xfff]],
  mongolian: [[0x1800, 0x18af]],
  syriac: [[0x700, 0x74f]],
  thaana: [[0x780, 0x7bf]],
  oriya: [[0xb00, 0xb7f]],
  canadian_syllabics: [[0x1400, 0x167f]],
  cherokee: [[0x13a0, 0x13ff]],
  javanese: [[0xa980, 0xa9df]],
};

const [outputDir = 'ios-runtime-results'] = process.argv.slice(2);

const server = await createViteServer({
  root,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  resolve: { tsconfigPaths: true },
  optimizeDeps: { noDiscovery: true },
});

const walk = (dir, found) => {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, found);
    else if (FONT_FILE.test(entry.name)) found.push(path);
  }
};

try {
  const { SCRIPT_CORE_SPANS } = await server.ssrLoadModule(
    '/src/modules/generator/lib/script-stacks.ts',
  );
  const { collectionMember, isCollection } = await server.ssrLoadModule(
    '/scripts/os-fonts/sfnt.ts',
  );
  const { buildInventory } = await server.ssrLoadModule('/scripts/os-fonts/ios-runtime.ts');
  const spans = { ...SCRIPT_CORE_SPANS, ...EXTRA_SPANS };
  const letter = /\p{L}/u;
  const totals = {};
  for (const [script, ranges] of Object.entries(spans)) {
    totals[script] = 0;
    for (const [from, to] of ranges) {
      for (let cp = from; cp <= to; cp++)
        if (letter.test(String.fromCodePoint(cp))) totals[script]++;
    }
  }

  const runtimes = [];
  for (const volume of readdirSync(VOLUMES).filter((name) => name.startsWith('iOS_'))) {
    const profiles = join(VOLUMES, volume, 'Library/Developer/CoreSimulator/Profiles/Runtimes');
    for (const bundle of readdirSync(profiles).filter((name) => name.endsWith('.simruntime'))) {
      const runtimeRoot = join(profiles, bundle, 'Contents/Resources/RuntimeRoot');
      const files = [];
      for (const fontRoot of FONT_ROOTS) walk(join(runtimeRoot, fontRoot), files);
      const entries = [];
      for (const path of files) {
        const entry = {
          file: path.slice(runtimeRoot.length + 1),
        };
        try {
          const bytes = new Uint8Array(readFileSync(path));
          entry.size = bytes.length;
          entry.sha256 = createHash('sha256').update(bytes).digest('hex');
          const collection = isCollection(bytes);
          const count = collection ? create(bytes).fonts.length : 1;
          entry.faces = [];
          for (let index = 0; index < count; index++) {
            const member = create(
              collection ? collectionMember(bytes, index, OUTLINE_TABLES) : bytes,
            );
            const covered = new Set(member.characterSet);
            const scripts = {};
            for (const [script, ranges] of Object.entries(spans)) {
              let hits = 0;
              for (const [from, to] of ranges) {
                for (let cp = from; cp <= to; cp++) {
                  if (covered.has(cp) && letter.test(String.fromCodePoint(cp))) hits++;
                }
              }
              if (hits > 0) scripts[script] = hits;
            }
            entry.faces.push({
              family: member.familyName,
              preferred: member.getName('preferredFamily') ?? undefined,
              subfamily: member.subfamilyName,
              postscript: member.postscriptName,
              scripts,
            });
          }
        } catch (error) {
          entry.error = String(error?.message ?? error);
        }
        entries.push(entry);
      }
      const name = bundle.replace(/\.simruntime$/, '');
      runtimes.push({ name, build: volume.slice('iOS_'.length), files: entries });
      console.log(`${name} (${volume}): ${entries.length} font files`);
    }
  }
  runtimes.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  for (const runtime of runtimes) {
    for (const entry of runtime.files) {
      if (!entry.error) continue;
      console.log(`failed ${runtime.name} ${entry.file}: ${entry.error}`);
      process.exitCode = 1;
    }
    runtime.files = runtime.files.filter((entry) => entry.faces);
  }
  mkdirSync(outputDir, { recursive: true });
  const inventory = buildInventory(totals, runtimes);
  writeFileSync(join(outputDir, 'ios-runtime.json'), `${JSON.stringify(inventory)}\n`);
  console.log(`${Object.keys(inventory.files).length} distinct font files with letters written`);
} finally {
  await server.close();
}
