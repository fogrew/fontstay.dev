import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from '@playwright/test';
import { create } from 'fontkitten';

const output = process.argv[2] ?? 'test-results/apple-system-ui';
mkdirSync(output, { recursive: true });

const VOLUMES = process.env.IOS_RUNTIME_VOLUMES ?? '/Library/Developer/CoreSimulator/Volumes';
const SCRIPTS = {
  georgian: Array.from({ length: 33 }, (_, index) => 0x10d0 + index),
  armenian: Array.from({ length: 38 }, (_, index) => 0x561 + index),
};
const FAMILIES = [
  'system-ui',
  '-apple-system',
  'ui-sans-serif',
  'ui-serif',
  'sans-serif',
  'serif',
  '"Helvetica Neue"',
  'Helvetica',
  '"Arial Unicode MS"',
  'Mshtakan',
  'Menlo',
];

const runtimeFonts = (name) => {
  const found = [];
  if (!existsSync(VOLUMES)) return found;
  for (const volume of readdirSync(VOLUMES).filter((entry) => entry.startsWith('iOS_'))) {
    const runtimes = join(VOLUMES, volume, 'Library/Developer/CoreSimulator/Profiles/Runtimes');
    if (!existsSync(runtimes)) continue;
    for (const bundle of readdirSync(runtimes).filter((entry) => entry.endsWith('.simruntime'))) {
      const file = join(
        runtimes,
        bundle,
        'Contents/Resources/RuntimeRoot/System/Library/Fonts/Core',
        name,
      );
      if (existsSync(file)) found.push({ label: `ios ${volume} ${name}`, file });
    }
  }
  return found.slice(0, 1);
};

const CANDIDATES = [
  ...runtimeFonts('SFGeorgian.ttf'),
  ...runtimeFonts('SFArmenian.ttf'),
  ...runtimeFonts('SFGeorgianRounded.ttf'),
  {
    label: 'Helvetica Neue',
    file: '/System/Library/Fonts/HelveticaNeue.ttc',
    family: 'Helvetica Neue',
  },
  { label: 'Helvetica', file: '/System/Library/Fonts/Helvetica.ttc', family: 'Helvetica' },
  { label: 'Arial Unicode MS', file: '/Library/Fonts/Arial Unicode.ttf' },
  {
    label: 'Mshtakan',
    file: '/System/Library/Fonts/Supplemental/Mshtakan.ttc',
    family: 'Mshtakan',
  },
  { label: 'Menlo', file: '/System/Library/Fonts/Menlo.ttc', family: 'Menlo' },
].filter((candidate) => existsSync(candidate.file));

const listed = join(output, 'sf-files.txt');
if (existsSync(listed)) {
  for (const file of readFileSync(listed, 'utf8').split('\n')) {
    if (
      /\.(ttf|otf)$/i.test(file) &&
      existsSync(file) &&
      !CANDIDATES.some((item) => item.file === file)
    ) {
      CANDIDATES.push({ label: `system ${file.split('/').pop()}`, file });
    }
  }
}

const advancesOf = (candidate) => {
  const bytes = new Uint8Array(readFileSync(candidate.file));
  const opened = create(bytes);
  const font = opened.fonts
    ? (opened.fonts.find(
        (member) => member.familyName === candidate.family && member.subfamilyName === 'Regular',
      ) ?? opened.fonts[0])
    : opened;
  const result = {};
  for (const [script, points] of Object.entries(SCRIPTS)) {
    result[script] = points.map((point) => {
      if (!font.characterSet.includes(point)) return null;
      return (font.glyphForCodePoint(point).advanceWidth / font.unitsPerEm) * 1000;
    });
  }
  return {
    family: font.familyName,
    unitsPerEm: font.unitsPerEm,
    hasSpace: font.characterSet.includes(0x20),
    scripts: result,
  };
};
const candidateData = CANDIDATES.map((candidate) => ({
  label: candidate.label,
  file: candidate.file.split('/').slice(-1)[0],
  ...advancesOf(candidate),
}));

for (const [name, engine] of [
  ['webkit', webkit],
  ['chromium', chromium],
]) {
  const browser = await engine.launch();
  const report = {
    browser: `${name} ${browser.version()}`,
    candidates: candidateData.map(({ label, family, unitsPerEm, hasSpace }) => ({
      label,
      family,
      unitsPerEm,
      hasSpace,
    })),
    families: {},
  };
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
    for (const family of FAMILIES) {
      const measured = await page.evaluate(
        ({ family, scripts }) => {
          const out = {};
          for (const [script, points] of Object.entries(scripts)) {
            out[script] = points.map((point) => {
              const span = document.createElement('span');
              span.style.cssText = `font-family:${family};font-size:1000px;font-weight:400;white-space:nowrap;position:absolute;`;
              span.textContent = String.fromCodePoint(point);
              document.body.append(span);
              const width = span.getBoundingClientRect().width;
              span.remove();
              return width;
            });
          }
          return out;
        },
        { family, scripts: SCRIPTS },
      );
      const matches = [];
      for (const candidate of candidateData) {
        for (const [script, widths] of Object.entries(measured)) {
          const advances = candidate.scripts[script];
          const compared = widths.flatMap((width, index) =>
            advances[index] === null ? [] : [Math.abs(width - advances[index])],
          );
          if (compared.length < widths.length * 0.8) continue;
          matches.push({
            candidate: candidate.label,
            script,
            letters: compared.length,
            within1: compared.filter((diff) => diff < 1).length,
            maxDiff: Math.round(Math.max(...compared) * 10) / 10,
          });
        }
      }
      report.families[family] = { widths: measured, matches };
      console.log(`${name} ${family}`);
      for (const match of matches.filter((item) => item.within1 > item.letters * 0.5)) {
        console.log(
          `  ${match.script}: ${match.candidate} ${match.within1}/${match.letters} within 1/1000 em, max diff ${match.maxDiff}`,
        );
      }
    }
  } finally {
    await browser.close();
  }
  writeFileSync(join(output, `report-${name}.json`), `${JSON.stringify(report, null, 2)}\n`);
}
