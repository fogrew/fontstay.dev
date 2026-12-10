import { analyzeLicense, type LicenseInput } from '@/modules/font-license';
import type { KitOperation } from './model';

export interface KitFaceMeta {
  fileName: string;
  family: string;
  license: LicenseInput;
  renamedFrom?: string;
}

export interface KitManifestEntry {
  name: string;
  text: string;
}

const clean = (value: string | null) =>
  (value ?? '').replace(/[\p{Cc}\p{Cf}]/gu, (char) => (char === '\n' ? char : ' ')).trim();

const oneLine = (value: string) =>
  value
    .replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ')
    .trim()
    .slice(0, 200);

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120) || 'font';

export function licenseFileText(face: KitFaceMeta): string {
  const info = analyzeLicense(face.license);
  const copyright = clean(face.license.copyright);
  const description = clean(face.license.license);
  const url = clean(face.license.licenseUrl);
  const lines = [oneLine(face.family)];
  if (face.renamedFrom)
    lines.push(
      '',
      `Modified version of "${oneLine(face.renamedFrom)}", renamed because the license reserves the original font name.`,
    );
  if (copyright) lines.push('', copyright);
  const trademark = clean(face.license.trademark);
  if (trademark) lines.push('', trademark);
  if (description) lines.push('', description);
  if (url) lines.push('', url);
  lines.push(
    '',
    info.licenseFile
      ? info.licenseFile.licenseText
      : 'The license of this font is not recognised. The terms above are copied unchanged from the font. Check them before you publish the font.',
    '',
  );
  return lines.join('\n');
}

export function licenseEntries(faces: readonly KitFaceMeta[]): KitManifestEntry[] {
  const used = new Set<string>();
  return faces.map((face) => {
    const base = slugOf(face.fileName);
    let slug = base;
    for (let count = 2; used.has(slug); count++) slug = `${base}-${count}`;
    used.add(slug);
    return { name: `licenses/${slug}.txt`, text: licenseFileText(face) };
  });
}

export function readmeText(faces: readonly KitFaceMeta[], operation: KitOperation): string {
  const unknown = faces.filter((face) => {
    const kind = analyzeLicense(face.license).kind;
    return kind === 'unknown' || kind === 'none';
  });
  const renamed = faces.filter((face) => face.renamedFrom);
  const lines = [
    operation === 'subset' ? 'Font kit: subset fonts' : 'Font kit: converted fonts',
    '',
    'Upload the files from fonts/ to your site, keep the license files from licenses/ next to them,',
    'and use fonts.css for the generated font rules.',
    '',
    'Each font in fonts/ has its own license file in licenses/.',
  ];
  lines.push(
    '',
    operation === 'subset'
      ? 'The fonts were reduced to the selected characters. This modifies the original fonts.'
      : 'The fonts were converted to a web font format. This modifies the original fonts.',
  );
  if (renamed.length > 0) {
    lines.push(
      '',
      'Reserved Font Name: the license of these fonts reserves the original name, so the modified fonts were renamed:',
    );
    for (const face of renamed)
      lines.push(
        `- ${oneLine(face.fileName)}: ${oneLine(face.renamedFrom ?? '')} -> ${oneLine(face.family)}`,
      );
    lines.push('The copyright and license notices are unchanged.');
  }
  if (unknown.length > 0) {
    lines.push(
      '',
      'Unrecognised license: the license of these fonts could not be recognised.',
      'FontStay processed them in your browser and did not check whether you may convert, subset or redistribute them.',
      'You are responsible for the license terms of these fonts:',
    );
    for (const face of unknown) lines.push(`- ${oneLine(face.fileName)}`);
  }
  lines.push('');
  return lines.join('\n');
}
