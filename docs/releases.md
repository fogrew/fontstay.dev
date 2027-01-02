# Site releases

After setup, an agent can run a site release from its issue through publication. [CLI releases](cli-releases.md) still require the owner to sign and push a separate tag.

## One-time owner setup

1. Under **Settings → General → Pull Requests**, enable **Allow merge commits** and retain **Allow squash merging**. Use the default merge message or a Conventional Commit PR title.
2. Create a private GitHub App with only **Contents → Read and write** beyond mandatory metadata access. Disable webhooks. Install it only on this repository and generate a private key.
3. Create the **release** Actions environment. Limit deployments to the **main branch** with a selected branch rule and no tag rules. Leave required reviewers off for unattended releases. Add environment secrets `RELEASE_APP_ID` (numeric App ID) and `RELEASE_APP_PRIVATE_KEY` (complete PEM). Keep the key out of repository-wide secrets. Review changes to workflows that can use this environment.
4. Manually apply the [rulesets](../.github/rulesets/README.md). Add **Immutable tags** and **Other tag signatures** first. Then update **Release tags** and **Default branch protections** from the corresponding JSON files. Retain **All branches**. Remove obsolete overlapping restrictions when replacing rulesets, especially linear history and squash-only rules.
5. On **Release tags** only, add the installed App to the bypass list with **Always allow**. Re-add it after reimporting that definition. Confirm it has no bypass for immutable tags, other tags or branches.

Both release PRs need merge commits. A linear-history rule on `develop` would prevent the second one. Squash ordinary PRs by convention.

## Prepare a site release

Pause other merges into `develop` until the back-merge lands. Strict checks require each PR head to contain its base. Use the intended version throughout, without a leading `v` in the workflow input. Site versions support `MAJOR.MINOR.PATCH` and optional prerelease identifiers.

```sh
git fetch origin --tags
git switch --no-track -c release/v1.0.1 origin/develop
pnpm install --frozen-lockfile
git merge-base --is-ancestor origin/main HEAD
```

If the ancestry check succeeds, skip directly to stamping. If it fails, stop and investigate unless the following one-time case applies.

### First release after v1.0.0

For the first release only, use `pnpm release 1.0.1 --link-v1` in place of the first command below. The option requires a clean release branch at freshly fetched `origin/develop`, the exact original production tip, the original development squash in history and identical trees for those squashes. It signs and verifies a single merge on the release branch that preserves the development tree. Stop on any failure. If signing times out, wait for an explicit retry request.

### Stamp and push

```sh
pnpm release 1.0.1
git diff -- package.json CHANGELOG.md
pnpm verify
git add package.json CHANGELOG.md
git commit -S -m "chore(release): v1.0.1"
git verify-commit HEAD
git push -u origin release/v1.0.1
```

Review the generated notes before committing. The generator keeps released sections intact and runs git-cliff over changes since the current site tag. For 1.0.0 it starts at the equivalent development squash. A release with no user-facing entries links to the comparison. `pnpm changelog` previews Unreleased. Wait for the previous tag before refreshing.

Push the complete branch once. The required-check exception applies only to creation. Protected branches require a PR for subsequent updates.

## Merge in order

1. Open a PR from `release/v1.0.1` to `main` titled `chore(release): v1.0.1`. Reference the issue. Verify the diff, required checks, resolved conversations and current base. Merge with `gh pr merge <number> --merge --match-head-commit <reviewed-sha>`.
2. Fetch both branches. Confirm `git merge-base --is-ancestor origin/develop origin/main` succeeds. Open a separate PR from `main` into `develop` titled `chore(release): merge v1.0.1 back into develop` with `Closes #<issue>`. Repeat the checks and merge with the same method. Never delete `main`.
3. Fetch again and verify `git merge-base --is-ancestor origin/main origin/develop`. Confirm the production tip is still the reviewed merge commit. Cloudflare deploys from `main` independently.

For a hotfix start `hotfix/v<version>` from `origin/main`. If development has advanced, strict checks prevent a direct back-merge. In that case prepare a signed integration merge of production into a fresh issue branch based on `develop`, resolve conflicts there and use a merge-commit PR into `develop`. This also recovers a release interrupted by another merge. Never bring unreleased work into production to satisfy the check.

## Tag and verify

In **Actions → Tag site release → Run workflow**, select **main** and enter the version, or run the equivalent command.

```sh
gh workflow run release.yml --ref main -f version=1.0.1
```

The workflow checks the dispatch SHA against freshly fetched `origin/main`, validates the root package version and one non-empty changelog section, and rejects an existing tag. It pushes one annotated, unsigned tag using an installation token. [GitHub App pushes trigger workflows](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow), so `release-site.yml` creates the GitHub Release from the tagged changelog. Both workflows must be present on `main` before dispatch.

Check both Actions runs, the peeled tag commit against the recorded production SHA, the published notes and the deployment.

```sh
git fetch origin --tags
git rev-parse 'refs/tags/v1.0.1^{commit}'
gh release view v1.0.1
```

If the tag is missing, fix the failure and dispatch again only while the intended commit is still current. For an existing tag reachable from `origin/main`, retry publication alone with `gh workflow run release-site.yml --ref develop -f tag=v1.0.1`. Existing releases are left untouched. Never move or delete tags.
