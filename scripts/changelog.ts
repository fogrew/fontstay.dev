import { releaseLinks } from './cli/notes.ts';

export function updateChangelog(
  source: string,
  generated: string,
  current: string,
  version: string | undefined,
  tag: (version: string) => string,
): string {
  const start = source.search(/^## /m);
  const history = source.search(/^## \[\d/m);
  if (start < 0 || !source.startsWith(`## [${current}] - `, history)) {
    throw new Error(`Expected ${current} as the latest release`);
  }
  const heading = version ? `## [${version}] - ` : '## [Unreleased]';
  if (!generated.startsWith(heading) || generated.includes('\n## ')) {
    throw new Error(`Expected git-cliff to generate only ${heading}`);
  }
  const compare = `https://github.com/fogrew/fontstay.dev/compare/${tag(current)}...`;
  const link = version ? `[${version}]: ${compare}${tag(version)}` : `[Unreleased]: ${compare}HEAD`;
  const released = source.slice(history).replace(/^\[Unreleased\]: .*\n/m, '');
  const links = released.search(releaseLinks);
  if (links < 0) throw new Error('Missing release links');
  let section = generated;
  if (version && !section.includes('\n')) {
    section += `\n\n[Full comparison](${compare}${tag(version)})`;
  }
  return `${source.slice(0, start)}${section}\n\n${released.slice(0, links)}${link}\n${released.slice(links)}`;
}
