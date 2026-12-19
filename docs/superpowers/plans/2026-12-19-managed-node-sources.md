# Managed Node Sources Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Report cataloged npm tools installed by Volta or mise using filesystem evidence only.

**Architecture:** Extend the existing `managedAdapter` to read package manifests from Volta package images and mise's standard npm backend install layout. Reuse npm catalog classification while reporting `volta` or `mise` as the install source; preserve the adapter's no-execution, read-only behavior.

**Tech Stack:** TypeScript, Node.js 22+, `node:test`, existing `ReadonlyFs`, catalog, and managed adapter.

**Spec:** `docs/superpowers/specs/2026-12-19-managed-node-sources-design.md`

## Global Constraints

- Read files only through `context.fs`; never execute manager or package binaries.
- Do not access the network or follow symlinks.
- Recognize only npm package names already listed in `src/catalog.ts`.
- Preserve existing nvm, fnm, and pnpm detection.
- Do not add Corepack or mise's experimental identity layout.
- Keep `schemaVersion: 1`.
- Read no more than `MAX_VERSIONS` (64) directories for each mise package.

## Review Focus

- `VOLTA_HOME` and `MISE_INSTALLS_DIR` overrides must replace their defaults; test both overrides.
- Windows Volta and mise roots must use `%LOCALAPPDATA%` unless an explicit override is set; test platform defaults and override precedence.
- `MISE_DATA_DIR` must take precedence over `XDG_DATA_HOME`; test both data-root choices.
- On Windows, `XDG_DATA_HOME` must take precedence over `%LOCALAPPDATA%` when mise-specific overrides are unset; test this fallback order using distinct roots and decoy package evidence.
- Mise must inspect the first 64 lexicographically sorted versions per catalog package; `ReadonlyFs.list()` sorts before slicing, and test a package after the cap.
- Unknown package names must not become tools; test an uncatalogued package in each source.
- Multiple versions or sources must merge without duplicate tool entries; test both managers contributing one cataloged tool.
- Malformed or unreadable metadata must not crash scanning or claim an installed package; test invalid and unreadable manifests.
- Symlinked manager roots or install entries must not be followed; test with `createReadonlyFs()` and a real symlink fixture.
- Both documented mise npm package layouts must be recognized: `node_modules/<package>/package.json` and `lib/node_modules/<package>/package.json`.
- Scoped mise package names must use the kebab-cased backend directory while retaining original `@scope/name` beneath `node_modules`; test `npm-openai-codex/.../@openai/codex/package.json`.

---

### Task 1: Add Volta and mise Package Evidence

**Files:**

- Modify: `src/sources/managed.ts`
- Modify: `test/managed.test.ts`
- Modify: `README.md`
- Modify: `docs/ROADMAP.md`
- Modify: `docs/superpowers/specs/2026-12-19-managed-node-sources-design.md`
- Modify: `docs/superpowers/plans/2026-12-19-managed-node-sources.md`

**Interfaces:**

- Consumes: `catalog`, `classify('npm', packageName)`, `ScanContext.fs`, `ScanContext.env`, `ScanContext.home`, and `ScanContext.platform`.
- Produces: `managedAdapter` evidence with `installSources: ['volta']` or `installSources: ['mise']`; tools remain `installed: true`, `footprint: false`.
- Produces: `addTool(result: Result, classificationSource: 'npm' | 'pnpm', installSource: 'npm' | 'pnpm' | 'volta' | 'mise', name: string, version: string | undefined, path: string): void`.
- Produces: private helpers `voltaRoot(context: ScanContext): string`, `miseInstallsRoot(context: ScanContext): string`, `scanVolta(context: ScanContext, root: string, result: Result): Promise<void>`, and `scanMise(context: ScanContext, installsRoot: string, result: Result): Promise<void>` in `src/sources/managed.ts`.

- [ ] **Step 1: Add failing Volta and mise fixture tests**

Add named tests to `test/managed.test.ts`:

- `Volta package image is reported via volta`: on Linux/macOS, read `~/.volta/tools/image/packages/opencode-ai/lib/node_modules/opencode-ai/package.json`; report `opencode`, version, and `installSources: ['volta']`.
- `VOLTA_HOME override replaces the Unix default`: find package under `$VOLTA_HOME/tools/image/packages/<name>/lib/node_modules/<name>/package.json` and ignore default home.
- `Volta Windows default uses LOCALAPPDATA`: with `platform: 'win32'`, use `%LOCALAPPDATA%/Volta/tools/image/packages/<name>/node_modules/<name>/package.json`.
- `Volta Windows Yarn layout is reported via volta`: with `platform: 'win32'`, also recognize `%LOCALAPPDATA%/Volta/tools/image/packages/<name>/lib/node_modules/<name>/package.json`.
- `Volta ignores non-catalog packages`: do not report `lodash`.
- `mise npm package is reported via mise`: read `installs/npm-opencode-ai/<version>/node_modules/opencode-ai/package.json` and report `installSources: ['mise']`.
- `mise scoped package path uses kebab-cased backend name`: read `installs/npm-openai-codex/<version>/node_modules/@openai/codex/package.json`.
- `mise npm global-prefix layout is reported`: read `installs/npm-opencode-ai/<version>/lib/node_modules/opencode-ai/package.json`.
- `MISE_INSTALLS_DIR override replaces the derived install root`: honor the direct install-root override and ignore defaults.
- `MISE_DATA_DIR and XDG_DATA_HOME derive the mise install root`: `MISE_DATA_DIR` wins; without it, use `$XDG_DATA_HOME/mise/installs` on Unix.
- `mise Windows default uses LOCALAPPDATA`: with `platform: 'win32'`, use `%LOCALAPPDATA%/mise/installs`.
- `mise Windows default honors XDG_DATA_HOME before LOCALAPPDATA`: with no mise-specific override, use `$XDG_DATA_HOME/mise/installs` before `%LOCALAPPDATA%/mise/installs`.
- `mise package versions are bounded at MAX_VERSIONS`: a recognized package after the first 64 version directories is not read.
- `mise ignores non-catalog packages`: do not report `npm-lodash`.
- `Volta and mise evidence merge into one tool`: both sources yield one tool with both install sources and agreed version; conflicting versions retain existing merge behavior.
- `malformed and unreadable Volta or mise manifests are handled`: malformed JSON yields `malformed-package-metadata`; read errors yield `package-source-unreadable`.
- `Volta and mise skip symlinked roots and package versions`: use `makeTempDir`, actual filesystem setup, a symlink, and `createReadonlyFs()`; verify linked package evidence is not followed.
- Existing nvm, fnm, and pnpm tests remain unchanged and pass.

- [ ] **Step 2: Run focused tests and confirm expected failure**

Run: `pnpm build && node --test dist/test/managed.test.js`
Expected: new Volta/mise assertions fail because no Volta/mise evidence is detected yet; existing tests remain green.

- [ ] **Step 3: Add Volta package-image scanning**

Implement `voltaRoot(context: ScanContext): string` and `scanVolta(context: ScanContext, root: string, result: Result): Promise<void>` in `src/sources/managed.ts`. Use `VOLTA_HOME` when set; otherwise use `~/.volta` on Unix or `${LOCALAPPDATA || <home>/AppData/Local}/Volta` on Windows. For each curated npm name, read `<root>/tools/image/packages/<name>/lib/node_modules/<name>/package.json` on Unix; on Windows, try `node_modules` for npm and then `lib/node_modules` for Yarn globals. Read through `context.fs`; classify with `classify('npm', name)`, record install source `volta`, and validate version using existing rules.

- [ ] **Step 4: Add mise standard npm-install scanning**

Implement `miseInstallsRoot(context: ScanContext): string` and `scanMise(context, installsRoot, result): Promise<void>` in `src/sources/managed.ts`. Resolve root in this order: `MISE_INSTALLS_DIR`; otherwise `${MISE_DATA_DIR}/installs`; otherwise `${XDG_DATA_HOME}/mise/installs` on Unix or Windows; otherwise `${LOCALAPPDATA ?? <home>/AppData/Local}/mise/installs` on Windows or `${<home>/.local/share}/mise/installs` on Unix. For each curated npm name, form backend directory `npm-` + name with leading `@` removed and `/` replaced by `-` (for example, `@openai/codex` becomes `npm-openai-codex`) and inspect at most `MAX_VERSIONS` (64) version directories. `ReadonlyFs.list()` sorts directory names lexicographically before limiting them. Read manifests only from `<version>/node_modules/<original-package-name>/package.json` or `<version>/lib/node_modules/<original-package-name>/package.json`; prefer the first path if both exist. Classify via npm catalog and record install source `mise`. Do not inspect identity-layout directories.

- [ ] **Step 5: Update README and roadmap**

Update README's trusted-manager finding to explain that Volta/mise executables remain unprobed, while cataloged packages are read from documented filesystem layouts; document overrides and Corepack/identity-layout exclusions. Mark Volta/mise filesystem sources done in `docs/ROADMAP.md`; explicitly defer Corepack and mise identity-layout coverage. Update the approved design's documentation section to match.

- [ ] **Step 6: Run focused and full verification**

Run: `pnpm build && node --test dist/test/managed.test.js`
Expected: all managed-source tests pass.

Run: `pnpm test`
Expected: full test suite passes.

Run: `pnpm check && git diff --check`
Expected: both commands pass.

- [ ] **Step 7: Run Fallow gate and commit**

Run: `fallow audit --format json --quiet --explain --gate-marker agent`
Expected: verdict is not `fail`; resolve introduced blocking findings before committing.

```bash
git add src/sources/managed.ts test/managed.test.ts README.md docs/ROADMAP.md docs/superpowers/specs/2026-12-19-managed-node-sources-design.md docs/superpowers/plans/2026-12-19-managed-node-sources.md
git commit -m "feat: detect Volta and mise packages"
```
