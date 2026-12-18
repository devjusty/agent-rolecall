# Roadmap

## Planned
- [ ] Add detection for Gemini (CLI) and Antigravity: adapters in `src/adapters/`, entries in `src/catalog.ts`, registration in `src/cli.ts`, tests, and a README table row.
- [ ] Add Volta and mise as managed Node package sources (`src/sources/managed.ts`), and decide how to handle corepack.
- [ ] Make CLI usage more interactive (needs design first): keep the default non-interactive path unchanged for scripts and pipes, and add an opt-in layer (TTY or `--interactive`), e.g. a guided menu for format/output/audit, a browse view for per-tool evidence and findings, and scan progress on stderr. Decide scope and whether to add a dependency (`readline` + ANSI vs a prompt/TUI library).

## Potential (not planned)
- [ ] Agent health checks: run `opencode doctor`, `claude doctor`, `codex doctor` and similar commands and report the results alongside each tool's inventory entry. Open concerns: this conflicts with the current safety model (no execution of discovered or home-directory binaries, probe limited to trusted dirs with offline flags and a 5s timeout), so it would need an explicit opt-in flag and its own hardened exec path; doctor output may contain URLs, tokens, or paths and must pass `sanitizeReport`; some doctors make network calls or can modify state; not every agent has a doctor command.

## Deferred minors (from the managed Node sources review)
- [ ] `MAX_VERSIONS` (64) is applied to a lexicographically sorted list, so `v9.x` sorts after `v22.x` and newer Node versions can be cut for users with more than 64 installed versions. Add a test for the cap and sort numerically.
- [ ] Each Node version is probed once per catalog package name; list `lib/node_modules` once per version instead.
- [ ] Missing tests: darwin roots, multiple fnm roots, symlinked roots/entries being skipped, and `MAX_VERSIONS`.
- [ ] Symlinked nvm/fnm/pnpm roots yield nothing because `ctx.fs` rejects symlinks (accepted in the spec). This misses users who symlink `~/.nvm` or `~/.local/share/pnpm`, e.g. from a dotfiles repo. Decide whether to support symlinked roots safely or document the limit more prominently.
- [ ] When the same package is installed at different versions across Node versions, the merged tool reports no version. Consider surfacing a "multiple versions" note instead.
