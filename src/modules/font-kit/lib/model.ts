import type { LicenseBlockReason } from '@/modules/font-license';

export type KitOperation = 'convert' | 'subset';

export type KitErrorCode =
  | 'invalid-request'
  | 'invalid-font'
  | 'too-large'
  | 'conversion-blocked'
  | 'subsetting-blocked'
  | 'rename-required'
  | 'rename-invalid'
  | 'rename-unsupported'
  | 'rename-unverified'
  | 'unsupported-format'
  | 'unsupported-runtime'
  | 'invalid-ranges'
  | 'empty-subset'
  | 'too-complex';

export class KitError extends Error {
  constructor(
    readonly code: KitErrorCode,
    readonly reason: LicenseBlockReason | null = null,
  ) {
    super(code);
    this.name = 'KitError';
  }
}

export const MAX_KIT_FACES = 32;
export const MAX_KIT_FACE_BYTES = 10 * 1024 * 1024;
export const MAX_KIT_SOURCE_BYTES = 64 * 1024 * 1024;
export const MAX_KIT_OUTPUT_BYTES = 128 * 1024 * 1024;
export const MAX_KIT_RANGES = 64;
export const KIT_TIMEOUT_MS = 60_000;
export const MAX_FAMILY_NAME_LENGTH = 64;
export const MAX_KIT_DECODED_BYTES = 64 * 1024 * 1024;
export const MAX_SUBSET_TABLES = 128;
export const MAX_SUBSET_LOOKUP_WORK = 16_000_000;

export const KIT_ERROR_CODES: readonly KitErrorCode[] = [
  'invalid-request',
  'invalid-font',
  'too-large',
  'conversion-blocked',
  'subsetting-blocked',
  'rename-required',
  'rename-invalid',
  'rename-unsupported',
  'rename-unverified',
  'unsupported-format',
  'unsupported-runtime',
  'invalid-ranges',
  'empty-subset',
  'too-complex',
];

export const CSS_WEIGHT_PATTERN = /^\d{1,4}( \d{1,4})?$/;
export const UNICODE_RANGE_PATTERN =
  /^U\+[0-9A-F]{1,6}(-[0-9A-F]{1,6})?(, U\+[0-9A-F]{1,6}(-[0-9A-F]{1,6})?)*$/;

export const FONT_DISPLAY_VALUES = ['auto', 'block', 'swap', 'fallback', 'optional'] as const;
export type FontDisplay = (typeof FONT_DISPLAY_VALUES)[number];
