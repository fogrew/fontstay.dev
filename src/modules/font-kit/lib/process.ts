import type { LicenseInfo } from '@/modules/font-license';
import type { FontMetrics } from '@/modules/font-metrics';
import { gateFace } from './gate';
import type { KitFaceMeta } from './manifest';
import { KitError, type KitOperation, MAX_KIT_OUTPUT_BYTES } from './model';
import { normalizeFamily, renameFont } from './rename';

export interface FaceContext {
  source: Uint8Array;
  font: FontMetrics;
  info: LicenseInfo;
}

export interface ProcessOptions {
  fileName: string;
  newFamily?: string;
  transform: (context: FaceContext) => Uint8Array | Promise<Uint8Array>;
}

export interface ProcessedFace {
  bytes: Uint8Array;
  meta: KitFaceMeta;
}

export async function processFace(
  operation: KitOperation,
  source: Uint8Array,
  options: ProcessOptions,
): Promise<ProcessedFace> {
  const { info, font, input } = await gateFace(operation, source);
  const renaming = operation === 'subset' && info.renameRequired;
  if (renaming && !options.newFamily) throw new KitError('rename-required');
  let bytes = await options.transform({ source, font, info });
  if (bytes.byteLength > MAX_KIT_OUTPUT_BYTES) throw new KitError('too-large');
  const originalFamily = font.names.family ?? options.fileName;
  let family = originalFamily;
  if (renaming && options.newFamily) {
    bytes = await renameFont(
      bytes,
      { reservedNames: info.reservedFontNames, newFamily: options.newFamily },
      font,
    );
    family = normalizeFamily(options.newFamily);
  }
  return {
    bytes,
    meta: {
      fileName: options.fileName,
      family,
      license: input,
      ...(renaming ? { renamedFrom: originalFamily } : {}),
    },
  };
}
