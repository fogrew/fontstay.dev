import type { LicenseBlockReason } from '@/modules/font-license';
import type { KitFaceRequest, KitFaceResult } from './engine';
import type { KitErrorCode } from './model';

export type KitClientErrorCode = KitErrorCode | 'timeout' | 'worker-error' | 'aborted' | 'busy';

export type KitWorkerResponse =
  | { ok: true; result: KitFaceResult }
  | { ok: false; error: { code: KitErrorCode; reason: LicenseBlockReason | null } };

export type KitResult =
  | { ok: true; result: KitFaceResult }
  | { ok: false; error: { code: KitClientErrorCode; reason: LicenseBlockReason | null } };

export type KitWorkerRequest = KitFaceRequest;
