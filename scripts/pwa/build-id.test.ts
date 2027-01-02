import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildId } from './build-id.mjs';

let dir = '';

function dist(headers?: string) {
  dir = mkdtempSync(join(tmpdir(), 'ff-pwa-'));
  mkdirSync(join(dir, 'en'));
  writeFileSync(join(dir, 'en', 'index.html'), '<html></html>');
  if (headers !== undefined) writeFileSync(join(dir, '_headers'), headers);
  return dir;
}

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('buildId', () => {
  const entries = ['en/index.html'];

  it('changes when only _headers changes', () => {
    const first = buildId(dist('/*\n  X: 1\n'), entries);
    rmSync(dir, { recursive: true, force: true });
    const second = buildId(dist('/*\n  X: 2\n'), entries);
    expect(second).not.toBe(first);
  });

  it('is stable for identical output and tolerates a missing _headers', () => {
    const first = buildId(dist(), entries);
    expect(buildId(dir, entries)).toBe(first);
  });
});
