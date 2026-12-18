# Roadmap

## Planned
- [ ] Add detection for Gemini (CLI) and Antigravity: adapters in `src/adapters/`, entries in `src/catalog.ts`, registration in `src/cli.ts`, tests, and a README table row.
- [ ] Add Volta and mise as managed Node package sources (`src/sources/managed.ts`), and decide how to handle corepack.
- [ ] Make CLI usage more interactive (needs design first): keep the default non-interactive path unchanged for scripts and pipes, and add an opt-in layer (TTY or `--interactive`), e.g. a guided menu for format/output/audit, a browse view for per-tool evidence and findings, and scan progress on stderr. Decide scope and whether to add a dependency (`readline` + ANSI vs a prompt/TUI library).

## Deferred minors (from the managed Node sources review)
- [ ] `MAX_VERSIONS` (64) is applied to a lexicographically sorted list, so `v9.x` sorts after `v22.x` and newer Node versions can be cut for users with more than 64 installed versions. Add a test for the cap and sort numerically.
- [ ] Each Node version is probed once per catalog package name; list `lib/node_modules` once per version instead.
- [ ] Missing tests: darwin roots, multiple fnm roots, symlinked roots/entries being skipped, and `MAX_VERSIONS`.
