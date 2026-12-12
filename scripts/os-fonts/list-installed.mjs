import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform, release } from 'node:os';
import { dirname, join } from 'node:path';
import { create } from 'fontkitten';

const FONT_FILE = /\.(ttf|ttc|otf|otc)$/i;
const [output = 'installed-fonts.json', ...extraDirs] = process.argv.slice(2);
const fontDirs = [
  ...extraDirs,
  ...(platform() === 'win32'
    ? [join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts')]
    : platform() === 'darwin'
      ? [
          '/System/Library/Fonts',
          '/System/Library/AssetsV2',
          '/System/Library/PrivateFrameworks/FontServices.framework/Resources/Reserved',
          '/Library/Fonts',
          join(homedir(), 'Library/Fonts'),
        ]
      : ['/usr/share/fonts', '/usr/local/share/fonts', join(homedir(), '.fonts')]),
];

const countCovered = (font, from, to) => {
  const set = new Set(font.characterSet);
  let count = 0;
  for (let cp = from; cp <= to; cp++) if (set.has(cp)) count++;
  return count;
};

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

const files = [];
for (const dir of fontDirs) walk(dir, files);

const faces = [];
for (const path of files) {
  const entry = { dir: join(path, '..'), file: path.slice(join(path, '..').length + 1) };
  try {
    const bytes = readFileSync(path);
    entry.size = bytes.length;
    const loaded = create(new Uint8Array(bytes));
    const members = loaded.fonts ?? [loaded];
    entry.faces = members.map((font) => ({
      family: font.familyName,
      subfamily: font.subfamilyName,
      fullName: font.fullName,
      postscript: font.postscriptName,
      georgian: countCovered(font, 0x10d0, 0x10ff),
      armenian: countCovered(font, 0x531, 0x586),
    }));
  } catch (error) {
    entry.error = String(error?.message ?? error);
  }
  faces.push(entry);
}

mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  `${JSON.stringify({ platform: platform(), release: release(), image: process.env.ImageVersion ?? null, os: process.env.ImageOS ?? null, files: faces }, null, 1)}\n`,
);
console.log(`${faces.length} font files listed in ${output}`);
