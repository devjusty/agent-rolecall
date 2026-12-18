# Roadmap

## Planned
- [ ] Add Volta and mise as managed Node package sources (`src/sources/managed.ts`), and decide how to handle corepack.
- [ ] Add language server detection (e.g. typescript-language-server, gopls, rust-analyzer, pyright): decide the tool category and how they appear in the report, add catalog entries and detection (filesystem and trusted-dir only, no exec of home-directory binaries), tests, and a README row.
- [ ] Fix false "Referenced skill is missing" warnings: `src/adapters/shared.ts` assumes every directory under a skills dir contains `SKILL.md`, but container directories exist (`~/.claude/skills/synced/<uuid>/<skill>/SKILL.md`, `~/.codex/skills/.system/<skill>/SKILL.md`). Descend into directories that have no `SKILL.md` but contain skill directories (or skip known containers), so real skills are counted and the warnings go away. Add tests for both layouts.
- [ ] Make CLI usage more interactive (needs design first): keep the default non-interactive path unchanged for scripts and pipes, and add an opt-in layer (TTY or `--interactive`), e.g. a guided menu for format/output/audit, a browse view for per-tool evidence and findings, and scan progress on stderr. Decide scope and whether to add a dependency (`readline` + ANSI vs a prompt/TUI library).

## Potential (not planned)
- [ ] Agent health checks: run `opencode doctor`, `claude doctor`, `codex doctor` and similar commands and report the results alongside each tool's inventory entry. Open concerns: this conflicts with the current safety model (no execution of discovered or home-directory binaries, probe limited to trusted dirs with offline flags and a 5s timeout), so it would need an explicit opt-in flag and its own hardened exec path; doctor output may contain URLs, tokens, or paths and must pass `sanitizeReport`; some doctors make network calls or can modify state; not every agent has a doctor command.

## Deferred minors (from the managed Node sources review)
- [ ] `MAX_VERSIONS` (64) is applied to a lexicographically sorted list, so `v9.x` sorts after `v22.x` and newer Node versions can be cut for users with more than 64 installed versions. Add a test for the cap and sort numerically.
- [ ] Each Node version is probed once per catalog package name; list `lib/node_modules` once per version instead.
- [ ] Missing tests: darwin roots, multiple fnm roots, symlinked roots/entries being skipped, and `MAX_VERSIONS`.
- [ ] Symlinked nvm/fnm/pnpm roots yield nothing because `ctx.fs` rejects symlinks (accepted in the spec). This misses users who symlink `~/.nvm` or `~/.local/share/pnpm`, e.g. from a dotfiles repo. Decide whether to support symlinked roots safely or document the limit more prominently.
- [ ] When the same package is installed at different versions across Node versions, the merged tool reports no version. Consider surfacing a "multiple versions" note instead.

## Done
- [x] Add detection for Gemini (CLI) and Antigravity: adapters in `src/adapters/gemini.ts` and `src/adapters/antigravity.ts`, entries in `src/catalog.ts`, allowlisted hook parsing in `src/adapters/shared.ts`, registration in `src/cli.ts`, tests, and README rows.
- [x] Emit `empty-config` (`info`) instead of `malformed-config` (`warning`) for empty or whitespace-only config files (`src/adapters/shared.ts`).
- [x] Add Linux `dpkg` and `rpm` read-only package-manager probes (`src/sources/dpkg.ts`, `src/sources/rpm.ts`, `src/probe.ts`, `src/catalog.ts`) for `antigravity`, `cursor`, and `windsurf`.
- [x] Fall back to deduplicated executable path(s) after `via` in terminal output when `installSources` is empty (`src/render/terminal.ts`).
- [x] Harden `fx` detection against `antonmedv/fx` and shared-convention files (`src/adapters/fx.ts`, `src/audit.ts`, `fx-agent` Homebrew formula in `src/catalog.ts`).
- [x] Fix npm 12.2.3 double-loading `/dev/null` config error by using distinct nonexistent config paths for npm and pnpm (`src/probe.ts`), prepend the resolved manager's trusted directory to the probe `PATH` so `#!/usr/bin/env node` picks its sibling Node instead of an older `/usr/bin/node`, distinguish `not-found` (`not probed`) from probe failures (`unavailable`), and suppress `npm`/`pnpm` `not probed` findings when `managed` found packages for that source (`src/sources/shared.ts`, `src/audit.ts`).
