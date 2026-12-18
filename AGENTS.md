# AGENTS.md

Read-only, offline CLI that inventories coding agents/dev tools (TypeScript, ESM, Node >=22). No linter/formatter configured. `.fallowrc.json` marks `test/**/*.test.ts` as support entries so `npx fallow` does not report the tests (run from `dist/` by `node --test`) as unused files.

## Commands
- `npm test` = `tsc` build then `node --test dist/test/*.test.js`. Tests run from compiled `dist/`, so always build first; never edit `dist/` (gitignored).
- Single test file: `npm run build && node --test dist/test/cli.test.js`. Single test: add `--test-name-pattern "<name>"`.
- Typecheck only: `npx tsc --noEmit`.
- Run the CLI: `npm run build && node bin/agent-inventory.mjs` (`bin/` imports `../dist/src/cli.js`, so a stale build runs stale code).

## Architecture
- `src/cli.ts` `run(argv, io)` is the testable entry; `bin/agent-inventory.mjs` only wires real stdout/stderr/writeFile. Tests inject `io.context` (fake fs/probe) instead of touching the real machine.
- `src/scan.ts` runs adapters, merges tools by `id`, audits, then passes the report through `sanitizeReport` (`src/redact.ts`). A throwing adapter becomes an `adapter-error` finding, not a crash.
- Agent adapters in `src/adapters/*.ts` are thin configs built with `agentAdapter()` in `adapters/shared.ts`; developer tools detected only by on-disk footprint (ecc, omo, router9, headroom, archon, beads, gsd, ollama, lmstudio, ...) use `footprintAdapter()` from the same file plus a `catalog.ts` entry (the catalog's `executables` are checked by `adapters/generic.ts` for `developer-tool` entries; agent adapters set their own `executable`); package-manager adapters live in `src/sources/` (homebrew/npm/pnpm). `sources/managed.ts` is a filesystem-only nvm/fnm/pnpm detector (no exec). New agents must be registered in `src/cli.ts` and `src/catalog.ts` (catalog is the only source of recognized package names).
- Adapter exports are uniquely named after their file (`claudeAdapter` in `adapters/claude.ts`, `npmAdapter` in `sources/npm.ts`); never export a bare `adapter` (fallow flags duplicate exports).
- Renderers in `src/render/` (terminal/json/md/html). Only `terminal.ts` takes display options (`expanded` for `--audit`, `skills` for `--skills`, `width` from a TTY via `CliIo.columns`); it stays pure and unwrapped for pipes and `--output`.
- Skills: `agentAdapter()` lists skill dirs (descending into container dirs like `synced/<uuid>/<skill>`) and symlinked skills via `ReadonlyFs.links()`; link targets are resolved textually and trusted only inside known skill roots.

## Safety invariants (don't break)
- All filesystem access goes through the read-only `ctx.fs` (`src/fs.ts`), which skips symlinks except `links()` (names and raw targets as data, never opened); never execute discovered agent code or read secrets.
- Package-manager probing (`src/probe.ts`) uses `execFile` with `shell: false`, trusted dirs only, offline env flags, `cwd: '/'`, 5s timeout. Keep that hardening when changing it.
- Anything reaching a report must survive `sanitizeReport` (URLs, tokens, `.env` paths, command-like strings become `[REDACTED]`).
- Exit codes: `2` bad usage, `1` incomplete scan or unwritable `--output`, `0` otherwise. README documents these; keep in sync.
- `--version` output is hardcoded in `src/cli.ts`; keep it equal to the `package.json` (and `package-lock.json`) version.

## Docs
- `docs/ROADMAP.md` tracks planned work, a "Not covered" section for known detection gaps, and done items; update it when you add detections or defer work.
- `docs/superpowers/{specs,plans}/` hold design/plan history (dated). README is the user-facing doc; update it when CLI options or catalog entries change.
- `.superpowers/` is gitignored scratch.
