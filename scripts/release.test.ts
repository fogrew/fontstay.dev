import { describe, expect, it, vi } from 'vitest';
import { assertReleaseBranch, assertVersion, linkFirstRelease, setPackageVersion } from './release';

describe('assertVersion', () => {
  it.each(['0.1.0', '1.2.3', '2.0.0-rc.1'])('accepts %s', (version) => {
    expect(assertVersion(version)).toBe(version);
  });

  it.each([
    undefined,
    '',
    'v1.0.0',
    '1.0',
    '01.0.0',
    '1.0.0 --force',
    '1.0.0-rc..1',
    '1.0.0-01',
    '1.0.0-rc.',
  ])('rejects %s', (version) => {
    expect(() => assertVersion(version)).toThrow(/Usage/);
  });
});

describe('assertReleaseBranch', () => {
  it('accepts matching release and hotfix branches only', () => {
    expect(() => assertReleaseBranch('release/v0.1.0', '0.1.0')).not.toThrow();
    expect(() => assertReleaseBranch('hotfix/v0.1.0', '0.1.0')).not.toThrow();
    expect(() => assertReleaseBranch('hotfix/v0.2.0', '0.1.0')).toThrow();
    expect(() => assertReleaseBranch('develop', '0.1.0')).toThrow(/release\/v0.1.0/);
    expect(() => assertReleaseBranch('release/v0.2.0', '0.1.0')).toThrow();
  });
});

describe('setPackageVersion', () => {
  it('replaces only the version field', () => {
    const source = '{\n  "name": "x",\n  "version": "0.0.0",\n  "scripts": { "v": "1" }\n}\n';
    expect(setPackageVersion(source, '0.1.0')).toBe(
      '{\n  "name": "x",\n  "version": "0.1.0",\n  "scripts": { "v": "1" }\n}\n',
    );
  });

  it('fails without a version field', () => {
    expect(() => setPackageVersion('{}', '0.1.0')).toThrow(/no version/);
  });
});

describe('first site release transition', () => {
  const main = '1dbd21ff3ef2eb4d207942f92c725ca0e27df2fd';
  const develop = '7065392c8046f74e65c46d60ae913ec1c0086971';

  function history(branch = 'release/v1.0.1', production = main) {
    return vi.fn((command: string, ...args: string[]) => {
      if (command === 'branch') return branch;
      if (command === 'rev-parse')
        return args[0] === 'refs/remotes/origin/main' ? production : 'tip';
      return '';
    });
  }

  it('only links the two identical trees on a new release branch and verifies the signature', () => {
    const run = history();
    linkFirstRelease('1.0.1', run);
    expect(run.mock.calls.slice(-4)).toEqual([
      ['merge-base', '--is-ancestor', develop, 'HEAD'],
      ['diff', '--exit-code', main, develop],
      ['merge', '-S', '--no-ff', '-s', 'ours', '-m', expect.any(String), main],
      ['verify-commit', 'HEAD'],
    ]);
  });

  it('stops before merging on protected targets or a different main tip', () => {
    for (const run of [
      history('main'),
      history('develop'),
      history('hotfix/v1.0.1'),
      history(undefined, 'new'),
    ]) {
      expect(() => linkFirstRelease('1.0.1', run)).toThrow();
      expect(run.mock.calls.some(([cmd]) => cmd === 'merge')).toBe(false);
    }
  });
});
