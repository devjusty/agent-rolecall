# Managed Node Package Sources Design

## Intent

Recognize cataloged npm tools installed through Volta and mise without running either manager. This closes the managed Node package-source gap while preserving the scanner's read-only, offline behavior.

## Approaches

1. Run read-only manager commands to enumerate tools. This gives managers control over their layouts but adds subprocess behavior to a filesystem-only adapter.
2. Read package metadata from documented Volta and mise install roots. This reuses the current managed source, keeps scanning offline, and is selected.
3. Detect only Volta/mise executables. This does not report the managed Node packages called for by the roadmap.

## Scope and behavior

- Extend `managedAdapter` in `src/sources/managed.ts`; keep all reads behind `context.fs`.
- Recognize only package names already curated for npm in `src/catalog.ts`.
- Report matching tools with `installed: true`, `footprint: false`, package evidence, package version when valid, and `installSources` set to `volta` or `mise`.
- For Volta, use `VOLTA_HOME` when set; otherwise use documented defaults (`~/.volta` on Unix and `%LOCALAPPDATA%/Volta` on Windows). Read package manifests only from `tools/image/packages/<catalog-package>/package.json`.
- For mise, honor `MISE_INSTALLS_DIR`; otherwise derive its documented data directory from `MISE_DATA_DIR` or the platform/XDG defaults, then append `installs`. Inspect only the documented legacy npm backend installs and their package manifests.
- Do not execute Volta, mise, npm, or package binaries. Do not access the network or follow symlinks.
- Do not infer installed state from manager configuration alone. Do not add Corepack detection in this change.
- Defer mise's experimental identity layout until its package mapping can be detected without guessing or following links.

## Tests and documentation

- Add fixture tests for Volta default and overridden homes, mise default and overridden install roots, recognized and unknown packages, versions, duplicate evidence, malformed/unreadable metadata, and symlink exclusion.
- Keep `managedAdapter` package classification aligned with existing npm catalog entries; preserve existing nvm, fnm, and pnpm behavior.
- Update `docs/ROADMAP.md` to mark supported Volta/mise layouts complete and record Corepack and mise identity-layout coverage as deferred.
- Update the README's managed-source explanation to describe the Volta/mise filesystem coverage and its limits.

## Sources

- Volta home and shim layout: https://docs.volta.sh/advanced/installers
- Volta package-image and package-manifest layout: https://github.com/volta-cli/volta/blob/main/crates/volta-core/src/tool/package/mod.rs and https://github.com/volta-cli/volta/blob/main/tests/acceptance/support/sandbox.rs
- mise data/install directories: https://mise.jdx.dev/directories/
- mise npm backend install behavior and package metadata: https://mise.jdx.dev/dev-tools/backends/npm.html and https://github.com/jdx/mise/blob/main/src/backend/npm.rs
