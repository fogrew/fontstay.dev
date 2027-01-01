# CLI releases

For each release, bump only the version in `packages/fontstay/package.json` through an issue branch and PR to `develop`. Use a new SemVer version. The site's `pnpm release` command and `v*` tags are independent.

## First publish (owner only)

After the first version PR merges, use a clean checkout of the merged commit with the Node version in `.node-version` and npm 11.5.1 or newer. From the repository root, run:

```sh
pnpm install --frozen-lockfile
pnpm test packages/fontstay
pnpm cli:build
cd packages/fontstay
npm login --registry=https://registry.npmjs.org/
npm whoami --registry=https://registry.npmjs.org/
npm pack --dry-run
```

Confirm the owner account and inspect the file list. Expect only `dist/`, `index.d.ts`, `README.md`, `LICENSE` and `package.json`. Run `npm publish --access public --registry=https://registry.npmjs.org/` in that directory and complete the npm authentication prompt. Skip the CI tag for this version because npm versions cannot be published twice.

1. In GitHub **Settings → Environments**, create `npm`. Restrict deployments to tags matching `cli-v*` and add a required reviewer if desired.
2. On npmjs.com open **fontstay → Settings → Trusted Publisher → GitHub Actions**. Set organization or user to `fogrew`, repository to `fontstay.dev`, workflow filename to `publish-cli.yml`, and environment to `npm`. Allow direct `npm publish` and save. [Trusted publishing](https://docs.npmjs.com/trusted-publishers/) uses OIDC without an npm token secret.

## Subsequent releases

After the version PR merges, check out its merged commit on `develop` or `main`. From the repository root the owner signs, verifies and pushes just the CLI tag:

```sh
tag="cli-v$(node -p "require('./packages/fontstay/package.json').version")"
git tag -s "$tag" -m "$tag" && git tag -v "$tag" && git push origin "refs/tags/$tag"
```

Approve the `npm` deployment if required. Check the **Publish CLI** run and the version and provenance on npm.
