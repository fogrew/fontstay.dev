import { expect, it } from 'vitest';
import { updateChangelog } from './changelog.ts';
import { siteTag } from './site-tag.ts';

const manifest = '{"version":"1.0.1"}';
const notes = '## [1.0.1] - 2027-01-03\n\nNotes\n';

it('requires a bare site version matching the manifest and exactly one non-empty section', () => {
  expect(siteTag('1.0.1', manifest, notes)).toBe('v1.0.1');
  for (const input of ['v1.0.1', '1.0.1\nTAG=x', '1.0.1;exit', '1.0.1^', '1.0.1-rc.01']) {
    expect(() => siteTag(input, manifest, notes)).toThrow(/Usage/);
  }
  expect(() => siteTag('1.0.0', manifest, notes)).toThrow(/package.json/);
  for (const source of ['', notes + notes, '## [1.0.1] - 2027-01-03\n[1.0.1]: link']) {
    expect(() => siteTag('1.0.1', manifest, source)).toThrow(/section/);
  }
});

it('preserves the first site release and links the comparison for a CI-only release', () => {
  const history = '## [1.0.0] - 2027-01-02\n\nOriginal notes\n\n';
  const source = `# Changelog\n\n${history}[1.0.0]: link\n`;
  const tag = (v: string) => `v${v}`;
  const preview = updateChangelog(source, '## [Unreleased]', '1.0.0', undefined, tag);
  const updated = updateChangelog(preview, '## [1.0.1] - 2027-01-03', '1.0.0', '1.0.1', tag);
  expect(updated).toContain(history);
  expect(updated).not.toContain('Unreleased');
  expect(updated).toContain('/compare/v1.0.0...v1.0.1');
  expect(siteTag('1.0.1', manifest, updated)).toBe('v1.0.1');
});
