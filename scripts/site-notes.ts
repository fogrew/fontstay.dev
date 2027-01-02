import { git, releaseNotes } from './cli/notes.ts';
import { assertVersion } from './release.ts';

export function siteNotes(tag: string, run = git): string {
  if (!tag.startsWith('v')) throw new Error('Invalid site tag');
  const version = assertVersion(tag.slice(1));
  const commit = run('rev-parse', '--verify', `refs/tags/${tag}^{commit}`);
  run('merge-base', '--is-ancestor', commit, 'refs/remotes/origin/main');
  return releaseNotes(run('show', `${commit}:CHANGELOG.md`), version);
}

if (import.meta.main) process.stdout.write(siteNotes(process.argv[2] ?? ''));
