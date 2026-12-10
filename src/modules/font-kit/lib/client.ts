import { runWorkerTask, WorkerTaskError } from '@/common/lib';
import type { KitFaceRequest } from './engine';
import { KIT_ERROR_CODES, KIT_TIMEOUT_MS, MAX_KIT_FACE_BYTES, MAX_KIT_OUTPUT_BYTES } from './model';
import type { KitResult, KitWorkerResponse } from './protocol';

const REASONS = new Set(['restricted', 'bitmap-only', 'no-subsetting']);
const MAX_CODE_POINTS = 0x110000;

const text = (value: unknown): value is string => typeof value === 'string' && value.length < 4096;
const textOrNull = (value: unknown) => value === null || text(value);
const count = (value: unknown, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

function isLicense(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const license = value as Record<string, unknown>;
  return (
    textOrNull(license.copyright) &&
    textOrNull(license.trademark) &&
    textOrNull(license.license) &&
    textOrNull(license.licenseUrl) &&
    (license.fsType === null || count(license.fsType, 0xffff))
  );
}

function isResponse(data: unknown, format: string): data is KitWorkerResponse {
  if (typeof data !== 'object' || data === null || !('ok' in data)) return false;
  if (data.ok === false) {
    const { error } = data as { error?: { code?: unknown; reason?: unknown } };
    return (
      KIT_ERROR_CODES.some((code) => code === error?.code) &&
      (error?.reason === null || REASONS.has(error?.reason as string))
    );
  }
  if (data.ok !== true) return false;
  const { result } = data as { result?: Record<string, unknown> };
  if (typeof result !== 'object' || result === null) return false;
  const { bytes, meta, sourceBytes, codePoints } = result;
  const face = meta as Record<string, unknown> | undefined;
  return (
    bytes instanceof Uint8Array &&
    bytes.byteLength > 0 &&
    bytes.byteLength <= MAX_KIT_OUTPUT_BYTES &&
    result.format === format &&
    count(sourceBytes, MAX_KIT_FACE_BYTES) &&
    count(codePoints, MAX_CODE_POINTS) &&
    typeof result.cssWeight === 'string' &&
    /^\d{1,4}( \d{1,4})?$/.test(result.cssWeight) &&
    typeof result.italic === 'boolean' &&
    (result.unicodeRange === null ||
      (typeof result.unicodeRange === 'string' &&
        result.unicodeRange.length < 65536 &&
        /^U\+[0-9A-F]{1,6}(-[0-9A-F]{1,6})?(, U\+[0-9A-F]{1,6}(-[0-9A-F]{1,6})?)*$/.test(
          result.unicodeRange,
        ))) &&
    typeof face === 'object' &&
    face !== null &&
    text(face.fileName) &&
    text(face.family) &&
    (face.renamedFrom === undefined || text(face.renamedFrom)) &&
    isLicense(face.license)
  );
}

export interface KitRunner {
  run(request: KitFaceRequest): Promise<KitResult>;
  dispose(): void;
}

export function createKitRunner(): KitRunner {
  let disposed = false;
  let active: AbortController | undefined;
  return {
    async run(request) {
      if (disposed) return { ok: false, error: { code: 'aborted', reason: null } };
      if (active) return { ok: false, error: { code: 'busy', reason: null } };
      if (request.bytes.byteLength > MAX_KIT_FACE_BYTES)
        return { ok: false, error: { code: 'too-large', reason: null } };
      const bytes = request.bytes.slice();
      active = new AbortController();
      try {
        const response = await runWorkerTask<KitFaceRequest, KitWorkerResponse>(
          () => new Worker(new URL('./kit.worker.ts', import.meta.url), { type: 'module' }),
          { ...request, bytes },
          {
            timeoutMs: KIT_TIMEOUT_MS,
            transfer: [bytes.buffer],
            signal: active.signal,
            isResponse: (data): data is KitWorkerResponse => isResponse(data, request.format),
          },
        );
        return response.ok
          ? response
          : {
              ok: false,
              error: { code: response.error.code, reason: response.error.reason ?? null },
            };
      } catch (error) {
        const code =
          error instanceof WorkerTaskError && error.code !== 'worker-error'
            ? error.code
            : 'worker-error';
        return { ok: false, error: { code: disposed ? 'aborted' : code, reason: null } };
      } finally {
        active = undefined;
      }
    },
    dispose() {
      disposed = true;
      active?.abort();
    },
  };
}
