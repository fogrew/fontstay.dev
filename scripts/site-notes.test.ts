import { expect, it, vi } from 'vitest';
import { siteNotes } from './site-notes.ts';

it('reads only the requested section from the tagged site changelog', () => {
  const run = vi
    .fn()
    .mockReturnValueOnce('abc')
    .mockReturnValueOnce('')
    .mockReturnValueOnce(
      '## [Unreleased]\nNext\n## [1.0.0] - 2027-01-02\nNotes\n[1.0.0]: https://example.com',
    );
  expect(siteNotes('v1.0.0', run)).toBe('Notes');
  expect(run.mock.calls).toEqual([
    ['rev-parse', '--verify', 'refs/tags/v1.0.0^{commit}'],
    ['merge-base', '--is-ancestor', 'abc', 'refs/remotes/origin/main'],
    ['show', 'abc:CHANGELOG.md'],
  ]);
});

it('rejects non-site tags and revision expressions before calling git', () => {
  const run = vi.fn();
  for (const tag of ['cli-v1.0.0', '1.0.0', 'v1.0.0^', 'v1.0.0; exit']) {
    expect(() => siteNotes(tag, run)).toThrow();
  }
  expect(run).not.toHaveBeenCalled();
});

it('omits changelog links for site prereleases', () => {
  const source = '## [1.0.0-rc.1] - 2027-01-02\nNotes\n[1.0.0-rc.1]: https://example.com';
  expect(siteNotes('v1.0.0-rc.1', () => source)).toBe('Notes');
});

it('rejects a missing version section', () => {
  expect(() => siteNotes('v1.0.0', () => '## [Unreleased]')).toThrow(/section/);
});
