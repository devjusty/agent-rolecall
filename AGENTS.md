# AGENTS.md

Read-only, offline CLI that inventories coding agents/dev tools (TypeScript, ESM, Node >=22). Biome (`biome.json`) lints and formats: `npm run check` (CI runs `pnpm check`), `npm run check:fix` to apply fixes. `.fallowrc.json` defines an inline `node-test` framework plugin that marks `test/**/*.test.ts` as test entry points (`entryPointRole: "test"`). Fallow has no built-in `node:test` plugin, so without it the tests (run from `dist/` by `node --test`) count as unused files or, as `supportEntry`, as setup code, and every function's estimated coverage drops to 0%, flooding `fallow health`/`audit` with CRAP findings.

## Release status

Published to npm as `agent-rolecall` (first release 0.1.0). Users now depend on the CLI flags, exit codes and the JSON report (`schemaVersion: 1`). Before 1.0.0, a breaking change (a removed or renamed flag, a changed exit code, a removed or redefined JSON field) needs a minor version; anything else, including new detections, added JSON fields and terminal layout changes, is a patch (`docs/development/RELEASING.md`). Record every user-visible change under `Unreleased`, and name breaking changes (a removed or renamed flag, a changed exit code, a removed or redefined JSON field) there explicitly. Adding JSON fields is not breaking; removing or redefining one needs a `schemaVersion` bump. Repository structure and coding conventions are not public contracts; change them when product needs justify it.

## Commands

- `npm test` = `tsc` build then `node --test dist/test/*.test.js`. Tests run from compiled `dist/`, so always build first; never edit `dist/` (gitignored).
- Single test file: `npm run build && node --test dist/test/cli.test.js`. Single test: add `--test-name-pattern "<name>"`.
- Typecheck only: `npx tsc --noEmit`.
- Run the CLI: `npm run build && node bin/agent-rolecall.mjs` (`bin/` imports `../dist/src/cli.js`, so a stale build runs stale code).
- See the [contributor checklist](docs/development/CONTRIBUTING.md) for common change and verification steps.

## Architecture

- `src/cli.ts` `run(argv, io)` is the testable entry; `bin/agent-rolecall.mjs` wires real stdout/stderr/`writeFile`, TTY `columns`, colour (`NO_COLOR` / `TERM=dumb` off), the stderr progress line, and EPIPE handling. Tests inject `io.context` (fake fs/probe) instead of touching the real machine.
- `src/scan.ts` runs adapters, merges tools by `id`, audits, then passes the report through `sanitizeReport` (`src/redact.ts`). A throwing adapter becomes an `adapter-error` finding, not a crash.
- Agent adapters in `src/adapters/*.ts` are thin configs built with `agentAdapter()` in `adapters/shared.ts`; developer tools detected only by on-disk footprint (ecc, omo, router9, headroom, archon, beads, gsd, impeccable, react-doctor, ollama, lmstudio, ...) use `footprintAdapter()` from the same file plus a `catalog.ts` entry (a tool that uses the nearest project config finds it with `nearestConfig()` (confirm the tool's own lookup rule first); tools that ship as a skill add `skillProbes()` from `adapters/skill-folders.ts`; the catalog's `executables` are checked by `adapters/generic.ts` for `developer-tool` entries; agent adapters set their own `executable`); package-manager adapters live in `src/sources/` (homebrew/npm/pnpm, plus dpkg/rpm on Linux only). `sources/managed.ts` is a filesystem-only detector (no exec) for nvm, fnm, pnpm globals, Volta, mise (npm backend and mise's own Node.js), asdf, nodenv, nvm-windows, Vite+, and on Windows the `%APPDATA%\npm` prefix. Both build package tools through `sources/package-record.ts` (`packageTool()`, `validVersion()`, per-source name patterns); each Node.js version it reads also goes into the report's `node` field, which `src/node-current.ts` completes with the Node.js running the scan (`ctx.node`, from the process, never by running `node`); new package sources (e.g. a pip/pipx reader) should too. A few adapters are hand-written rather than built on `agentAdapter()`/`footprintAdapter()`: `adapters/vscode.ts` (MCP configs per VS Code profile), `adapters/generic.ts` (catalog `executables` for developer tools, plus unattributed shared skill roots), `adapters/fx.ts` (wraps `agentAdapter()` and treats a bare `fx` binary as ambiguous), and the opt-in `adapters/lsp.ts` (run only with `--lsp`; Claude plugin LSP files via `lsp-claude.ts`). New agents and developer tools must be registered in `src/registry.ts` (the ordered adapter list) and `src/catalog.ts` (catalog is the only source of recognized package names).
- Adapter exports are uniquely named after their file (`claudeAdapter` in `adapters/claude.ts`, `npmAdapter` in `sources/npm.ts`); never export a bare `adapter` (fallow flags duplicate exports).
- Renderers in `src/render/` (terminal/json/md/html). Only `terminal.ts` takes display options (`expanded` for `--audit`, `width` from a TTY via `CliIo.columns`, `color` from `CliIo.color`); it stays pure and unwrapped for pipes and `--output`. Focus flags (`--agents`, `--skills`, ...) are not renderer options: `focusReport()` in `src/view.ts` trims the report and sets `report.view`, and every renderer reads it via `visibleSections()`.
- A tool that is both an agent and a developer tool (Warp, Grok Build, Devin Desktop) sets `alsoCategory` in `catalog.ts`; `scan()` stamps it on the tool. Reports list and count the tool once, in the section `shownCategory()` (`src/render/shared.ts`) picks, and both tool flags include it.
- `agentAdapter()` locations can also list several `executable` names, `executableDirs` (extra folders, each with its own names, searched for launchers off `PATH`, e.g. `~/.codeium/windsurf/bin`), `launchers` (paths the adapter has already confirmed, for launchers a `PATH` lookup cannot check, e.g. a Windows app execution alias), `skipExecutables` (exact paths owned by another tool, e.g. the Grok Build agent's `~/.local/bin/cursor` shim) and `data` folders whose presence alone is evidence.
- An adapter's locations function may be async; `workspaceDirs()` (`adapters/shared.ts`) lists the current directory and its parents up to the nearest `.git`. Without a `.git` at or below home, it returns only the current directory. Tools that read project files at each level use it.
- Files other clients also read (project `.mcp.json`, another client's config, `AGENTS.md`) (and skill or rule folders two products share, e.g. project `.devin/`) go in an adapter's `shared` locations: `agentAdapter()` scans them only after the tool's own files or executable produced evidence, so they never create a footprint. Shared skill roots are not scanned by agents at all; `adapters/generic.ts` reports them once, unattributed.
- `agentAdapter()` (`adapters/shared.ts`) only orchestrates: per-agent hook/plugin config parsing lives in `adapters/config-parsers.ts` (keyed by agent id), skill and symlinked-skill scanning in `adapters/skills.ts`, shared accumulator types in `adapters/sink.ts`.
- Skills: `agentAdapter()` lists skill dirs (descending into container dirs like `synced/<uuid>/<skill>`) and symlinked skills via `ReadonlyFs.links()`; link targets are resolved textually and trusted only inside known skill roots, which include the project's own `node_modules`.

- Findings: a check on one tool's merged data goes in `src/audit.ts` or `src/duplicates.ts`; one that needs the disk goes where the adapter already reads (`mcp-commands.ts`, `deadLauncherFindings()`). Every finding code needs a fixed text in `src/suggestions.ts` and a place in the `TAGGED` or `TOOL_LEVEL` list of `test/findings.test.ts`. Renderers sort findings with `orderedFindings()`; the JSON order is by tool.

## Safety invariants (don't break)

- All filesystem access goes through the read-only `ctx.fs` (`src/fs.ts`), which skips symlinks except `links()` and `readLink()` (names and raw targets as data, never opened; `readLink()` is used only for `PATH` folders that are links, at most two hops, in `src/sources/node-origin.ts`, and for the launcher links of tools whose npm copy is off `PATH` in `src/scan.ts` (`claimLaunchers()`), and the `NVM_SYMLINK` folder in `src/node-current.ts`, and for the launcher links of Claude Code, both Grok Build CLIs and the Devin CLI (also its `current` version link) through `src/adapters/native-install.ts`, and for Claude Desktop's Windows app execution alias in `src/adapters/claude-desktop.ts`, and to tell in `src/adapters/skills.ts` whether a skill link's target is behind another link); never execute discovered agent code or read secrets. `findOnPath()` and `deadLinks()` follow links, but only to see whether a program exists; `src/adapters/mcp-commands.ts` uses the first for the program an MCP server names, which never reaches a report.
- Package-manager probing (`src/probe.ts`) uses `execFile` with `shell: false`, trusted dirs only, offline env flags, `cwd: '/'`, 5s timeout and 2 MiB output cap (Homebrew alone: 15s, 8 MiB, because its JSON is large and slow). Keep that hardening when changing it.
- Anything reaching a report must survive `sanitizeReport` (URLs, tokens, `.env` paths, command-like strings become `[REDACTED]`).
- Exit codes: `2` bad usage, `1` incomplete scan or unwritable `--output`, `0` otherwise. README documents these; keep in sync.
- `--version` output is hardcoded in `src/cli.ts`; keep it equal to the `package.json` version (a test in `test/cli.test.ts` enforces this).

## Publishing

- Published to npm as `agent-rolecall` by `.github/workflows/publish.yml` on a `v*` tag, using npm trusted publishing (OIDC, provenance) and staged publishing (`npm stage publish`; a maintainer approves each version with 2FA via `npm stage approve` or npmjs.com); the tag must equal `package.json`'s version. `prepack` cleans `dist/` and rebuilds, so stale compiled files never ship. Check contents with `npm pack --dry-run`.

## Docs

- `CHANGELOG.md` (Keep a Changelog, shipped in the npm package): add user-visible changes under `Unreleased`. `SECURITY.md` states the safety promises; keep it in sync with the safety invariants above.
- `docs/skills.md` lists each agent's skill folders and the skill, container and symlink rules; update it when an adapter's `skills` paths or `adapters/skills.ts` change.
- `docs/development/` holds contributor docs (roadmap, design notes); top-level `docs/*.md` are user docs.
- `docs/lsp.md` lists the LSP files read per agent (opt-in `--lsp`, `adapters/lsp.ts`, `adapters/lsp-claude.ts`); update it when those change.
- `docs/mcp.md` lists every MCP configuration file and key read per client; update it when an adapter's config paths or `mcpServersFor()` (`adapters/config-parsers.ts`) change.
- `docs/package-managers.md` documents package-manager probes (trusted dirs, limits, findings) and the install folders read from disk; update it when `src/probe.ts`, `src/sources/` or their findings change.
- `docs/development/RELEASING.md` is the release runbook (version bump, CHANGELOG, tag, npm stage approval, GitHub draft release); update it when `publish.yml` or the release steps change.
- `docs/development/ROADMAP.md` tracks planned work, a "Not covered" section for known detection gaps, and done items; update it when you add detections or defer work.
- `docs/superpowers/{specs,plans}/` hold design/plan history (dated). README is the user-facing doc; update it when CLI options or catalog entries change.
- `.superpowers/` is gitignored scratch.

---

<!-- fallow:setup-hooks:start -->
## Fallow checks

Use fallow for code-quality, cleanup, and setup tasks in this repository. Fallow checks the changed code before each `git commit` and `git push`. In Claude Code and Codex, a PreToolUse hook from `fallow agent install` runs this check and blocks the command when the verdict is `fail`. When no hook runs the gate, run `fallow audit --format json --quiet --explain --gate-marker agent` before each commit and push. If the verdict is `fail`, fix the reported findings before you try again. A JSON runtime error such as `{ "error": true, ... }` does not block, unless `FALLOW_GATE_STRICT=1` is set.

Audit defaults to `gate=new-only`: only findings introduced by the current changeset affect the verdict. Inherited findings on touched files are reported under `attribution` and annotated with `introduced: false`, but do not block the commit. Set `"audit": { "gate": "all" }` in `.fallowrc.json` to gate every finding in changed files.

The `fallow` skill has the task map and the rules for edits, cleanup, and complexity findings. `fallow agent install` writes that skill. Without skills, read the same task map from `fallow schema` (`task_matrix`).
<!-- fallow:setup-hooks:end -->
