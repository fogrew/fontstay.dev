import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { updateChangelog } from './changelog.ts';
import { git, releaseNotes } from './cli/notes.ts';

const firstDevelop = '7065392c8046f74e65c46d60ae913ec1c0086971';
const firstMain = '1dbd21ff3ef2eb4d207942f92c725ca0e27df2fd';

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export function assertVersion(version: string | undefined): string {
  const match = version && SEMVER.exec(version);
  if (!version || !match || match[4]?.split('.').some((id) => /^0\d+$/.test(id))) {
    throw new Error('Usage: pnpm release <semver>, for example: pnpm release 0.1.0');
  }
  return version;
}

export function assertReleaseBranch(branch: string, version: string): void {
  if (branch !== `release/v${version}` && branch !== `hotfix/v${version}`) {
    throw new Error(
      `Run the release on branch release/v${version} or hotfix/v${version}, not ${branch}`,
    );
  }
}

export function setPackageVersion(packageJson: string, version: string): string {
  const pattern = /("version":\s*")[^"]*(")/;
  if (!pattern.test(packageJson)) throw new Error('package.json has no version field');
  return packageJson.replace(pattern, `$1${version}$2`);
}

function tag(version: string): string {
  return `v${version}`;
}

export function linkFirstRelease(version: string, run = git): void {
  if (
    run('branch', '--show-current') !== `release/v${assertVersion(version)}` ||
    run('status', '--porcelain')
  ) {
    throw new Error('Expected a clean release branch');
  }
  run('fetch', 'origin', 'main', 'develop');
  if (
    run('rev-parse', 'refs/remotes/origin/main') !== firstMain ||
    run('rev-parse', 'HEAD') !== run('rev-parse', 'refs/remotes/origin/develop')
  ) {
    throw new Error('Expected the original main tip and a fresh release branch from develop');
  }
  run('merge-base', '--is-ancestor', firstDevelop, 'HEAD');
  run('diff', '--exit-code', firstMain, firstDevelop);
  run(
    'merge',
    '-S',
    '--no-ff',
    '-s',
    'ours',
    '-m',
    'chore(release): connect the v1.0.0 histories',
    firstMain,
  );
  run('verify-commit', 'HEAD');
}

export function siteChangelog(source: string, current: string, version?: string): string {
  // The v1.0.0 tag points to a separate squash without the original develop history.
  const base = current === '1.0.0' ? firstDevelop : `refs/tags/${tag(current)}`;
  git('merge-base', '--is-ancestor', base, 'HEAD');
  const args = [fileURLToPath(import.meta.resolve('git-cliff/cli')), '--strip', 'all'];
  if (current === '1.0.0') args.push('--ignore-tags', '^v1\\.0\\.0$');
  if (version) args.push('--tag', tag(version));
  const generated = execFileSync(process.execPath, [...args, `${base}..HEAD`], {
    encoding: 'utf8',
  });
  return updateChangelog(source, generated.trim(), current, version, tag);
}

if (import.meta.main) {
  const [input, option, ...extra] = process.argv.slice(2);
  if (
    extra.length ||
    (option !== undefined && (option !== '--link-v1' || input === '--changelog'))
  ) {
    throw new Error('Usage: pnpm release <semver> [--link-v1]');
  }
  const version = input === '--changelog' ? undefined : assertVersion(input);
  const pkg = readFileSync('package.json', 'utf8');
  const current = assertVersion(JSON.parse(pkg).version);
  if (version) {
    assertReleaseBranch(git('branch', '--show-current'), version);
    if (git('status', '--porcelain')) throw new Error('Working tree must be clean');
    if (version === current || git('tag', '--list', tag(version)))
      throw new Error('Version already exists');
    if (option === '--link-v1') linkFirstRelease(version);
  }

  const updated = siteChangelog(readFileSync('CHANGELOG.md', 'utf8'), current, version);
  if (version) releaseNotes(updated, version);
  writeFileSync('CHANGELOG.md', updated);
  if (version) {
    writeFileSync('package.json', setPackageVersion(pkg, version));
    console.log(`Review CHANGELOG.md and sign chore(release): v${version}.`);
    console.log('Use merge commits for the PR to main and then main to develop.');
    console.log(`gh workflow run release.yml --ref main -f version=${version}`);
  }
}
