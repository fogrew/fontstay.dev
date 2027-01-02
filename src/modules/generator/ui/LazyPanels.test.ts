import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./GeneratorApp.tsx', import.meta.url), 'utf8');

function importedNames(path: string): string {
  const imports = [...source.matchAll(/^import\s([^;]*?)\sfrom\s+'([^']+)';/gms)];
  return imports
    .filter((match) => match[2] === path)
    .map((match) => match[1])
    .join(' ');
}

describe('generator initial chunk', () => {
  it('does not import ./ExportPanel statically', () => {
    expect(importedNames('./ExportPanel')).toBe('');
  });

  it.each([
    ['CoverageMap', './CoverageMap'],
    ['FontKitPanel', './FontKitPanel'],
    ['LayoutShiftPanel', '@/modules/layout-shift'],
    ['ImportConfirm', '@/modules/site-import'],
  ])('does not import %s statically', (name, path) => {
    expect(importedNames(path)).not.toMatch(new RegExp(`\\b${name}\\b`));
  });
});
