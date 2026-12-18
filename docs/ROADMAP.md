# Roadmap

## Planned
- [ ] Add detection for Gemini (CLI) and Antigravity: adapters in `src/adapters/`, entries in `src/catalog.ts`, registration in `src/cli.ts`, tests, and a README table row.
- [ ] Add Volta and mise as managed Node package sources (`src/sources/managed.ts`), and decide how to handle corepack.
- [ ] Add language server detection (e.g. typescript-language-server, gopls, rust-analyzer, pyright): decide the tool category and how they appear in the report, add catalog entries and detection (filesystem and trusted-dir only, no exec of home-directory binaries), tests, and a README row.
- [ ] Fix npm probe always reporting "npm inventory unavailable": `src/probe.ts` sets both `npm_config_userconfig` and `npm_config_globalconfig` to `/dev/null`, and current npm (12.2.3) fails with `double-loading config "/dev/null" as "global", previously loaded as "user"`. Use two distinct nonexistent paths (verified manually that `npm ls --global --depth=0 --json` then works) and add a test asserting the two config paths differ, since the fake-runner tests cannot catch this. Apply the same check to the pnpm config vars.
- [ ] Fix false "Referenced skill is missing" warnings: `src/adapters/shared.ts` assumes every directory under a skills dir contains `SKILL.md`, but container directories exist (`~/.claude/skills/synced/<uuid>/<skill>/SKILL.md`, `~/.codex/skills/.system/<skill>/SKILL.md`). Descend into directories that have no `SKILL.md` but contain skill directories (or skip known containers), so real skills are counted and the warnings go away. Add tests for both layouts.
- [ ] Clarify the "pnpm inventory unavailable" info finding: pnpm outside trusted dirs (e.g. under `~/.local/share/pnpm` or fnm) is intentionally not executed, and the filesystem detector in `src/sources/managed.ts` covers it. Reword the message (e.g. "not probed") or suppress it when the filesystem detector found pnpm. The same applies to npm.
- [ ] Make CLI usage more interactive (needs design first): keep the default non-interactive path unchanged for scripts and pipes, and add an opt-in layer (TTY or `--interactive`), e.g. a guided menu for format/output/audit, a browse view for per-tool evidence and findings, and scan progress on stderr. Decide scope and whether to add a dependency (`readline` + ANSI vs a prompt/TUI library).

## Potential (not planned)
- [ ] Agent health checks: run `opencode doctor`, `claude doctor`, `codex doctor` and similar commands and report the results alongside each tool's inventory entry. Open concerns: this conflicts with the current safety model (no execution of discovered or home-directory binaries, probe limited to trusted dirs with offline flags and a 5s timeout), so it would need an explicit opt-in flag and its own hardened exec path; doctor output may contain URLs, tokens, or paths and must pass `sanitizeReport`; some doctors make network calls or can modify state; not every agent has a doctor command.

## Deferred minors (from the managed Node sources review)
- [ ] `MAX_VERSIONS` (64) is applied to a lexicographically sorted list, so `v9.x` sorts after `v22.x` and newer Node versions can be cut for users with more than 64 installed versions. Add a test for the cap and sort numerically.
- [ ] Each Node version is probed once per catalog package name; list `lib/node_modules` once per version instead.
- [ ] Missing tests: darwin roots, multiple fnm roots, symlinked roots/entries being skipped, and `MAX_VERSIONS`.
- [ ] Symlinked nvm/fnm/pnpm roots yield nothing because `ctx.fs` rejects symlinks (accepted in the spec). This misses users who symlink `~/.nvm` or `~/.local/share/pnpm`, e.g. from a dotfiles repo. Decide whether to support symlinked roots safely or document the limit more prominently.
- [ ] When the same package is installed at different versions across Node versions, the merged tool reports no version. Consider surfacing a "multiple versions" note instead.
