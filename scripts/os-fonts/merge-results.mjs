import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const data = join(root, 'src/modules/os-fonts/data');
const dirs = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
if (dirs.length === 0) throw new Error('usage: merge-results.mjs <results dir>...');

const read = (dir, name) => {
  const path = join(dir, name);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
};
const write = (name, value) => writeFileSync(join(data, name), `${JSON.stringify(value)}\n`);
const added = [];

for (const name of ['metrics.json', 'cjk-metrics.json', 'script-coverage.json']) {
  const target = read(data, name);
  const ids = new Set(target.fonts.map((font) => font.id));
  for (const dir of dirs) {
    for (const font of read(dir, name)?.fonts ?? []) {
      if (ids.has(font.id)) continue;
      ids.add(font.id);
      target.fonts.push(font);
      added.push(`${name}:${font.id}`);
    }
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
    if (metricIds.has(id) && !(id in variants.variants) && added.some((a) => a.endsWith(`:${id}`)))
      variants.variants[id] = entry;
  }
  for (const [id, entry] of Object.entries(read(dir, 'script-coverage-sources.json') ?? {})) {
    if (!known.has(id) && added.includes(`script-coverage.json:${id}`)) {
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
