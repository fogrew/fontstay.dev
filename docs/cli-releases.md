# CLI releases

For site tags, see the [site release procedure](../AGENTS.md#changelog--keep-a-changelog--conventional-changelog). After the owner pushes a signed site tag, CI creates the GitHub Release from the root changelog.

The [package changelog](../packages/fontstay/CHANGELOG.md) supplies the npm tarball and GitHub Release notes. The CLI uses stable `MAJOR.MINOR.PATCH` versions in `packages/fontstay/package.json` and signed `cli-v<version>` tags. The site's `pnpm release`, root changelog and `v*` tags are independent.

## Prepare a release PR

Start with a clean checkout and an issue in the Backlog. Substitute the issue number and next version in these examples. Run from the repository root with the Node version in `.node-version`.

```powershell
git fetch origin --tags
git switch --no-track -c chore/123-release-cli origin/develop
pnpm install --frozen-lockfile
pnpm cli:release 1.0.2
```

The command requires a clean issue chore branch. It bumps only the CLI package and stamps the changelog with git-cliff's temporary version label. It creates no Git tag. Review the notes, including any changes in shared engine code outside the CLI paths. When no qualifying commits exist, the section links to the full comparison. Add any necessary details before committing.

To preview changes between releases, run `pnpm cli:changelog`. Both commands replace the Unreleased section from commits after the current package tag using [cliff.cli.toml](../cliff.cli.toml). They preserve released sections, including the hand-written 1.0.0 and 1.0.1 entries. Commit or discard preview edits before preparing a release. Wait for the new tag before refreshing again.

```powershell
pnpm verify
pnpm cli:build
npm pack --dry-run --ignore-scripts ./packages/fontstay
```

Expect only `dist/`, `index.d.ts`, `README.md`, `CHANGELOG.md`, `LICENSE` and `package.json`. Sign the commit, verify its signature and open a PR to `develop` with the issue reference. Merge after checks pass.

## Sign and publish (owner only)

After the PR merges, run the following from the repository root.

```powershell
pnpm cli:tag
```

The helper fetches `origin/develop` and reads the package version and matching notes at that exact commit, regardless of the checked-out branch. It refuses existing local or remote tags, signs the fetched commit and verifies the signature. Check the printed commit and run the printed push command to push just that tag. Tags cannot be moved or deleted. To sign, verify and push in one operation, use `pnpm cli:tag --push` instead.

The [Publish CLI workflow](https://github.com/fogrew/fontstay.dev/actions/workflows/publish-cli.yml) checks ancestry and version, tests and builds the package, then publishes to npm with provenance. Approve the `npm` deployment if required. After npm succeeds, the release job creates the GitHub Release from the tagged changelog section. Check the version and provenance on npm and the notes on GitHub.

## Backfill or retry a GitHub Release (owner only)

In **Actions → Publish CLI → Run workflow**, select **develop**, enter the existing tag in **tag** and run the workflow. For the first CI release, use the following equivalent command.

```powershell
gh workflow run publish-cli.yml --ref develop -f tag=cli-v1.0.1
```

Manual runs skip npm entirely. Use them after confirming npm publication if only the GitHub Release failed. The tag must match the package version and point to a commit on `develop` or `main`. Existing releases are left untouched. Only `cli-v1.0.1` reads its notes from `origin/develop` because that tag predates the changelog. Version 1.0.0 was published manually and has no tag.

## Trusted publishing configuration

The GitHub `npm` environment restricts deployments to `cli-v*` tags. The npm [trusted publisher](https://docs.npmjs.com/trusted-publishers/) uses GitHub Actions OIDC for `fogrew/fontstay.dev`, workflow `publish-cli.yml`, environment `npm`, with direct publishing enabled. No npm token secret is required.
