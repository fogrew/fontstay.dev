import { describe, expect, it } from 'vitest';
import { isRequest } from './request';

const valid = {
  fileName: 'a',
  bytes: new Uint8Array(1),
  operation: 'subset',
  format: 'woff2',
  ranges: [[1, 2]],
};

describe('isRequest', () => {
  it('accepts a well-formed request', () => {
    expect(isRequest(valid)).toBe(true);
    expect(isRequest({ ...valid, operation: 'convert', ranges: undefined })).toBe(true);
  });

  it.each([
    [null],
    ['x'],
    [{ ...valid, bytes: [1] }],
    [{ ...valid, operation: 'other' }],
    [{ ...valid, format: 'ttf' }],
    [{ ...valid, fileName: 1 }],
    [{ ...valid, newFamily: 5 }],
    [{ ...valid, ranges: [null] }],
    [{ ...valid, ranges: [[1]] }],
    [{ ...valid, ranges: [['a', 2]] }],
    [{ ...valid, ranges: Array.from({ length: 65 }, () => [1, 2]) }],
  ])('rejects %j', (value) => {
    expect(isRequest(value)).toBe(false);
  });
});
