# AGENTS.md

Read-only, offline CLI that inventories coding agents/dev tools (TypeScript, ESM, Node >=22). No linter/formatter configured.

## Commands
- `npm test` = `tsc` build then `node --test dist/test/*.test.js`. Tests run from compiled `dist/`, so always build first; never edit `dist/` (gitignored).
- Single test file: `npm run build && node --test dist/test/cli.test.js`. Single test: add `--test-name-pattern "<name>"`.
- Typecheck only: `npx tsc --noEmit`.
- Run the CLI: `npm run build && node bin/agent-inventory.mjs` (`bin/` imports `../dist/src/cli.js`, so a stale build runs stale code).

## Architecture
- `src/cli.ts` `run(argv, io)` is the testable entry; `bin/agent-inventory.mjs` only wires real stdout/stderr/writeFile. Tests inject `io.context` (fake fs/probe) instead of touching the real machine.
- `src/scan.ts` runs adapters, merges tools by `id`, audits, then passes the report through `sanitizeReport` (`src/redact.ts`). A throwing adapter becomes an `adapter-error` finding, not a crash.
- Agent adapters in `src/adapters/*.ts` are thin configs built with `agentAdapter()` in `adapters/shared.ts`; package-manager adapters live in `src/sources/` (homebrew/npm/pnpm). `sources/managed.ts` is a filesystem-only nvm/fnm/pnpm detector (no exec). New agents must be registered in `src/cli.ts` and `src/catalog.ts` (catalog is the only source of recognized package names).
- Renderers in `src/render/` (terminal/json/md/html).

## Safety invariants (don't break)
- All filesystem access goes through the read-only `ctx.fs` (`src/fs.ts`); never execute discovered agent code or read secrets.
- Package-manager probing (`src/probe.ts`) uses `execFile` with `shell: false`, trusted dirs only, offline env flags, `cwd: '/'`, 5s timeout. Keep that hardening when changing it.
- Anything reaching a report must survive `sanitizeReport` (URLs, tokens, `.env` paths, command-like strings become `[REDACTED]`).
- Exit codes: `2` bad usage, `1` incomplete scan or unwritable `--output`, `0` otherwise. README documents these; keep in sync.
- `--version` output is hardcoded `0.1.0` in `src/cli.ts`; update with `package.json` version.

## Docs
- `docs/superpowers/{specs,plans}/` hold design/plan history (dated). README is the user-facing doc; update it when CLI options or catalog entries change.
- `.superpowers/` is gitignored scratch.
