import subsetWasmUrl from 'harfbuzzjs/dist/harfbuzz-subset.wasm?url';
import type { LicenseBlockReason } from '@/modules/font-license';
import { createKitEngine } from './engine';
import { KitError, type KitErrorCode } from './model';
import type { KitWorkerRequest, KitWorkerResponse } from './protocol';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<KitWorkerRequest>) => void) | null;
  postMessage: (message: KitWorkerResponse, transfer?: Transferable[]) => void;
};

const run = createKitEngine({
  loadSubsetWasm: async () => {
    const response = await fetch(subsetWasmUrl);
    if (!response.ok) throw new Error('wasm');
    return response.arrayBuffer();
  },
});

function isRequest(data: unknown): data is KitWorkerRequest {
  if (typeof data !== 'object' || data === null) return false;
  const request = data as Record<string, unknown>;
  return (
    request.bytes instanceof Uint8Array &&
    typeof request.fileName === 'string' &&
    request.fileName.length < 1024 &&
    (request.operation === 'convert' || request.operation === 'subset') &&
    (request.format === 'woff' || request.format === 'woff2') &&
    (request.newFamily === undefined ||
      (typeof request.newFamily === 'string' && request.newFamily.length < 1024)) &&
    (request.ranges === undefined || Array.isArray(request.ranges))
  );
}

const failure = (code: KitErrorCode, reason: LicenseBlockReason | null = null) =>
  scope.postMessage({ ok: false, error: { code, reason } });

scope.onmessage = async ({ data }) => {
  if (!isRequest(data)) {
    failure('invalid-request');
    return;
  }
  let result: Awaited<ReturnType<typeof run>>;
  try {
    result = await run(data);
  } catch (error) {
    if (error instanceof KitError) failure(error.code, error.reason);
    else failure('invalid-font');
    return;
  }
  const bytes = result.bytes;
  const exact =
    bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice();
  try {
    scope.postMessage({ ok: true, result: { ...result, bytes: exact } }, [exact.buffer]);
  } catch {
    failure('unsupported-runtime');
  }
};
