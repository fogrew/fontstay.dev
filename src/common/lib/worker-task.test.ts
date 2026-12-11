import { afterEach, describe, expect, it, vi } from 'vitest';
import { runWorkerTask, WORKER_READY_MESSAGE } from './worker-task';

class TestWorker {
  onmessage: Worker['onmessage'] = null;
  onerror: Worker['onerror'] = null;
  onmessageerror: Worker['onmessageerror'] = null;
  terminate = vi.fn();
  postMessage = vi.fn();

  reply(data: unknown) {
    this.onmessage?.call(this as unknown as Worker, new MessageEvent('message', { data }));
  }
}

afterEach(() => vi.useRealTimers());

describe('worker task lifecycle', () => {
  it('resolves a reply and releases the worker', async () => {
    const worker = new TestWorker();
    const result = runWorkerTask<number, string>(() => worker, 42, { timeoutMs: 1000 });
    worker.reply('parsed');
    await expect(result).resolves.toBe('parsed');
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.onmessage).toBeNull();
  });

  it('terminates a stalled worker on a main-thread timer', async () => {
    vi.useFakeTimers();
    const worker = new TestWorker();
    const result = runWorkerTask(() => worker, 42, { timeoutMs: 10 });
    const failure = expect(result).rejects.toMatchObject({ code: 'timeout' });
    await vi.advanceTimersByTimeAsync(10);
    await failure;
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('releases an active worker when its owner is disposed', async () => {
    const worker = new TestWorker();
    const controller = new AbortController();
    const result = runWorkerTask(() => worker, 42, { timeoutMs: 1000, signal: controller.signal });
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'aborted' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('rejects onerror, prevents the default error report and releases the worker', async () => {
    const worker = new TestWorker();
    const result = runWorkerTask(() => worker, 42, { timeoutMs: 1000 });
    const event = { preventDefault: vi.fn() };
    (worker.onerror as unknown as (event: { preventDefault: () => void }) => void)(event);
    await expect(result).rejects.toMatchObject({ code: 'worker-error' });
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('rejects onmessageerror and releases the worker', async () => {
    const worker = new TestWorker();
    const result = runWorkerTask(() => worker, 42, { timeoutMs: 1000 });
    (worker.onmessageerror as () => void)();
    await expect(result).rejects.toMatchObject({ code: 'worker-error' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('rejects a reply that fails the response guard', async () => {
    const worker = new TestWorker();
    const result = runWorkerTask<number, string>(() => worker, 42, {
      timeoutMs: 1000,
      isResponse: (data): data is string => typeof data === 'string',
    });
    worker.reply(7);
    await expect(result).rejects.toMatchObject({ code: 'worker-error' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('reports worker creation and postMessage failures', async () => {
    await expect(
      runWorkerTask(
        () => {
          throw new Error('blocked by CSP');
        },
        42,
        { timeoutMs: 1000 },
      ),
    ).rejects.toMatchObject({ code: 'worker-error' });
    const worker = new TestWorker();
    worker.postMessage.mockImplementation(() => {
      throw new Error('clone failed');
    });
    await expect(runWorkerTask(() => worker, 42, { timeoutMs: 1000 })).rejects.toMatchObject({
      code: 'worker-error',
    });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('starts the task timer only after the worker reports ready', async () => {
    vi.useFakeTimers();
    const worker = new TestWorker();
    const result = runWorkerTask<number, string>(() => worker, 42, {
      timeoutMs: 10,
      startupTimeoutMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(worker.postMessage).not.toHaveBeenCalled();
    worker.reply(WORKER_READY_MESSAGE);
    expect(worker.postMessage).toHaveBeenCalledWith(42, []);
    await vi.advanceTimersByTimeAsync(9);
    worker.reply('parsed');
    await expect(result).resolves.toBe('parsed');
  });

  it('times out a worker that stays silent after ready', async () => {
    vi.useFakeTimers();
    const worker = new TestWorker();
    const result = runWorkerTask(() => worker, 42, { timeoutMs: 10, startupTimeoutMs: 1000 });
    const failure = expect(result).rejects.toMatchObject({ code: 'timeout' });
    worker.reply(WORKER_READY_MESSAGE);
    await vi.advanceTimersByTimeAsync(10);
    await failure;
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('times out a worker that never reports ready', async () => {
    vi.useFakeTimers();
    const worker = new TestWorker();
    const result = runWorkerTask(() => worker, 42, { timeoutMs: 10, startupTimeoutMs: 1000 });
    const failure = expect(result).rejects.toMatchObject({ code: 'timeout' });
    await vi.advanceTimersByTimeAsync(1000);
    await failure;
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('fails when the first message is not the ready signal', async () => {
    const worker = new TestWorker();
    const result = runWorkerTask(() => worker, 42, { timeoutMs: 10, startupTimeoutMs: 1000 });
    worker.reply('early');
    await expect(result).rejects.toMatchObject({ code: 'worker-error' });
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it('reports a failed postMessage after ready as a worker error', async () => {
    const worker = new TestWorker();
    worker.postMessage.mockImplementation(() => {
      throw new Error('detached');
    });
    const result = runWorkerTask(() => worker, 42, { timeoutMs: 10, startupTimeoutMs: 1000 });
    worker.reply(WORKER_READY_MESSAGE);
    await expect(result).rejects.toMatchObject({ code: 'worker-error' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('releases a worker aborted while it is starting', async () => {
    vi.useFakeTimers();
    const worker = new TestWorker();
    const controller = new AbortController();
    const result = runWorkerTask(() => worker, 42, {
      timeoutMs: 10,
      startupTimeoutMs: 1000,
      signal: controller.signal,
    });
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'aborted' });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('handles a worker that reports ready synchronously', async () => {
    vi.useFakeTimers();
    const worker = new TestWorker();
    const result = runWorkerTask<number, string>(
      () => {
        queueMicrotask(() => worker.reply(WORKER_READY_MESSAGE));
        return worker;
      },
      42,
      { timeoutMs: 10, startupTimeoutMs: 1000 },
    );
    await Promise.resolve();
    expect(worker.postMessage).toHaveBeenCalledOnce();
    worker.reply('parsed');
    await expect(result).resolves.toBe('parsed');
    expect(vi.getTimerCount()).toBe(0);
  });
});
