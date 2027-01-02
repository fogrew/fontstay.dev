import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

function push(...branches: string[]) {
  const input = branches.map((branch) => `HEAD abc refs/heads/${branch} def\n`).join('');
  return spawnSync(process.execPath, ['scripts/guard-push.mjs'], { input }).status;
}

it('allows release and hotfix branches but rejects any push targeting main or develop', () => {
  expect(push('release/v1.0.1', 'hotfix/v1.0.2', 'chore/123-test')).toBe(0);
  expect(push('main')).toBe(1);
  expect(push('release/v1.0.1', 'develop')).toBe(1);
});
