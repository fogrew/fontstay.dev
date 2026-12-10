import { CssExportError, createZip, quoteName, ZipError } from '@/modules/export';
import type { KitFaceResult } from './engine';
import { licenseEntries, readmeText } from './manifest';
import {
  CSS_WEIGHT_PATTERN,
  KitError,
  type KitOperation,
  MAX_KIT_FACES,
  MAX_KIT_OUTPUT_BYTES,
  UNICODE_RANGE_PATTERN,
} from './model';

export const FONT_DISPLAY_VALUES = ['auto', 'block', 'swap', 'fallback', 'optional'] as const;
export type FontDisplay = (typeof FONT_DISPLAY_VALUES)[number];

export interface KitArchiveOptions {
  operation: KitOperation;
  fontDisplay: FontDisplay;
  inlineBase64: boolean;
}

const encoder = new TextEncoder();

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'font';

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export function kitFileNames(faces: readonly KitFaceResult[]): string[] {
  const used = new Set<string>();
  return faces.map((face) => {
    const base = `${slugOf(face.meta.family)}-${face.cssWeight.replace(' ', '-')}${face.italic ? '-italic' : ''}`;
    let name = `${base}.${face.format}`;
    for (let count = 2; used.has(name); count++) name = `${base}-${count}.${face.format}`;
    used.add(name);
    return name;
  });
}

export function buildKitArchive(
  faces: readonly KitFaceResult[],
  options: KitArchiveOptions,
): Uint8Array {
  if (faces.length === 0 || faces.length > MAX_KIT_FACES) throw new KitError('invalid-request');
  if (!FONT_DISPLAY_VALUES.includes(options.fontDisplay)) throw new KitError('invalid-request');
  const total = faces.reduce((sum, face) => sum + face.bytes.length, 0);
  if (total * (options.inlineBase64 ? 2.4 : 1.1) > MAX_KIT_OUTPUT_BYTES)
    throw new KitError('too-large');
  for (const face of faces) {
    if (
      !CSS_WEIGHT_PATTERN.test(face.cssWeight) ||
      (face.format !== 'woff' && face.format !== 'woff2') ||
      (face.unicodeRange !== null && !UNICODE_RANGE_PATTERN.test(face.unicodeRange))
    )
      throw new KitError('invalid-request');
  }
  const names = kitFileNames(faces);
  const metas = faces.map((face, index) => ({ ...face.meta, fileName: names[index] ?? '' }));
  try {
    const rules = faces.map((face, index) => {
      const name = names[index] ?? '';
      const mime = face.format === 'woff2' ? 'font/woff2' : 'font/woff';
      const url = options.inlineBase64
        ? `data:${mime};base64,${base64(face.bytes)}`
        : `fonts/${encodeURIComponent(name)}`;
      return [
        '@font-face {',
        `  font-family: ${quoteName(face.meta.family)};`,
        `  font-style: ${face.italic ? 'italic' : 'normal'};`,
        `  font-weight: ${face.cssWeight};`,
        `  font-display: ${options.fontDisplay};`,
        `  src: url("${url}") format("${face.format}");`,
        ...(face.unicodeRange ? [`  unicode-range: ${face.unicodeRange};`] : []),
        '}',
      ].join('\n');
    });
    return createZip([
      ...faces.map((face, index) => ({ name: `fonts/${names[index]}`, data: face.bytes })),
      ...licenseEntries(metas).map((entry) => ({
        name: entry.name,
        data: encoder.encode(entry.text),
      })),
      { name: 'fonts.css', data: encoder.encode(`${rules.join('\n\n')}\n`) },
      { name: 'README.txt', data: encoder.encode(readmeText(metas, options.operation)) },
    ]);
  } catch (error) {
    if (error instanceof ZipError) throw new KitError('too-large');
    if (error instanceof CssExportError) throw new KitError('invalid-request');
    throw error;
  }
}
