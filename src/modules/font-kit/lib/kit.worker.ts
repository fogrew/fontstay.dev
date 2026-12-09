import subsetWasmUrl from 'harfbuzzjs/dist/harfbuzz-subset.wasm?url';
import { createKitEngine } from './engine';
import { KIT_ERROR_CODES, KitError } from './model';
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

scope.onmessage = async ({ data }) => {
  try {
    const result = await run(data);
    scope.postMessage({ ok: true, result }, [result.bytes.buffer]);
  } catch (error) {
    const code = error instanceof KitError ? error.code : 'invalid-font';
    scope.postMessage({
      ok: false,
      error: {
        code: KIT_ERROR_CODES.includes(code) ? code : 'invalid-font',
        reason: error instanceof KitError ? error.reason : null,
      },
    });
  }
};
