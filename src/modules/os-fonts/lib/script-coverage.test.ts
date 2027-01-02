import { describe, expect, it } from 'vitest';
import { scriptCoverage, scriptCoverageEntries } from './script-coverage';

describe('scriptCoverage', () => {
  it('prefers the entry measured on the given system and falls back to the shared one', () => {
    expect(scriptCoverage('Noto Sans Armenian', 'ios')?.scripts.armenian).toBe(78);
    expect(scriptCoverage('Noto Sans Armenian')?.scripts.armenian).toBe(80);
    expect(scriptCoverage('Noto Sans Armenian', 'windows')?.scripts.armenian).toBe(80);
  });

  it('finds an iOS family by its legacy name', () => {
    expect(scriptCoverage('MuktaMahee Regular', 'ios')?.family).toBe('Mukta Mahee');
    expect(scriptCoverage('MuktaMahee Regular')).toBeUndefined();
  });

  it('keeps iOS entries out of the lookup without a system', () => {
    expect(scriptCoverage('Kohinoor Bangla')).toBeUndefined();
    expect(scriptCoverageEntries.filter((entry) => entry.os === 'ios').length).toBeGreaterThan(20);
  });
});
