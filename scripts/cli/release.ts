import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setPackageVersion } from '../release.ts';
import {
  changelog,
  checkedTag,
  cliTag,
  git,
  manifest,
  releaseLinks,
  releaseNotes,
} from './notes.ts';

export function assertRelease(branch: string, current: string, version: string): void {
  if (!/^chore\/\d+-[a-z0-9]+(-[a-z0-9]+)*$/.test(branch)) {
    throw new Error('Prepare the CLI release on a chore/<issue>-<description> branch');
  }
  cliTag(version);
  if (version.localeCompare(current, 'en', { numeric: true }) <= 0) {
    throw new Error(`CLI version must be newer than ${current}`);
  }
}

export function updateChangelog(
  source: string,
  generated: string,
  current: string,
  version?: string,
): string {
  const start = source.search(/^## /m);
  const history = source.search(/^## \[\d/m);
  if (start < 0 || !source.startsWith(`## [${current}] - `, history)) {
    throw new Error(`Expected ${current} as the latest CLI release`);
  }
  const heading = version ? `## [${version}] - ` : '## [Unreleased]';
  if (!generated.startsWith(heading) || generated.includes('\n## ')) {
    throw new Error(`Expected git-cliff to generate only ${heading}`);
  }
  const compare = `https://github.com/fogrew/fontstay.dev/compare/${cliTag(current)}...`;
  const link = version
    ? `[${version}]: ${compare}${cliTag(version)}`
    : `[Unreleased]: ${compare}HEAD`;
  const released = source.slice(history).replace(/^\[Unreleased\]: .*\n/m, '');
  const links = released.search(releaseLinks);
  if (links < 0) throw new Error('Missing CLI release links');
  let section = generated;
  if (version && !section.includes('\n')) {
    section += `\n\n[Full comparison](${compare}${cliTag(version)})`;
  }
  return `${source.slice(0, start)}${section}\n\n${released.slice(0, links)}${link}\n${released.slice(links)}`;
}

if (import.meta.main) {
  const [command, version, ...extra] = process.argv.slice(2);
  if (
    extra.length ||
    !((command === 'changelog' && !version) || (command === 'release' && version))
  ) {
    throw new Error('Usage: pnpm cli:changelog or pnpm cli:release <semver>');
  }
  const packageJson = readFileSync(manifest, 'utf8');
  const current = JSON.parse(packageJson).version;
  const source = readFileSync(changelog, 'utf8');
  const previous = checkedTag(packageJson, source);
  if (version) {
    assertRelease(git('branch', '--show-current'), current, version);
    if (git('status', '--porcelain')) throw new Error('Working tree must be clean');
    if (git('tag', '--list', cliTag(version))) throw new Error('CLI tag already exists');
  }

  git('merge-base', '--is-ancestor', `refs/tags/${previous}`, 'HEAD');
  const cliff = fileURLToPath(import.meta.resolve('git-cliff/cli'));
  const args = [cliff, '--config', 'cliff.cli.toml'];
  if (version) args.push('--tag', cliTag(version));
  const generated = execFileSync(process.execPath, [...args, `refs/tags/${previous}..HEAD`], {
    encoding: 'utf8',
  });
  const updated = updateChangelog(source, generated.trim(), current, version);
  if (version) releaseNotes(updated, version);
  writeFileSync(changelog, updated);
  if (version) writeFileSync(manifest, setPackageVersion(packageJson, version));
  console.log(`Review ${changelog} before committing.`);
}
