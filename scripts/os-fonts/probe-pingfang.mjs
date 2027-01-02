import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from '@playwright/test';
import { create } from 'fontkitten';

const output = process.argv[2] ?? 'test-results/pingfang';
mkdirSync(output, { recursive: true });

const DIRS = [
  '/System/Library/PrivateFrameworks/FontServices.framework/Resources/Reserved',
  '/System/Library/Fonts',
  '/System/Library/PrivateFrameworks/FontServices.framework/Resources/Fonts/Subsets',
  '/System/Library/AssetsV2',
  '/Library/Fonts',
];
const found = [];
const walk = (dir, depth) => {
  if (!existsSync(dir) || depth > 8) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, depth + 1);
    else if (/pingfang/i.test(entry.name) || /pingfang/i.test(dir)) found.push(path);
  }
};
for (const dir of DIRS) walk(dir, 0);

const tag = (bytes, at) => String.fromCharCode(...bytes.subarray(at, at + 4));
const tables = (bytes, start) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const map = {};
  for (let i = 0; i < view.getUint16(start + 4); i++) {
    const record = start + 12 + i * 16;
    map[tag(bytes, record)] = {
      offset: view.getUint32(record + 8),
      length: view.getUint32(record + 12),
    };
  }
  return map;
};
const fvar = (bytes, table) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const base = table.offset;
  const axesOffset = view.getUint16(base + 4);
  const axisCount = view.getUint16(base + 8);
  const axisSize = view.getUint16(base + 10);
  const instanceCount = view.getUint16(base + 12);
  const instanceSize = view.getUint16(base + 14);
  const axes = [];
  for (let i = 0; i < axisCount; i++) {
    const at = base + axesOffset + i * axisSize;
    axes.push({
      tag: tag(bytes, at),
      min: view.getInt32(at + 4) / 65536,
      default: view.getInt32(at + 8) / 65536,
      max: view.getInt32(at + 12) / 65536,
    });
  }
  const instances = [];
  for (let i = 0; i < instanceCount; i++) {
    const at = base + axesOffset + axisCount * axisSize + i * instanceSize;
    instances.push({
      nameId: view.getUint16(at),
      coordinates: axes.map((_, a) => view.getInt32(at + 4 + a * 4) / 65536),
    });
  }
  return { axes, instances };
};

const report = { files: [] };
for (const file of found.filter((path) => /\.(ttc|ttf|otf)$/i.test(path))) {
  const bytes = new Uint8Array(readFileSync(file));
  const starts = [0];
  if (tag(bytes, 0) === 'ttcf') {
    const view = new DataView(bytes.buffer);
    starts.length = 0;
    for (let i = 0; i < view.getUint32(8); i++) starts.push(view.getUint32(12 + i * 4));
  }
  const names =
    tag(bytes, 0) === 'ttcf'
      ? create(bytes).fonts.map((font) => `${font.familyName} / ${font.subfamilyName}`)
      : [];
  report.files.push({
    file,
    size: bytes.length,
    members: starts.map((start) => {
      const map = tables(bytes, start);
      return {
        name: names[starts.indexOf(start)],
        tables: Object.entries(map)
          .map(([name, t]) => `${name}:${t.length}`)
          .join(' '),
        ...(map.fvar ? fvar(bytes, map.fvar) : {}),
      };
    }),
  });
}

const { collectionMember } = await import('./sfnt.ts');
report.variation = {};
const sample = found.find((path) => /PingFangUI\.ttc$/.test(path));
if (sample) {
  const bytes = new Uint8Array(readFileSync(sample));
  const stripped = collectionMember(bytes, 20, new Set(['glyf', 'loca', 'CFF ', 'CFF2', 'hvgl']));
  for (const wght of [undefined, 100, 400, 500, 600]) {
    try {
      const base = create(stripped);
      const font = wght === undefined ? base : base.getVariation({ wght });
      report.variation[wght ?? 'default'] = [...'Hamburgefonstiv永0'].map(
        (char) => font.glyphForCodePoint(char.codePointAt(0)).advanceWidth,
      );
    } catch (error) {
      report.variation[wght ?? 'default'] = String(error?.stack ?? error).slice(0, 600);
    }
  }
}
console.log(JSON.stringify(report.variation));
const SAMPLES = { cjk: '永', latin: 'Hamburgefonstiv', digits: '0123456789', punct: '，。、「」' };
const FAMILIES = ['PingFang SC', 'PingFang TC', 'PingFang HK', 'sans-serif'];
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
report.rendering = {};
for (const [name, type] of [
  ['chromium', chromium],
  ['webkit', webkit],
]) {
  const browser = await type.launch();
  const page = await browser.newPage();
  report.rendering[name] = await page.evaluate(
    ({ samples, families, weights }) => {
      const context = document.createElement('canvas').getContext('2d');
      const result = {};
      for (const family of families) {
        result[family] = {};
        for (const weight of weights) {
          result[family][weight] = {};
          for (const [key, text] of Object.entries(samples)) {
            context.font = `${weight} 1000px "${family}", monospace`;
            result[family][weight][key] = context.measureText(text).width / [...text].length;
          }
        }
      }
      return result;
    },
    { samples: SAMPLES, families: FAMILIES, weights: WEIGHTS },
  );
  await browser.close();
}
writeFileSync(join(output, 'pingfang.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      files: report.files.map((f) => ({
        file: f.file,
        members: f.members.map((m) => ({
          axes: m.axes,
          instances: m.instances?.length,
          tables: m.tables,
        })),
      })),
    },
    null,
    1,
  ),
);
for (const [browser, families] of Object.entries(report.rendering))
  for (const [family, weights] of Object.entries(families))
    console.log(
      browser,
      family,
      Object.entries(weights)
        .map(([w, s]) => `${w}:${s.latin.toFixed(1)}/${s.digits.toFixed(1)}/${s.cjk.toFixed(0)}`)
        .join(' '),
    );
