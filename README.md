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

An *illustrative* terminal report (not output from your machine):

```text
Agent Inventory
Scope: /home/you + /home/you/project

Agents
- Claude Code (installed) via npm
- fx (footprint)

Developer tools
- Agent Browser (installed) via homebrew

Findings: 1
```

`installed` means an executable on `PATH` or a recognized installed package was detected. Cline has no executable or package mapping, so it can only appear as `footprint`. `footprint` means only configuration or resource evidence was found; it does **not** establish that the product is installed. A product missing from the report is not proof that it is absent from the computer.

## Usage

```sh
# Show findings beneath the terminal overview
node bin/agent-inventory.mjs --audit

# Save reports instead of printing to stdout
node bin/agent-inventory.mjs --format json --output inventory.json
node bin/agent-inventory.mjs --format md --output inventory.md
node bin/agent-inventory.mjs --format html --output inventory.html

node bin/agent-inventory.mjs --help
node bin/agent-inventory.mjs --version
```

| Option | Behavior |
| --- | --- |
| `--format terminal\|json\|md\|html` | Choose the output format; `terminal` is the default. |
| `--output PATH` | Write the report to one file instead of stdout. |
| `--audit` | Expand findings in terminal output. JSON, Markdown, and HTML include findings without it. |
| `--help` / `--version` | Print information without scanning. |

The HTML report is self-contained and can be opened locally. Markdown and HTML include tool, component, comparison, and finding tables. JSON is the machine-readable format. Unknown or incomplete options exit with code `2`; a globally incomplete scan exits with code `1` while still producing a report when possible. Exit code `1` also results when the `--output` file cannot be written (for example, a missing parent directory): the CLI prints `Inventory could not complete.` and no report. `--output` overwrites an existing file without prompting. Individual detector warnings need not make the whole scan fail.

## What it recognizes

Agent adapters inspect known user and project configuration locations and, where applicable, an executable on `PATH`. Package-source detection recognizes **only** the identifiers in this curated catalog:

| Coding agent | Executable checked | Recognized installed package metadata |
| --- | --- | --- |
| Claude Code | `claude` | npm/pnpm `@anthropic-ai/claude-code` |
| OpenCode | `opencode` | npm/pnpm `opencode-ai`; Homebrew formula `opencode` |
| Codex | `codex` | npm/pnpm `@openai/codex`; Homebrew cask `codex` |
| Cursor | `cursor` | Homebrew cask `cursor`; dpkg/rpm `cursor` |
| Windsurf | `windsurf` | Homebrew cask `windsurf`; dpkg/rpm `windsurf` |
| Devin | `devin` | — |
| Grok Build | `grok` | — |
| Cline | — | — |
| fx | `fx` | Homebrew formula `fx-agent` |
| Crush | `crush` | npm/pnpm `@charmland/crush`; Homebrew formula `crush` |
| Gemini CLI | `gemini` | npm/pnpm `@google/gemini-cli`; Homebrew formula `gemini-cli` |
| Antigravity | `agy` | Homebrew casks `antigravity`, `antigravity-cli`, `antigravity-ide`; dpkg/rpm `antigravity` |

| Developer tool | Executable checked | Recognized installed package metadata |
| --- | --- | --- |
| Herdr | `herdr` | Homebrew formula `herdr` |
| Agent Browser | `agent-browser` | npm/pnpm `agent-browser`; Homebrew formula `agent-browser` |

An em dash means this scanner has **no package mapping or executable check** for that entry, not that the product cannot be installed another way. In particular, the `libfx` npm SDK is not treated as the fx CLI, and the `fx` Homebrew/npm packages (the `antonmedv/fx` JSON viewer) are excluded. A bare `fx` executable on `PATH` or shared-convention files (`AGENTS.md`, `.mcp.json`, `~/.agents/skills`, `.agents/skills`) only corroborate `fx` when fx-specific configuration (`~/.fx/` or `$FX_HOME`, `.fx.json`, or `.fx/skills`) or the `fx-agent` Homebrew formula is present; otherwise a bare `fx` executable emits an `info` finding (`ambiguous-executable`) without claiming the coding agent. Configuration-only detection still applies where an agent adapter has known paths. An unattributed `.agents/skills` project directory can appear separately as an **inferred** generic resource; it is not an identified agent installation. Antigravity checks `~/.gemini/antigravity-cli/`, `~/.gemini/config/`, and `~/.gemini/antigravity/` (rather than claiming shared `.agents/` project directories) to avoid attributing shared workspace files solely to Antigravity.

The scan checks supported files and directories for configuration, skills, hooks, plugins, and rules. It reads bounded configuration data to identify *presence and capability*, not to reproduce settings or command bodies. A skill directory without its expected `SKILL.md` may produce a missing-reference finding. Product-specific coverage varies; this is not an exhaustive application, extension, package, or security inventory.

## Reading a report

- **Evidence** (shown in JSON output only, except terminal output falls back to executable path(s) after `via` when `installSources` is empty; Markdown and HTML omit it) records where a signal came from, its detector, scope (`user`, `project`, or `system`), kind, and confidence (`confirmed` or `inferred`). Package evidence and executable evidence can combine with an agent's configuration footprint.
- **Components** are named skills, hooks, plugins, or configuration artifacts. A component marked `unverified` is a reference or declaration, not proof it will run.
- **Findings** carry `info`, `warning`, or `error` severity. Examples include malformed or unreadable configuration, missing skill references, unavailable package sources, and detector failures. Inspect the message and path rather than treating a count alone as a verdict.
- **Comparison** summarizes each detected tool's presence, capabilities, and counts of its findings by severity; it does not compare raw configuration values.
- **JSON** has `schemaVersion: 1` and top-level `generatedAt`, `scope`, `tools`, `findings`, and `comparison` fields. Use the schema version when consuming it programmatically.

## Safety and limitations

- The scan does not execute agent binaries, discovered hooks, plugin scripts, or configuration scripts (including Crush `crushrc`). File inspection is bounded. Any path reached through a symlink — including a symlinked home or project directory, or a dotfile manager's symlinked `~/.claude`-style directory — is skipped **silently, without a finding**, so such setups can appear empty.
- The only subprocesses used during a scan are fixed, read-only installed-package metadata queries for Homebrew, npm, pnpm, and (on Linux) dpkg and rpm. They run without a shell, with time and output limits and offline settings, using trusted system installation paths rather than project-local package-manager shims.
- Package managers are resolved only from `/usr/bin`, `/bin`, `/usr/local/bin`, `/opt/homebrew/bin`, and `/home/linuxbrew/.linuxbrew/bin`, and corepack shims are rejected. Managers installed through Volta, mise, or corepack are therefore unavailable as package sources, so a tool installed that way can appear `installed` (via `PATH`) with no `via` source. nvm, fnm, and user-level pnpm global installs are instead read directly from disk, without running anything: nvm (`$NVM_DIR`, `~/.nvm`, `$XDG_CONFIG_HOME/nvm`), fnm (`$FNM_DIR`, `$XDG_DATA_HOME/fnm`, `~/.local/share/fnm`, `~/.fnm`, and on macOS `~/Library/Application Support/fnm`), and pnpm (`$PNPM_HOME`, `$XDG_DATA_HOME/pnpm`, `~/.local/share/pnpm`, and on macOS `~/Library/pnpm`). Roots that are symlinks, or reached through a symlink, are not followed. On Windows, package-manager probes are skipped because common manager shims require a shell; filesystem and PATH inspection remain available.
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
