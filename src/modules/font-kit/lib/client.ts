import { runWorkerTask, WorkerTaskError } from '@/common/lib';
import type { KitFaceRequest } from './engine';
import { KIT_ERROR_CODES, KIT_TIMEOUT_MS, MAX_KIT_FACE_BYTES, MAX_KIT_OUTPUT_BYTES } from './model';
import type { KitResult, KitWorkerResponse } from './protocol';

const text = (value: unknown): value is string => typeof value === 'string' && value.length < 4096;

function isResponse(data: unknown): data is KitWorkerResponse {
  if (typeof data !== 'object' || data === null || !('ok' in data)) return false;
  if (data.ok === false) {
    const { error } = data as { error?: { code?: unknown } };
    return KIT_ERROR_CODES.some((code) => code === error?.code);
  }
  if (data.ok !== true) return false;
  const { result } = data as { result?: Record<string, unknown> };
  if (typeof result !== 'object' || result === null) return false;
  const { bytes, format, meta, sourceBytes, codePoints } = result;
  const face = meta as Record<string, unknown> | undefined;
  return (
    bytes instanceof Uint8Array &&
    bytes.byteLength > 0 &&
    bytes.byteLength <= MAX_KIT_OUTPUT_BYTES &&
    (format === 'woff' || format === 'woff2') &&
    typeof sourceBytes === 'number' &&
    typeof codePoints === 'number' &&
    typeof face === 'object' &&
    face !== null &&
    text(face.fileName) &&
    text(face.family) &&
    typeof face.license === 'object' &&
    face.license !== null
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
            isResponse,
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
