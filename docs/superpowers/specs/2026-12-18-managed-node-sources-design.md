# Managed Node package sources (nvm, fnm, pnpm) — Design

## Intent
`resolveManager` in `src/probe.ts` only runs npm/pnpm from system directories, so packages installed through nvm, fnm, or a user-level pnpm are never reported as a package source (README:102). Close that gap without executing anything.

## Goals
- Detect catalog packages installed under nvm, fnm, and pnpm global dirs by reading the filesystem only.
- Report them with existing `npm` / `pnpm` install sources so `via` works unchanged.

## Non-goals / anti-goals
- No new exec paths; the probe hardening stays untouched. Never trust home-directory executables.
- Volta, mise, corepack: later.

## Approaches considered
1. Keep the limitation (documented). Rejected: user wants coverage.
2. **Filesystem-only detector (chosen).** Safe, matches read-only design; cost is per-manager layouts.
3. Allow home-dir managers in the probe. Rejected: executes user-writable binaries.

## Design
New adapter `src/sources/managed.ts`, registered in `src/cli.ts` with the other sources. Uses `ctx.fs` only (symlink-rejecting; a symlinked root yields nothing — accepted).
- **nvm:** `$NVM_DIR` or `~/.nvm` → `versions/node/*/lib/node_modules/[@scope/]<pkg>/package.json` (name + version from it). Source `npm`.
- **fnm:** `$FNM_DIR`, `~/.local/share/fnm`, `~/.fnm`, macOS `~/Library/Application Support/fnm` → `node-versions/*/installation/lib/node_modules/...`. Source `npm`.
- **pnpm:** `$PNPM_HOME`, `~/.local/share/pnpm`, macOS `~/Library/pnpm` → `global/*/package.json` `dependencies` for names; versions from `global/*/node_modules/.pnpm` dir names (`@scope+name@1.2.3`). Source `pnpm`.
- Only catalog names (via `classify`) become tools; status `installed`, evidence kind `package`.
- Same package across several Node versions: one tool; version kept only if all agree (existing merge in `src/scan.ts`).
- Missing root: silent. Unreadable/malformed JSON: `malformed-package-metadata` warning.
- Validate names/versions with the same limits as `src/sources/shared.ts`.

## Tests
Fake-fs tests per manager layout, scoped packages, multiple Node versions with differing versions, malformed JSON, missing root. Gate: `npm test`.

## Docs
Narrow README:102 to say Volta/mise/corepack remain uncovered; add the roots and symlink limitation; update `AGENTS.md` architecture line.

## Builder's calls (mine)
- pnpm versions taken from `.pnpm` dir names rather than left blank.
