import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createViteServer } from 'vitest/node';

const root = fileURLToPath(new URL('../../', import.meta.url));
const CJK_SCRIPTS = new Set(['japanese', 'korean', 'chinese_hans', 'chinese_hant']);
const [outputDir, ...inputs] = process.argv.slice(2);
if (!outputDir || inputs.length === 0) {
  throw new Error('usage: ios-coverage.mjs <output dir> <ios-runtime.json>...');
}

const server = await createViteServer({
  root,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  resolve: { tsconfigPaths: true },
  optimizeDeps: { noDiscovery: true },
});

try {
  const { SCRIPT_CORE_SPANS } = await server.ssrLoadModule(
    '/src/modules/generator/lib/script-stacks.ts',
  );
  const { coverageEntries, mergeInventories } = await server.ssrLoadModule(
    '/scripts/os-fonts/ios-runtime.ts',
  );
  const { APPLE_SOURCE } = await server.ssrLoadModule('/scripts/os-fonts/families.ts');
  const { appleStatus, parseAppleSystemFonts } = await server.ssrLoadModule(
    '/scripts/os-fonts/sources.ts',
  );
  const inventory = mergeInventories(
    inputs.map((input) => JSON.parse(readFileSync(input, 'utf8'))),
  );
  const stackScripts = Object.keys(SCRIPT_CORE_SPANS);
  const { entries, sources, unstable } = coverageEntries(inventory, stackScripts, CJK_SCRIPTS);
  const response = await fetch(APPLE_SOURCE, { headers: { 'user-agent': 'fontstay-metrics/1.0' } });
  if (!response.ok) throw new Error(`${APPLE_SOURCE}: HTTP ${response.status}`);
  const apple = parseAppleSystemFonts(await response.text());
  if (apple.length < 1000) throw new Error(`Apple system fonts page: only ${apple.length} faces`);
  for (const entry of entries) {
    const names = [entry.family, ...entry.aliases];
    const statuses = names.map((name) => appleStatus(apple, name, 'iOS'));
    sources[entry.id].apple = statuses.includes('preinstalled')
      ? 'preinstalled'
      : (statuses.find(Boolean) ?? null);
  }
  for (const line of unstable) console.log(`differs between runtimes: ${line}`);
  const totals = Object.fromEntries(
    stackScripts.map((script) => [script, inventory.totals[script]]),
  );
  mkdirSync(outputDir, { recursive: true });
  const write = (name, value) => writeFileSync(join(outputDir, name), `${JSON.stringify(value)}\n`);
  write('ios-runtime.json', inventory);
  write('script-coverage.json', { schema: 1, totals, fonts: entries });
  write('script-coverage-sources.json', sources);
  console.log(
    `${inventory.runtimes.map((runtime) => runtime.name).join(', ')}: ${entries.length} families`,
  );
} finally {
  await server.close();
}
