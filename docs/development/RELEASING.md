# Releasing

How a version of `agent-rolecall` gets from `main` to npm and GitHub Releases. Each step has a terminal (CLI) path and a github.com / npmjs.com path; mix them freely.

## How it works

Pushing a `v*` tag runs `.github/workflows/publish.yml`:

1. **`publish` job** (`contents: read`, `id-token: write`):
   - checks that the tag equals `v` + `package.json`'s `version`
   - checks that `CHANGELOG.md` has a `## [X.Y.Z] - <date>` section
   - installs, tests and lints
   - runs `npm stage publish`

   npm trusted publishing (OIDC) authenticates the job, so no npm token is stored, and the package gets a provenance attestation. The version is **staged**: it is not live, and nobody can install it until a maintainer approves it with 2FA.
2. **`release` job** (`contents: write`, after `publish` succeeds) creates a **draft** GitHub release for the tag. Its notes are the version's CHANGELOG section. If a release for the tag already exists (one made on github.com, for example), the job leaves it as is.

A version becomes public only after two manual steps: approve the npm stage, then publish the GitHub draft.

## One-time setup (already done)

- npm trusted publisher on npmjs.com → `agent-rolecall` → Settings → Trusted publishing:
  - GitHub Actions, `devjusty` / `agent-rolecall`, workflow `publish.yml`
  - no environment
  - **`npm publish` not allowed**, so every version must be staged
- A new trusted-publisher entry must complete a successful publish within 2 days, or it expires. If the first CI release comes later than that, delete the entry and add it again just before tagging.
- 2FA on the npm account. Approving a stage always asks for it.

## 1. Prepare the release

Make one change on a branch (for example `release/vX.Y.Z`):

- **Version:** in `package.json` (`"version"`) and in `src/cli.ts` (the `--version` output, `'X.Y.Z\n'`). A test in `test/cli.test.ts` fails when they differ.
- **CHANGELOG.md:**
  - rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD`, then add a new empty `## [Unreleased]` above it
  - update the links at the bottom:

    ```md
    [Unreleased]: https://github.com/devjusty/agent-rolecall/compare/vX.Y.Z...HEAD
    [X.Y.Z]: https://github.com/devjusty/agent-rolecall/compare/vPREVIOUS...vX.Y.Z
    ```

- **Which version:** before 1.0.0, a breaking change (a removed or renamed flag, a changed exit code, a removed or redefined JSON field) needs a minor bump. Anything else is a patch. See "Release status" in `AGENTS.md`.

Check locally:

```sh
npm test && npm run check
npx fallow audit --format json --quiet --gate-marker agent
npm pack --dry-run   # bin/, dist/src/, README.md, CHANGELOG.md, LICENSE, package.json only
```

Merge the branch into `main`:

- **CLI:** `git merge --no-ff release/vX.Y.Z && git push origin main`, or open a PR with `gh pr create` and merge it with `gh pr merge`
- **github.com:** open a pull request and merge it

## 2. Tag the release

Tag the merge commit on `main`. The tag must be `v` + the version exactly.

**CLI:**

```sh
git switch main && git pull
git tag vX.Y.Z
git push origin vX.Y.Z
```

**github.com:**

1. Releases → Draft a new release.
2. Choose a tag → type `vX.Y.Z` → "Create new tag on publish". The target is `main`.
3. Title: `vX.Y.Z`. Paste the version's CHANGELOG section as the notes.
4. Click Publish release. This creates the tag and starts the workflow.

Checked on 2026-12-22: a release made with `gh release create` for a new tag (the API behind this page) started `publish.yml` with a `push` event. That's because the tag is created by your account; tags created by the workflow's own `GITHUB_TOKEN` start no workflows. The click-through on the web page itself has not been run.

On this path the release is public before the npm version is approved, and the workflow's `release` job leaves it as is. Prefer the CLI path if the GitHub release should appear only after npm approval.

Watch the run:

- **CLI:** `gh run watch` (or `gh run list -w Publish`)
- **github.com:** the Actions tab → Publish

## 3. Approve the npm stage

**CLI:**

```sh
npm stage list agent-rolecall          # find the stage ID
npm stage view <stage-id>              # check version and files
npm stage download <stage-id>          # optional: inspect the tarball
npm stage approve <stage-id>           # asks for 2FA (or pass --otp <code>)
```

**npmjs.com:** `agent-rolecall` → Staged Packages tab → review → Approve (2FA).

To discard a bad stage, run `npm stage reject <stage-id>` or click Reject on npmjs.com.

Confirm the release: `npm view agent-rolecall version`, then `npx agent-rolecall@X.Y.Z --version`.

## 4. Publish the GitHub release

**CLI:**

```sh
gh release view vX.Y.Z                         # check the draft's notes
gh release edit vX.Y.Z --draft=false --latest
```

**github.com:** Releases → the `vX.Y.Z` draft → Edit → check "Set as the latest release" → Publish release.

## When something goes wrong

- **Tag doesn't match `package.json`, or the CHANGELOG section is missing:** the `publish` job fails before anything is staged. Delete the tag, fix the problem on `main`, and tag again:

  ```sh
  git tag -d vX.Y.Z && git push origin :refs/tags/vX.Y.Z
  ```

  On github.com, delete the tag under Tags (and any release made from it).
- **Tests or lint fail in CI:** same as above. Nothing was staged.
- **`npm stage publish` fails with an auth or OIDC error:** check the trusted-publisher entry. The repository, the `publish.yml` filename and an empty environment must match exactly, and the entry must not have expired. An `E_STAGE_REQUIRED` error means the workflow ran `npm publish`; it must run `npm stage publish`.
- **`You cannot publish over the previously published versions`:** that version is already on npm. npm versions are immutable, even after `npm unpublish`. Bump to the next patch version and release again.
- **The staged version is wrong:** reject the stage, delete the tag and the draft release, fix, and tag again with the same version. A rejected stage was never published, so the version is still free.
- **A bad version went live:** release a fixed patch version. Mark the bad one with `npm deprecate agent-rolecall@X.Y.Z "<reason>"`. Unpublishing is limited by npm's policy and frees nothing for reuse.
- **The `release` job failed:** npm is unaffected. Create the release by hand:

  ```sh
  awk -v v="X.Y.Z" 'index($0, "## [" v "]") == 1 { f = 1; next } /^## \[/ || /^\[Unreleased\]:/ { f = 0 } f' CHANGELOG.md > notes.md
  gh release create vX.Y.Z --verify-tag --title vX.Y.Z --notes-file notes.md --latest
  ```

## History

- **0.1.0** was published by hand (`npm publish --access public`), because npm lets you add a trusted publisher only to a package that already exists. Its tag's workflow run failed as expected: the version was already on npm. Its GitHub release was created by hand.
