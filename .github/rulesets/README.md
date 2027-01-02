# Rulesets

The owner applies these definitions manually under **Settings → Rules → Rulesets**. See [site release setup](../../docs/releases.md#one-time-owner-setup) for the import order. Update existing rulesets in place where possible. Overlapping rulesets combine restrictions.

| File                    | Target                                                     | Protection                                                                                                          |
| ----------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `default-branches.json` | Default branch, `develop`, `main`, `release/*`, `hotfix/*` | PRs, resolved threads, verified commits, no force push or deletion, strict required checks, CodeQL and code quality |
| `all-branches.json`     | Every branch                                               | Verified commits                                                                                                    |
| `immutable-tags.json`   | Every tag                                                  | No updates, force pushes or deletion, including by the App                                                          |
| `other-tags.json`       | All tags outside `v[0-9]*`, including `cli-v*`             | Required signatures, no bypass                                                                                      |
| `tags.json`             | Site tags matching `v[0-9]*`                               | Restricted creation and required signatures, with only the release App on the bypass list                           |

Required checks (`pnpm verify` and `commitlint`) apply to updates. The creation exception lets an agent push a prepared release or hotfix branch before its PR exists. Further updates require PRs. The optional `e2e` job remains load-sensitive.

Rulesets select the target branch. Both ordinary PRs and the release back-merge target `develop`, so a separate linear, squash-only rule there would block `main` → `develop`. Both merge methods are enabled. Squash ordinary work and use merge commits for both release PRs. CI checks the branch name and title, accepts the repository's own `main` only for the back-merge, and lints commit ranges on PRs into `develop`. PRs into `main` can include the entire historical development range.

The [ruleset API](https://docs.github.com/en/rest/repos/rules) requires a numeric App ID for an `Integration` actor. The JSON leaves the list empty. After every import of **Release tags**, add the installed App with **Always allow** (`bypass_mode: always`). Until then site tag creation is blocked. Never give it bypass on other rulesets. A ruleset bypass covers every rule in that ruleset, which is why immutability is separate. GitHub's signature rule concerns verified commits. The CLI procedure also explicitly signs and verifies tag objects.
