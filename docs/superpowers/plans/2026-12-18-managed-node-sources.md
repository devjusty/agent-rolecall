# Managed Node Package Sources Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Report catalog packages installed via nvm, fnm, and user-level pnpm by reading the filesystem only.

**Architecture:** One new source adapter `src/sources/managed.ts` (id `managed`) using only `context.fs` (`readText`, `list`) and `context.env`/`context.home`. Packages are looked up by the catalog's npm/pnpm names, so no directory enumeration of `node_modules` is needed. Results use existing install sources `npm` / `pnpm`.

**Tech Stack:** TypeScript (NodeNext ESM), `node:test`, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-18-managed-node-sources-design.md`

## Global Constraints

- Filesystem only through `context.fs`; no `exec`, no changes to `src/probe.ts`.
- Roots: nvm `$NVM_DIR` or `~/.nvm`; fnm `$FNM_DIR`, `~/.local/share/fnm`, `~/.fnm`, and (platform `darwin`) `~/Library/Application Support/fnm`; pnpm `$PNPM_HOME`, `~/.local/share/pnpm`, and (platform `darwin`) `~/Library/pnpm`.
- Only names matching `classify('npm'|'pnpm', name)` become tools; status `installed`; evidence `kind: 'package'`, `scope: 'user'`, `confidence: 'confirmed'`, `detector: 'managed'`.
- Missing root/file: silent. Unreadable file or invalid JSON: finding `malformed-package-metadata`, severity `warning`.
- Names/versions must pass the same limits as `src/sources/shared.ts` (`/^[\w@./-]{1,256}$/`, version string ≤128 chars).
- Gate: `npm test` passes.

## Review Focus

- Same package in two Node versions with different versions → one tool, `version` undefined (covered by `scan` merge; Task 1 test).
- Scoped package (`@anthropic-ai/claude-code`) path resolution (Task 1 test).
- `$NVM_DIR` set to a non-default location is honored (Task 1 test).
- pnpm peer-suffixed dir `name@1.2.3_peer@4` yields version `1.2.3` (Task 2 test).
- Hostile `package.json` (wrong types, huge version) produces a warning, not a crash or a tool (Task 1 test).

---

### Task 1: nvm and fnm detection

**Files:**
- Create: `src/sources/managed.ts`
- Create: `test/managed.test.ts`
- Modify: `src/cli.ts` (import `adapter as managed` from `./sources/managed.js`; add `managed` to the `scan(context, [...])` list next to `pnpm`)

**Interfaces:**
- Produces: `export const adapter: Adapter` (id `'managed'`); internal `npmRoots(context: ScanContext): string[]` returning the `lib/node_modules` parent-resolved dirs for every installed Node version is NOT needed—instead produce `nodeModulesDirs(context): Promise<string[]>`; internal `pnpmFindings` added in Task 2.

- [ ] **Step 1: Write failing tests in `test/managed.test.ts`.** Build a `ScanContext` whose `fs` is backed by a `Record<string,string>` of file contents (`readText` returns `{value}` or `{}`; `list(path)` returns immediate child names derived from the keys, `{}` when none). Tests:
  - `nvm install is reported via npm`: file `/home/a/.nvm/versions/node/v22.1.0/lib/node_modules/@anthropic-ai/claude-code/package.json` = `{"name":"@anthropic-ai/claude-code","version":"1.0.5"}` → one tool `claude-code`, `status 'installed'`, `installSources ['npm']`, `version '1.0.5'`, evidence kind `package`.
  - `fnm install is reported`: `/home/a/.local/share/fnm/node-versions/v20.0.0/installation/lib/node_modules/opencode-ai/package.json` → tool `opencode`.
  - `NVM_DIR override`: `env.NVM_DIR='/opt/nvm'`, file under `/opt/nvm/versions/node/...` found; the default `~/.nvm` is not consulted.
  - `two node versions disagree`: run through `scan(context,[adapter])`; versions `1.0.0` and `1.1.0` → one tool, `version === undefined`.
  - `non-catalog package ignored`: `lodash` under the nvm tree → no tools.
  - `malformed package.json` (`{` and `{"version":123}`) → no tool, one `malformed-package-metadata` warning each.
  - `missing roots` → `{ tools: [], findings: [] }`.

- [ ] **Step 2: Run** `npm run build && node --test dist/test/managed.test.js` — Expected: build FAILS (module `../src/sources/managed.js` not found).

- [ ] **Step 3: Implement `adapter.scan` in `src/sources/managed.ts`.** Compute nvm roots and fnm roots per Global Constraints. For nvm, `fs.list(<root>/versions/node)` gives version dirs and the modules dir is `<root>/versions/node/<v>/lib/node_modules`; for fnm it is `<root>/node-versions/<v>/installation/lib/node_modules`. For each modules dir and each catalog npm package name (flatten `catalog[*].packages.npm`), `readText(<dir>/<name>/package.json)`; on `{value}` parse JSON and take `version`; validate; build `Tool` with `classify('npm', name)` like `packages()` in `src/sources/shared.ts` does (installSources `['npm']`, evidence path = the package.json path). Parse failure or non-string/overlong `version` → warning finding. Cap at 64 Node versions per root.

- [ ] **Step 4: Register in `src/cli.ts`**, then run `npm run build && node --test dist/test/managed.test.js` — Expected: all tests PASS.

- [ ] **Step 5: Run `npm test`** — Expected: full suite PASS (also confirms `cli` tests still pass with the extra adapter).

- [ ] **Step 6: Commit**

```bash
git add src/sources/managed.ts src/cli.ts test/managed.test.ts
git commit -m "feat: detect nvm and fnm global npm packages"
```

### Task 2: pnpm global detection

**Files:**
- Modify: `src/sources/managed.ts`
- Modify: `test/managed.test.ts`

**Interfaces:**
- Consumes: Task 1's adapter, fake-fs helper in `test/managed.test.ts`.
- Produces: pnpm results from the same `adapter.scan` (source `pnpm`).

- [ ] **Step 1: Add failing tests:**
  - `pnpm global package is reported via pnpm`: `/home/a/.local/share/pnpm/global/5/package.json` = `{"dependencies":{"@openai/codex":"^0.1.0"}}` and a directory entry `/home/a/.local/share/pnpm/global/5/node_modules/.pnpm/@openai+codex@0.1.2/package-marker` → tool `codex`, `installSources ['pnpm']`, `version '0.1.2'`.
  - `peer suffix stripped`: entry `.pnpm/@openai+codex@0.1.2_react@18.0.0` → version `0.1.2`.
  - `no .pnpm entry` → tool reported, `version` undefined.
  - `PNPM_HOME override` honored; non-catalog dependency ignored; invalid JSON → warning.

- [ ] **Step 2: Run** `npm run build && node --test dist/test/managed.test.js` — Expected: new tests FAIL (no pnpm results).

- [ ] **Step 3: Extend `adapter.scan`:** for each pnpm root, `list(<root>/global)` → each dir `d`; `readText(<root>/global/d/package.json)`; for each key of `dependencies` where `classify('pnpm', key)` matches, find version from `list(<root>/global/d/node_modules/.pnpm)` entries starting with `key.replace('/','+') + '@'`, taking the text after `@` up to the first `_`. Same validation and evidence shape as Task 1 (evidence path = the global `package.json`; source `pnpm`).

- [ ] **Step 4: Run** `npm test` — Expected: full suite PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sources/managed.ts test/managed.test.ts
git commit -m "feat: detect pnpm global packages from filesystem"
```

### Task 3: Documentation

**Files:**
- Modify: `README.md` (line ~102 and the package-source section)
- Modify: `AGENTS.md` (Architecture bullet on sources)

- [ ] **Step 1: README:** rewrite the limitation paragraph: npm/pnpm run by the probe still resolve only from the listed system dirs; additionally nvm, fnm, and user-level pnpm global installs are read from disk (list the roots and env overrides); Volta, mise, and corepack remain unsupported; a symlinked root is not followed.
- [ ] **Step 2: AGENTS.md:** in the Architecture sources bullet add `managed.ts` (filesystem-only nvm/fnm/pnpm detector; no exec).
- [ ] **Step 3: Verify** `grep -n "always unavailable" README.md` returns nothing and `npm test` still passes.
- [ ] **Step 4: Commit**

```bash
git add README.md AGENTS.md
git commit -m "docs: document managed Node package sources"
```
