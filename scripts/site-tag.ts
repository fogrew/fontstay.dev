import { readFileSync } from 'node:fs';
import { git, releaseNotes } from './cli/notes.ts';
import { assertVersion } from './release.ts';

export function siteTag(input: string | undefined, manifest: string, changelog: string): string {
  const version = assertVersion(input);
  if (JSON.parse(manifest).version !== version)
    throw new Error('Version differs from package.json');
  releaseNotes(changelog, version);
  return `v${version}`;
}

if (import.meta.main) {
  const tag = siteTag(
    process.argv[2],
    readFileSync('package.json', 'utf8'),
    readFileSync('CHANGELOG.md', 'utf8'),
  );
  if (git('tag', '--list', tag)) throw new Error(`Tag ${tag} already exists`);
  process.stdout.write(tag);
}
