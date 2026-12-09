import subsetWasmUrl from 'harfbuzzjs/dist/harfbuzz-subset.wasm?url';
import type { LicenseBlockReason } from '@/modules/font-license';
import { createKitEngine } from './engine';
import { KitError, type KitErrorCode } from './model';
import type { KitWorkerRequest, KitWorkerResponse } from './protocol';
import { isRequest } from './request';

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

const failure = (code: KitErrorCode, reason: LicenseBlockReason | null = null) =>
  scope.postMessage({ ok: false, error: { code, reason } });

scope.onmessage = async (event) => {
  if (event.origin !== '') return;
  const { data } = event;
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
