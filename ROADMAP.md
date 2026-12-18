# Roadmap

## Planned
- [ ] Add detection for Gemini (CLI) and Antigravity: adapters in `src/adapters/`, entries in `src/catalog.ts`, registration in `src/cli.ts`, tests, and a README table row.
- [ ] Add Volta and mise as managed Node package sources (`src/sources/managed.ts`), and decide how to handle corepack.

## Deferred minors (from the managed Node sources review)
- [ ] `MAX_VERSIONS` (64) is applied to a lexicographically sorted list, so `v9.x` sorts after `v22.x` and newer Node versions can be cut for users with more than 64 installed versions. Add a test for the cap and sort numerically.
- [ ] Each Node version is probed once per catalog package name; list `lib/node_modules` once per version instead.
- [ ] Missing tests: darwin roots, multiple fnm roots, symlinked roots/entries being skipped, and `MAX_VERSIONS`.
