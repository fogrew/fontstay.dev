import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFontParse } from '@/modules/font-metrics';
import { measureShapedScripts } from './calibration';

const bytes = readFileSync(
  new URL('../../../../tests/fixtures/fonts/Mada-VF.ttf', import.meta.url),
);
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

describe('measureShapedScripts', () => {
  it('shapes the Arabic of a Latin-primary fit, narrower than the isolated advances', async () => {
    const metrics = (await loadFontParse()).parseFontBuffer(buffer as ArrayBuffer);
    const found = await measureShapedScripts(bytes, metrics, 'en');
    expect(found.arabic).toBeGreaterThan(0);
    expect(found.arabic).toBeLessThan(0.95);
  });

  it('leaves the primary script to the primary fit', async () => {
    const metrics = (await loadFontParse()).parseFontBuffer(buffer as ArrayBuffer);
    expect(await measureShapedScripts(bytes, metrics, 'ar')).toEqual({});
  });
});
