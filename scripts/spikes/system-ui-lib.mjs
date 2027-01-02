import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { create } from 'fontkitten';

export const SCRIPTS = {
  georgian: Array.from({ length: 33 }, (_, index) => 0x10d0 + index),
  armenian: Array.from({ length: 38 }, (_, index) => 0x561 + index),
};
export const WORDS = {
  georgian: ['საქართველო', 'მსოფლიო'],
  armenian: ['Հայաստան', 'աշխարհ'],
};
export const FAMILIES = [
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
  '"Segoe UI"',
  'Sylfaen',
  '"Noto Sans Georgian"',
  '"Noto Sans Armenian"',
  'Arial',
];

const VOLUMES = process.env.IOS_RUNTIME_VOLUMES ?? '/Library/Developer/CoreSimulator/Volumes';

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

const advancesOf = (candidate) => {
  const opened = create(new Uint8Array(readFileSync(candidate.file)));
  const font = opened.fonts
    ? (opened.fonts.find(
        (member) => member.familyName === candidate.family && member.subfamilyName === 'Regular',
      ) ?? opened.fonts[0])
    : opened;
  const scripts = {};
  for (const [script, points] of Object.entries(SCRIPTS)) {
    scripts[script] = points.map((point) =>
      font.characterSet.includes(point)
        ? (font.glyphForCodePoint(point).advanceWidth / font.unitsPerEm) * 1000
        : null,
    );
  }
  const space = font.characterSet.includes(0x20)
    ? (font.glyphForCodePoint(0x20).advanceWidth / font.unitsPerEm) * 1000
    : null;
  return { family: font.familyName, unitsPerEm: font.unitsPerEm, space, scripts };
};

export const loadCandidates = (output) => {
  const candidates = [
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
        !candidates.some((item) => item.file === file)
      ) {
        candidates.push({ label: `system ${file.split('/').pop()}`, file });
      }
    }
  }
  return candidates.map((candidate) => ({
    label: candidate.label,
    file: candidate.file.split('/').slice(-1)[0],
    ...advancesOf(candidate),
  }));
};

const round = (value) => Math.round(value * 10) / 10;

export const summarize = (name, measured, candidates) => {
  const report = {};
  for (const [family, { widths, split }] of Object.entries(measured)) {
    const matches = [];
    for (const candidate of candidates) {
      for (const [script, list] of Object.entries(widths)) {
        const advances = candidate.scripts[script];
        const compared = list.flatMap((width, index) =>
          advances[index] === null ? [] : [Math.abs(width - advances[index])],
        );
        if (compared.length < list.length * 0.8) continue;
        matches.push({
          candidate: candidate.label,
          script,
          letters: compared.length,
          within1: compared.filter((diff) => diff < 1).length,
          maxDiff: round(Math.max(...compared)),
        });
      }
    }
    const reference = measured['system-ui'].widths;
    const sameAsSystemUi = Object.fromEntries(
      Object.entries(widths).map(([script, list]) => [
        script,
        list.filter((width, index) => Math.abs(width - reference[script][index]) < 1).length,
      ]),
    );
    const pieces = Object.fromEntries(
      Object.entries(split).map(([script, parts]) => [
        script,
        {
          ...parts,
          wholeMinusParts: round(parts.whole - (parts.left + parts.space + parts.right)),
        },
      ]),
    );
    report[family] = { widths, matches, sameAsSystemUi, split: pieces };
    console.log(`${name} ${family}`);
    for (const match of matches.filter((item) => item.within1 > item.letters * 0.5)) {
      console.log(
        `  ${match.script}: ${match.candidate} ${match.within1}/${match.letters} within 1/1000 em, max diff ${match.maxDiff}`,
      );
    }
    for (const [script, count] of Object.entries(sameAsSystemUi)) {
      console.log(`  ${script}: same width as system-ui for ${count}/${widths[script].length}`);
    }
    for (const [script, parts] of Object.entries(pieces)) {
      console.log(
        `  ${script} words: space ${round(parts.space)}, whole minus parts ${parts.wholeMinusParts}`,
      );
    }
  }
  return report;
};
