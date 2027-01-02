import { analyzeLicense, type LicenseInfo, type LicenseInput } from '@/modules/font-license';
import { type FontMetrics, FontParseError, loadFontParse } from '@/modules/font-metrics';
import { KitError, type KitOperation, MAX_KIT_FACE_BYTES } from './model';

export interface GateResult {
  info: LicenseInfo;
  font: FontMetrics;
  input: LicenseInput;
}

export function licenseInputOf(font: FontMetrics): LicenseInput {
  const { names, fsType } = font.details;
  return {
    copyright: names.copyright,
    trademark: names.trademark,
    license: names.license,
    licenseUrl: names.licenseUrl,
    fsType,
  };
}

export function assertAllowed(operation: KitOperation, info: LicenseInfo): void {
  if (info.conversionBlocked) throw new KitError('conversion-blocked', info.conversionBlockReason);
  if (operation === 'subset' && info.subsettingBlocked)
    throw new KitError('subsetting-blocked', info.subsettingBlockReason);
}

export async function parseSource(bytes: Uint8Array): Promise<FontMetrics> {
  if (bytes.byteLength === 0) throw new KitError('invalid-font');
  if (bytes.byteLength > MAX_KIT_FACE_BYTES) throw new KitError('too-large');
  const copy = new Uint8Array(bytes);
  try {
    return (await loadFontParse()).parseFontBuffer(copy.buffer);
  } catch (error) {
    if (error instanceof FontParseError && error.code === 'too-large')
      throw new KitError('too-large');
    if (error instanceof FontParseError && error.code === 'unsupported-format')
      throw new KitError('unsupported-format');
    throw new KitError('invalid-font');
  }
}

export async function gateFace(operation: KitOperation, bytes: Uint8Array): Promise<GateResult> {
  const font = await parseSource(bytes);
  const input = licenseInputOf(font);
  const info = analyzeLicense(input);
  assertAllowed(operation, info);
  return { info, font, input };
}
