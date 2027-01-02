export type TaskWorker = Pick<
  Worker,
  'onmessage' | 'onerror' | 'onmessageerror' | 'postMessage' | 'terminate'
>;

export const WORKER_READY_MESSAGE = 'worker-ready';

export class WorkerTaskError extends Error {
  constructor(public readonly code: 'timeout' | 'worker-error' | 'aborted') {
    super(code);
    this.name = 'WorkerTaskError';
  }
}

export function runWorkerTask<Request, Response>(
  createWorker: () => TaskWorker,
  request: Request,
  options: {
    timeoutMs: number;
    transfer?: Transferable[];
    signal?: AbortSignal;
    startupTimeoutMs?: number;
    isResponse?: (data: unknown) => data is Response;
  },
): Promise<Response> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new WorkerTaskError('aborted'));
      return;
    }
    let worker: TaskWorker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      if (worker) {
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        worker.terminate();
      }
    };
    const fail = (code: WorkerTaskError['code']) => {
      cleanup();
      reject(new WorkerTaskError(code));
    };
    const abort = () => fail('aborted');
    const send = () => {
      timer = setTimeout(() => fail('timeout'), options.timeoutMs);
      try {
        worker?.postMessage(request, options.transfer ?? []);
      } catch {
        fail('worker-error');
      }
    };
    const handshake = options.startupTimeoutMs !== undefined;
    try {
      let started = !handshake;
      if (handshake) timer = setTimeout(() => fail('timeout'), options.startupTimeoutMs);
      worker = createWorker();
      worker.onmessage = (event: MessageEvent<Response>) => {
        if (!started) {
          if (event.data !== WORKER_READY_MESSAGE) {
            fail('worker-error');
            return;
          }
          started = true;
          clearTimeout(timer);
          send();
          return;
        }
        if (options.isResponse && !options.isResponse(event.data)) {
          fail('worker-error');
          return;
        }
        cleanup();
        resolve(event.data);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        fail('worker-error');
      };
      worker.onmessageerror = () => fail('worker-error');
      options.signal?.addEventListener('abort', abort, { once: true });
      if (!handshake) send();
    } catch {
      fail('worker-error');
    }
  });
}
