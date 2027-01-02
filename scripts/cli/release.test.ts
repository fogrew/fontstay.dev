import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { changelog, checkedTag, manifest, notesForTag, releaseNotes } from './notes.ts';
import { assertRelease, updateChangelog } from './release.ts';

const history = `## [1.0.1] - 2027-01-02

### Changed

- First CI publish.

## [1.0.0] - 2027-01-02

### Added

- Initial release.

[1.0.1]: https://example.com/1
[1.0.0]: https://example.com/0
`;
const source = `# Changelog\n\n## [Unreleased]\n\nStale notes\n\n${history}`;

describe('CLI release preparation', () => {
  it('requires a new version on an issue chore branch', () => {
    expect(() => assertRelease('chore/42-release-cli', '1.0.9', '1.0.10')).not.toThrow();
    for (const branch of ['develop', '', 'release/v2.0.0', 'chore/cli']) {
      expect(() => assertRelease(branch, '1.0.1', '2.0.0')).toThrow(/chore/);
    }
    for (const version of ['1.0.1', '0.9.9', '1.0.02', 'v1.0.2', '1.0', '1.0.2 --force']) {
      expect(() => assertRelease('chore/42-cli', '1.0.1', version)).toThrow();
    }
  });

  it('refreshes only Unreleased and preserves all previous sections on each stamp', () => {
    const changes = '### Fixed\n\n- A bug';
    const refresh = (log: string) => updateChangelog(log, `## [Unreleased]\n\n${changes}`, '1.0.1');
    const refreshed = refresh(source);
    expect(refresh(refreshed)).toBe(refreshed);
    expect(refreshed).not.toContain('Stale');
    expect(refreshed).toContain('/compare/cli-v1.0.1...HEAD');
    const stamped = updateChangelog(
      refreshed,
      `## [1.0.2] - 2027-01-03\n\n${changes}`,
      '1.0.1',
      '1.0.2',
    );
    expect(stamped).not.toContain('Unreleased');
    expect(stamped).toContain('/compare/cli-v1.0.1...cli-v1.0.2');
    expect(releaseNotes(stamped, '1.0.2')).toBe(changes);
    const next = updateChangelog(stamped, '## [Unreleased]', '1.0.2');
    expect(next).toContain('/compare/cli-v1.0.2...HEAD');
    expect(next).toContain(history.split('[1.0.1]:')[0]);
    expect(next.endsWith(history.slice(history.indexOf('[1.0.1]:')))).toBe(true);
    expect(releaseNotes(next, '1.0.0')).toBe('### Added\n\n- Initial release.');
  });

  it('links the comparison for a release with no user-facing commits', () => {
    const stamped = updateChangelog(source, '## [1.0.2] - 2027-01-03', '1.0.1', '1.0.2');
    expect(releaseNotes(stamped, '1.0.2')).toContain('cli-v1.0.1...cli-v1.0.2');
  });

  it('rejects unexpected history or multiple generated sections', () => {
    expect(() => updateChangelog(source, '## [Unreleased]', '1.0.0')).toThrow();
    expect(() => updateChangelog(source, `## [Unreleased]\n${history}`, '1.0.1')).toThrow();
  });
});

describe('CLI tag and release notes', () => {
  it('requires notes for the actual package version and ships them in the tarball', () => {
    const json = readFileSync(manifest, 'utf8');
    const pkg = JSON.parse(json);
    expect(checkedTag(json, readFileSync(changelog, 'utf8'))).toBe(`cli-v${pkg.version}`);
    expect(pkg.files).toContain('CHANGELOG.md');
  });

  it('rejects missing, duplicate or empty sections', () => {
    const json = '{"version":"1.0.1"}';
    expect(checkedTag(json, source)).toBe('cli-v1.0.1');
    for (const invalid of [
      '## [1.0.10] - 2027-01-02\nOther',
      history + history,
      '## [1.0.1] - 2027-01-02\n\n[1.0.1]: link',
    ]) {
      expect(() => checkedTag(json, invalid)).toThrow(/section/);
    }
  });

  it.each(['', 'v1.0.1', 'cli-v1.0', 'cli-v1.0.1;exit', 'cli-v1.0.1\n', 'cli-v1.0.1^{tree}'])(
    'rejects %j before invoking git',
    (tag) => {
      const run = vi.fn();
      expect(() => notesForTag(tag, run)).toThrow();
      expect(run).not.toHaveBeenCalled();
    },
  );

  it('preserves Markdown references and following paragraphs before the version links', () => {
    const notes = 'See [guide].\n\n[guide]: https://example.com/guide\n\nMore notes.';
    const log = history.replace('### Added\n\n- Initial release.', notes);
    expect(releaseNotes(log, '1.0.0')).toBe(notes);
    expect(releaseNotes(updateChangelog(log, '## [Unreleased]', '1.0.1'), '1.0.0')).toBe(notes);
  });

  it('reads only the historical backfill from develop', () => {
    const run = vi
      .fn()
      .mockReturnValueOnce('abc')
      .mockReturnValueOnce('origin/develop')
      .mockReturnValueOnce('{"version":"1.0.1"}')
      .mockReturnValueOnce(history);
    expect(notesForTag('cli-v1.0.1', run)).toBe('### Changed\n\n- First CI publish.');
    expect(run).toHaveBeenLastCalledWith('show', `refs/remotes/origin/develop:${changelog}`);
  });

  it('keeps shell syntax in tagged notes as literal text', () => {
    const notes = '### Added\n\n- $(echo text) $HOME "quotes"';
    const run = vi
      .fn()
      .mockReturnValueOnce('abc')
      .mockReturnValueOnce('origin/main')
      .mockReturnValueOnce('{"version":"1.0.2"}')
      .mockReturnValueOnce(`## [1.0.2] - 2027-01-03\n\n${notes}\n\n${history}`);
    expect(notesForTag('cli-v1.0.2', run)).toBe(notes);
    expect(run).toHaveBeenCalledWith('rev-parse', '--verify', 'refs/tags/cli-v1.0.2^{commit}');
    expect(run).toHaveBeenLastCalledWith('show', `abc:${changelog}`);
  });

  it('rejects unreachable commits and mismatched versions', () => {
    const run = vi.fn().mockReturnValueOnce('abc').mockReturnValueOnce('');
    expect(() => notesForTag('cli-v1.0.2', run)).toThrow(/develop/);
    run
      .mockReturnValueOnce('abc')
      .mockReturnValueOnce('origin/main')
      .mockReturnValueOnce('{"version":"1.0.1"}');
    expect(() => notesForTag('cli-v1.0.2', run)).toThrow(/version/);
  });
});
