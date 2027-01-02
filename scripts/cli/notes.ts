import { execFileSync } from 'node:child_process';

export const manifest = 'packages/fontstay/package.json';
export const changelog = 'packages/fontstay/CHANGELOG.md';

export const releaseLinks = /^\[(?:Unreleased|\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]: /m;

export function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

export function cliTag(version: string): string {
  if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error('Expected a CLI version in MAJOR.MINOR.PATCH form');
  }
  return `cli-v${version}`;
}

export function releaseNotes(source: string, version: string): string {
  const sections = source
    .split(/^## /m)
    .slice(1)
    .filter((section) => section.startsWith(`[${version}] - `));
  const notes = sections[0]?.split(releaseLinks)[0]?.split('\n').slice(1).join('\n').trim();
  if (sections.length !== 1 || !notes)
    throw new Error(`Expected one non-empty section for ${version}`);
  return notes;
}

export function checkedTag(packageJson: string, source: string): string {
  const { version } = JSON.parse(packageJson);
  const tag = cliTag(version);
  releaseNotes(source, version);
  return tag;
}

export function notesForTag(tag: string, run = git): string {
  const version = tag.slice('cli-v'.length);
  if (tag !== cliTag(version)) throw new Error('Invalid CLI tag');
  const ref = `refs/tags/${tag}`;
  const commit = run('rev-parse', '--verify', `${ref}^{commit}`);
  const branches = run(
    'branch',
    '-r',
    '--contains',
    commit,
    '--list',
    'origin/develop',
    'origin/main',
  );
  if (!branches) throw new Error('The tagged commit must be on develop or main');
  if (JSON.parse(run('show', `${commit}:${manifest}`)).version !== version) {
    throw new Error('Tag does not match the CLI package version');
  }
  // The first CI tag predates the package changelog.
  const source = tag === 'cli-v1.0.1' ? 'refs/remotes/origin/develop' : commit;
  return releaseNotes(run('show', `${source}:${changelog}`), version);
}

if (import.meta.main) process.stdout.write(notesForTag(process.argv[2] ?? ''));
