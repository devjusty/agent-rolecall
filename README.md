# Agent Inventory

Find the coding agents and selected developer tools visible on your machine, then see which configuration, skills, hooks, and plugins they leave in your home directory and current project. Agent Inventory is a **read-only, offline scanner**: it reports evidence and potential problems without running discovered agent code.

Requires **Node.js 22 or newer**. This package is not published to npm, so start from a local clone:

```sh
npm install
npm run build
node bin/agent-inventory.mjs
```

Run the CLI **from the project you want to inspect**, using the absolute path to your clone's entry point (the relative `node bin/...` form only works inside the clone):

```sh
cd /path/to/your/project
node /path/to/agent-inventory/bin/agent-inventory.mjs
```

The examples below use the short form for brevity. The scan covers your home directory and the current working directory; it does not walk all projects on your machine. If the package is published to npm later, `npx agent-inventory` will be the corresponding package invocation.

An _illustrative_ terminal report (not output from your machine):

```text
Agent Inventory
Scope: /home/you + /home/you/project

Agents (2)
- Claude Code (installed) via ~/.local/bin/claude
  Plugins: example@marketplace
- fx (footprint)

Developer tools (1)
- Agent Browser (installed) via homebrew

Findings: 1

Summary: 2 agents, 1 developer tool, 1 finding
```

Terminal output shortens your home directory to `~` (the `Scope:` line keeps the full paths), collapses several executable paths to the first one plus `(+N more)`, and, when stdout is a terminal, wraps long plugin, MCP server, and skill lists to the terminal width. Piped output and `--output` files are never wrapped. Wrapping and path shortening apply to the terminal format only.

Plugins found in configuration or plugin directories are listed under their tool (names only; local-path entries show as `[unverified plugin]`). Configured MCP server names are also listed under their owning tool; this reports declarations, not installed or running servers. `--lsp` lists configured language-server names in an LSP-only view.

`installed` means an executable on `PATH` or a recognized installed package was detected. Cline has no executable or package mapping, so it can only appear as `footprint`. `footprint` means only configuration or resource evidence was found; it does **not** establish that the product is installed. A footprint entry says what it rests on, e.g. `footprint: config only` or `footprint: skills only` (JSON: `basis`, a list drawn from `executable`, `package`, `extension`, `config`, `instructions`, `skills`, `plugins`, `hooks`, `rules`, `data`; additive, `schemaVersion` stays 1). A product missing from the report is not proof that it is absent from the computer.

## Usage

```sh
# Show findings beneath the terminal overview
node bin/agent-inventory.mjs --audit

# Focus on part of the inventory (combinable)
node bin/agent-inventory.mjs --agents --skills

# Save reports instead of printing to stdout
node bin/agent-inventory.mjs --format json --output inventory.json
node bin/agent-inventory.mjs --format md --output inventory.md
node bin/agent-inventory.mjs --format html --output inventory.html

node bin/agent-inventory.mjs --help
node bin/agent-inventory.mjs --version
```

| Option                              | Behavior                                                                                                                                                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--format terminal\|json\|md\|html` | Choose the output format; `terminal` is the default.                                                                                                                                                                       |
| `--output PATH`                     | Write the report (focused, if a focus flag is given) to one file instead of stdout.                                                                                                                                        |
| `--audit`                           | Expand findings in terminal output and add per-tool `Skills: N, Hooks: N` counts (zero counts omitted; counted per scope, not deduplicated). JSON, Markdown, and HTML include findings and components without it.          |
| `--agents`                          | Focus: only coding agents.                                                                                                                                                                                                 |
| `--developer-tools`                 | Focus: only developer tools.                                                                                                                                                                                               |
| `--skills`                          | Focus: only skills. The terminal lists each tool's skill names grouped by scope, flags linked, broken-link and missing-`SKILL.md` skills, shows per-tool linked counts and a total of skill entries versus unique sources. |
| `--plugins`                         | Focus: only plugins, grouped by tool and scope.                                                                                                                                                                            |
| `--hooks`                           | Focus: only hooks, grouped by tool and scope.                                                                                                                                                                              |
| `--mcp`                             | Focus: only configured MCP server names, grouped by tool, scope and VS Code profile.                                                                                                                                       |
| `--lsp`                             | Focus: only configured LSP server names. Also the only way LSP configuration is read; see [Configured LSP servers](docs/agents.md#configured-lsp-servers-opt-in---lsp).                                                    |
| `--help` / `--version`              | Print information without scanning. `--help` lists every option, the exit codes and examples; `-help` and `-H` are aliases.                                                                                                |

### Focus flags

Focus flags narrow the report to part of the inventory, in every format, so a focused view can be saved with `--output`. Tool flags (`--agents`, `--developer-tools`) choose which tools appear; component flags (`--skills`, `--plugins`, `--hooks`, `--mcp`, `--lsp`) choose which components appear and keep only tools that have them. The two kinds narrow each other, and flags of the same kind add up:

```sh
node bin/agent-inventory.mjs --agents --skills                    # agents' skills only
node bin/agent-inventory.mjs --skills --mcp                       # skills and MCP servers, any tool
node bin/agent-inventory.mjs --mcp --format md --output mcp.md    # save a focused Markdown report
```

A focused report says so: the terminal, Markdown and HTML show a `View: ...` line, and JSON gets a `view` array (for example `["agents", "skills"]`; absent for a full report, `schemaVersion` stays 1). Findings follow the view: scan-wide findings always show, a tool's findings show in tool views, and in component views only findings about those components show (JSON `kinds` on each finding). A tool whose config cannot be read stays visible in a component view with its warning. Markdown and HTML leave out tables the view excludes; component views show only the Components and Findings tables. The exit code always comes from the full scan, so a focus never hides an incomplete scan. `--audit` expands findings within the active view.

Changed in this version: `--skills` now narrows JSON, Markdown and HTML too and keeps the closing `Summary:` line; `--lsp` is now an LSP-only view instead of adding LSP lines to the full report.

The HTML report is self-contained and can be opened locally. Markdown and HTML include tool, component, comparison, and finding tables. JSON is the machine-readable format. Unknown or incomplete options exit with code `2`; a globally incomplete scan exits with code `1` while still producing a report when possible. Exit code `1` also results when the `--output` file cannot be written (for example, a missing parent directory): the CLI prints `Inventory could not complete.` and no report. `--output` overwrites an existing file without prompting. Individual detector warnings need not make the whole scan fail.

## What it recognizes

Coding agents: Claude Code, OpenCode, Codex, Cursor, Windsurf, Devin, Grok Build, Cline, fx, Crush, Gemini CLI, Antigravity, GitHub Copilot CLI, Goose, Amp, and Kiro. See [Coding agents](docs/agents.md) for detection sources, caveats, and configured MCP coverage.

Developer tools: 9Router, Agent Browser, Archon, Beads, ECC, Fallow, GSD Core, Headroom, Headroom Desktop, Herdr, LM Studio, Oh My OpenAgent, and Ollama. See [Developer tools](docs/developer-tools.md) for detection sources, package mappings, footprint paths, and limitations.

The scan checks supported files and directories for configuration, skills, hooks, plugins, MCP declarations, and rules. It reads bounded configuration data to identify _presence and capability_, not to reproduce settings or command bodies. A skill directory without its expected `SKILL.md` may produce a missing-reference finding, unless it is a container: directories holding skills one to three levels down (for example `~/.claude/skills/synced/<uuid>/<skill>/` or `~/.codex/skills/.system/<skill>/`) are searched and the skills inside are counted. A dot-prefixed directory is reported only when it holds its own `SKILL.md`. Product-specific coverage varies; this is not an exhaustive application, extension, package, or security inventory.

## Reading a report

- **Evidence** (shown in JSON output only, except terminal output falls back to executable path(s) after `via` when `installSources` is empty; Markdown and HTML omit it) records where a signal came from, its detector, scope (`user`, `project`, or `system`), kind, and confidence (`confirmed` or `inferred`). Package evidence and executable evidence can combine with an agent's configuration footprint.
- **Components** are named skills, hooks, plugins, configured MCP servers, or configuration artifacts. An MCP component is only a declaration name; a component marked `unverified` is not proof it will run.
- **Findings** carry `info`, `warning`, or `error` severity. Examples include malformed or unreadable configuration, missing skill references, unavailable package sources, and detector failures. Inspect the message and path rather than treating a count alone as a verdict.
- **Comparison** summarizes each detected tool's presence, capabilities, and counts of its findings by severity; it does not compare raw configuration values.
- **JSON** has `schemaVersion: 1` and top-level `generatedAt`, `scope`, `tools`, `findings`, and `comparison` fields. Use the schema version when consuming it programmatically.

## Trusted directories

Package-manager probes are the only place the scanner runs another program, so it resolves each manager (`brew`, `npm`, `pnpm`, `dpkg-query`, `rpm`) from a short fixed list of system directories instead of trusting `PATH`:

| Directory                        | Typical owner                  |
| -------------------------------- | ------------------------------ |
| `/usr/bin`, `/bin`               | OS package manager             |
| `/usr/local/bin`                 | Manual or system-wide installs |
| `/opt/homebrew/bin`              | Homebrew on Apple Silicon      |
| `/home/linuxbrew/.linuxbrew/bin` | Homebrew on Linux              |

A manager is used only if its binary in one of those directories is an executable regular file whose real path (after resolving symlinks) is still inside a trusted prefix. Corepack shims are rejected. A project-local `node_modules/.bin` or any directory in a repository can therefore never supply the executable. The probe also runs without a shell, from `/`, with a 5 second timeout, a 2 MiB output cap, offline package-manager settings (no update checks, no network, no user or global npm/pnpm config), and a `PATH` limited to the manager's own trusted directory plus the other trusted directories.

What this means in practice:

- **`<manager> not probed (not in trusted dirs)`** (`info`): a package manager is on your `PATH` but not in a trusted directory (for example a per-user install such as `~/.local/bin`). Its installed packages are not queried. Volta and mise executables are also not run; cataloged npm packages managed by them are read directly from documented install paths below.
- **No finding at all:** the manager is not installed anywhere on `PATH`, so there is nothing to probe. For example, `rpm` on a Debian-based machine.
- **`<manager> inventory unavailable`** (`info`): the manager was found but the query failed or timed out.
- **To get package metadata for a manager outside these directories:** install it (or a copy of it) in a trusted directory. The directory list is intentionally not configurable, so an untrusted environment variable or project file cannot widen it.
- nvm, fnm, user-level pnpm global installs, and cataloged Volta/mise npm packages do not need a trusted manager: they are read directly from disk (see below).

## Safety and limitations

- The scan does not execute agent binaries, discovered hooks, plugin scripts, or configuration scripts (including Crush `crushrc`). File inspection is bounded. Any path reached through a symlink — including a symlinked home or project directory, or a dotfile manager's symlinked `~/.claude`-style directory — is skipped **silently, without a finding**, so such setups can appear empty. The one exception is a symlink that is itself an entry in a known skills directory (for example `~/.claude/skills/x -> ../../.agents/skills/x`): its name and raw link target are read as data (the link is never opened), the target is resolved textually, and the skill is listed as `linked` only when the target lies inside a known skill root (`~/.agents/skills`, `~/.config/agents/skills`, a project `.agents/skills`, or the agent's own skills directory) and contains a `SKILL.md`. A dangling link is reported as a missing skill (`broken link` in `--skills`); a link pointing elsewhere gets an `info` finding (`skill-link-outside-roots`) and is shown as an `unverified link`; a link whose target is itself a link is also `unverified`. Dot-named links are ignored.
- The only subprocesses used during a scan are fixed, read-only installed-package metadata queries for Homebrew, npm, pnpm, and (on Linux) dpkg and rpm. They run without a shell, with time and output limits and offline settings, using trusted system installation paths rather than project-local package-manager shims.
- Package managers are resolved only from the [trusted directories](#trusted-directories), and corepack shims are rejected. The scanner does not run Volta, mise, or Corepack; cataloged npm packages installed through Volta or mise can still appear with `via volta` or `via mise`. Volta package images are under `$VOLTA_HOME/tools/image/packages/<package>` (default `~/.volta` on Unix, `%LOCALAPPDATA%/Volta` on Windows); package manifests are under `lib/node_modules/<package>` on Unix and `node_modules/<package>` on Windows for npm, with an additional `lib/node_modules/<package>` check for Windows Yarn globals. Mise's legacy npm installs are under `$MISE_INSTALLS_DIR` or its data-directory `installs` subdirectory. Root precedence is `MISE_INSTALLS_DIR`, `MISE_DATA_DIR/installs`, `$XDG_DATA_HOME/mise/installs` (Unix and Windows), then `%LOCALAPPDATA%/mise/installs` on Windows or `~/.local/share/mise/installs` on Unix. Mise backend directories kebab-case package names (for example, `@openai/codex` uses `npm-openai-codex`), while package manifests retain the original scoped name. Mise scans the first 64 lexicographically sorted version directories per cataloged package. Corepack packages and mise's experimental identity layout are not covered. nvm, fnm, and user-level pnpm global installs are also read directly from disk: nvm (`$NVM_DIR`, `~/.nvm`, `$XDG_CONFIG_HOME/nvm`), fnm (`$FNM_DIR`, `$XDG_DATA_HOME/fnm`, `~/.local/share/fnm`, `~/.fnm`, and on macOS `~/Library/Application Support/fnm`), and pnpm (`$PNPM_HOME`, `$XDG_DATA_HOME/pnpm`, `~/.local/share/pnpm`, and on macOS `~/Library/pnpm`). Roots that are symlinks, or reached through a symlink, are not followed. On Windows, package-manager probes are skipped because common manager shims require a shell; filesystem and PATH inspection remain available.
- Reports omit parsed configuration values and apply redaction to sensitive-looking names and paths. **Redaction is best-effort, not a guarantee**: paths, filenames, and tool names may still reveal local information. Every format prints a scope line with your full home and working-directory paths, which usually contain your username. Review reports before sharing or uploading them.
- A malformed or unreadable input generally produces a finding while other detectors continue. Scans are limited to known locations, bounded files and directory listings, the current project's working directory, and recognized package identifiers; absence of evidence is not evidence of absence.

## Development

```sh
npm install
npm run build
npm test
node bin/agent-inventory.mjs --help
```

The CLI is defined in `src/cli.ts`; the curated product/package mappings live in `src/catalog.ts`, agent-specific filesystem checks in `src/adapters/`, package metadata readers in `src/sources/`, and output formats in `src/render/`. Tests live in `test/`. `npm test` builds the TypeScript project and runs the compiled Node test suite.
