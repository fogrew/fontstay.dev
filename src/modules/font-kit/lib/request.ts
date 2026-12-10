import { MAX_KIT_RANGES } from './model';
import type { KitWorkerRequest } from './protocol';

export function isRequest(data: unknown): data is KitWorkerRequest {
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
    (request.ranges === undefined ||
      (Array.isArray(request.ranges) &&
        request.ranges.length <= MAX_KIT_RANGES &&
        request.ranges.every(
          (range) =>
            Array.isArray(range) &&
            range.length === 2 &&
            range.every((value) => typeof value === 'number'),
        )))
  );
}
