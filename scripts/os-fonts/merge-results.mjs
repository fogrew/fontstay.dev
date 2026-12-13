import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const data = join(root, 'src/modules/os-fonts/data');
const dirs = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const takeTotals = process.argv.includes('--totals');
const replaceArg = process.argv.find((arg) => arg.startsWith('--replace='));
const replace = new Set((replaceArg?.slice('--replace='.length) ?? '').split(',').filter(Boolean));
if (dirs.length === 0)
  throw new Error('usage: merge-results.mjs [--replace=id,id] [--totals] <results dir>...');

const read = (dir, name) => {
  const path = join(dir, name);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
};
const write = (name, value) => writeFileSync(join(data, name), `${JSON.stringify(value)}\n`);
const added = [];
const inventory = dirs.map((dir) => read(dir, 'ios-runtime.json')).find(Boolean);
if (inventory) write('ios-runtime.json', inventory);

for (const name of ['metrics.json', 'cjk-metrics.json', 'script-coverage.json']) {
  const target = read(data, name);
  const ids = new Set(target.fonts.map((font) => font.id));
  for (const dir of dirs) {
    for (const font of read(dir, name)?.fonts ?? []) {
      if (ids.has(font.id)) {
        if (!replace.has(font.id)) continue;
        target.fonts = target.fonts.filter((item) => item.id !== font.id);
      }
      ids.add(font.id);
      target.fonts.push(font);
      added.push(`${name}:${font.id}`);
    }
  }
  if (takeTotals && name === 'script-coverage.json') {
    for (const dir of dirs) Object.assign(target.totals, read(dir, name)?.totals);
  }
  target.fonts.sort((a, b) => a.id.localeCompare(b.id));
  write(name, target);
}

const variants = read(data, 'variants.json');
const sources = read(data, 'script-coverage-sources.json');
const known = new Set(Object.keys(sources));
const metricIds = new Set(
  ['metrics.json', 'cjk-metrics.json'].flatMap((name) => read(data, name).fonts.map((f) => f.id)),
);
for (const dir of dirs) {
  const other = read(dir, 'variants.json')?.variants ?? {};
  for (const [id, entry] of Object.entries(other)) {
    const fresh = added.some((a) => a === `metrics.json:${id}` || a === `cjk-metrics.json:${id}`);
    if (!metricIds.has(id)) continue;
    if (fresh) variants.variants[id] = entry;
    else {
      const styles = variants.variants[id] ?? {};
      for (const [style, face] of Object.entries(entry)) {
        if (replace.has(id) || !styles[style]) {
          styles[style] = face;
          added.push(`variants.json:${id}:${style}`);
        }
      }
      variants.variants[id] = styles;
    }
  }
  for (const [id, entry] of Object.entries(read(dir, 'script-coverage-sources.json') ?? {})) {
    if (added.includes(`script-coverage.json:${id}`) && (!known.has(id) || replace.has(id))) {
      known.add(id);
      sources[id] = entry;
    }
  }
}
write('variants.json', {
  schema: 1,
  variants: Object.fromEntries(
    Object.entries(variants.variants).sort(([a], [b]) => a.localeCompare(b)),
  ),
});
writeFileSync(
  join(data, 'script-coverage-sources.json'),
  `${JSON.stringify(Object.fromEntries(Object.entries(sources).sort(([a], [b]) => a.localeCompare(b))))}\n`,
);
console.log(added.join('\n'));
