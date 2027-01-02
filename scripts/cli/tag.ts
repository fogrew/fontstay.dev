import { execFileSync } from 'node:child_process';
import { changelog, checkedTag, git, manifest } from './notes.ts';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--push')) {
  throw new Error('Usage: pnpm cli:tag [--push]');
}

git('fetch', 'origin', 'refs/heads/develop:refs/remotes/origin/develop');
const commit = git('rev-parse', '--verify', 'refs/remotes/origin/develop');
const tag = checkedTag(git('show', `${commit}:${manifest}`), git('show', `${commit}:${changelog}`));
const ref = `refs/tags/${tag}`;
if (git('tag', '--list', tag) || git('ls-remote', '--refs', 'origin', ref)) {
  throw new Error(`${tag} already exists`);
}

console.log(`Signing ${tag} at origin/develop (${commit})`);
execFileSync('git', ['tag', '-s', tag, '-m', tag, commit], { stdio: 'inherit' });
execFileSync('git', ['tag', '-v', tag], { stdio: 'inherit' });
const push = ['push', '--no-follow-tags', 'origin', ref];
console.log(`git ${push.join(' ')}`);
if (args[0] === '--push') execFileSync('git', push, { stdio: 'inherit' });
