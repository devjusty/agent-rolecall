# Agent Rolecall

Find the coding agents and selected developer tools visible on your machine, then see which configuration, skills, hooks, and plugins they leave in your home directory and current project. Agent Rolecall is a **read-only, offline scanner**: it reports evidence and potential problems without running discovered agent code.

Requires **Node.js 22 or newer**. Run it **from the project you want to inspect**:

```sh
cd /path/to/your/project
npx agent-rolecall
```

Or install it globally:

```sh
npm install --global agent-rolecall
agent-rolecall
```

The scan covers your home directory and the current project. For tools that look upward, project files are read in the current directory and each parent up to the repository root (the nearest folder with `.git`); without a `.git` at or below home, only the current directory is used. Some tools, such as Cline and Crush, still read project files only in the current directory. The scan does not walk all projects on your machine.

Example terminal output (your agents, tools and paths will differ):

```text
Agent Rolecall: ~ + ~/project

Agents: 1 installed, 1 config only
  - Claude Code  ~/.local/bin/claude
      Plugins   example
      MCP       user: context7
                project: fallow
  - fx           config only

Developer tools: 1 installed
  - Agent Browser  homebrew

Summary: 2 agents, 1 developer tool, 1 finding. Run with --audit to see the findings.
```

Each section lists installed tools first, then tools found only through configuration (`config only`), each by name, with where an installed tool comes from (its package managers, else its launcher) in an aligned column. Shared skill folders no tool claims are listed under `Unattributed`. Plugin names drop their `@marketplace` or `@version` suffix; `--audit` shows them in full.

When stdout is an interactive terminal, installed tools are marked `✓` and config-only ones `○`, with colour; set `NO_COLOR` (or use `TERM=dumb`) to turn colour off. Piped output and `--output` files are plain text, marked `-`. Terminal output shortens your home directory to `~`, collapses several executable paths to the first one plus `(+N more)`, and, when stdout is a terminal, wraps long plugin, MCP server, and skill lists to the terminal width. Piped output and `--output` files are never wrapped. Wrapping and path shortening apply to the terminal format only. While scanning, a `Roll call: checking who's here in ~ and ~/your/project...` line (the home folder and current directory it scans) is shown on stderr when stderr is a terminal, and erased before the report prints; redirected stderr never receives it.

Plugins found in configuration or plugin directories are listed under their tool (names only; local-path entries show as `[unverified plugin]`). Configured MCP server names are also listed under their owning tool; this reports declarations, not installed or running servers. `--lsp` lists configured language-server names in an LSP-only view.

`installed` means an executable on `PATH` or a recognized installed package was detected. Cline and GitHub Copilot in VS Code have no executable or package mapping, so they can only appear as `footprint`. `footprint` means only configuration or resource evidence was found; it does **not** establish that the product is installed. `--audit` shows what an entry rests on in its `Evidence` line, e.g. `config, skills` (JSON: `basis`, a list drawn from `executable`, `package`, `extension`, `config`, `instructions`, `skills`, `plugins`, `hooks`, `rules`, `data`; additive, `schemaVersion` stays 1). A product missing from the report is not proof that it is absent from the computer.

## Usage

```sh
# Show findings beneath the terminal overview
agent-rolecall --audit

# Focus on part of the inventory (combinable)
agent-rolecall --agents --skills

# Save reports instead of printing to stdout
agent-rolecall --format json --output inventory.json
agent-rolecall --format md --output inventory.md
agent-rolecall --format html --output inventory.html

agent-rolecall --help
agent-rolecall --version
```

| Option                              | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--format terminal\|json\|md\|html` | Choose the output format; `terminal` is the default.                                                                                                                                                                                                                                                                                                                                                                       |
| `--output PATH`                     | Write the report (focused, if a focus flag is given) to one file instead of stdout.                                                                                                                                                                                                                                                                                                                                        |
| `--audit`                           | List the findings in terminal output, each with a suggested fix, and add per-tool `Evidence` (what the detection rests on) and `Counts` (skills and hooks; zero counts omitted; counted per scope, not deduplicated) lines, and full plugin names. `npm` names the Node.js installs that hold the package, e.g. `npm (system, nvm v24.18.0 on PATH)`. JSON, Markdown, and HTML include findings and components without it. |
| `--agents`                          | Focus: only coding agents.                                                                                                                                                                                                                                                                                                                                                                                                 |
| `--developer-tools`                 | Focus: only developer tools.                                                                                                                                                                                                                                                                                                                                                                                               |
| `--skills`                          | Focus: only skills. The terminal lists each tool's skill names grouped by scope, flags linked, broken-link and missing-`SKILL.md` skills, shows per-tool linked counts and a total of skill entries versus unique sources. See [Skills](docs/skills.md).                                                                                                                                                                   |
| `--plugins`                         | Focus: only plugins, grouped by tool and scope.                                                                                                                                                                                                                                                                                                                                                                            |
| `--hooks`                           | Focus: only hooks, grouped by tool and scope.                                                                                                                                                                                                                                                                                                                                                                              |
| `--mcp`                             | Focus: only configured MCP server names, grouped by tool, scope and VS Code profile.                                                                                                                                                                                                                                                                                                                                       |
| `--lsp`                             | Focus: only configured LSP server names. Also the only way LSP configuration is read; see [LSP servers](docs/lsp.md).                                                                                                                                                                                                                                                                                                      |
| `--help` / `--version`              | Print information without scanning. `--help` lists every option, the exit codes and examples; `-help` and `-H` are aliases.                                                                                                                                                                                                                                                                                                |

### Focus flags

Focus flags narrow the report to part of the inventory, in every format, so a focused view can be saved with `--output`. Tool flags (`--agents`, `--developer-tools`) choose which tools appear (Warp, Grok Build and Devin Desktop are both, so either one includes them); component flags (`--skills`, `--plugins`, `--hooks`, `--mcp`, `--lsp`) choose which components appear and keep only tools that have them. The two kinds narrow each other, and flags of the same kind add up:

```sh
agent-rolecall --agents --skills                    # agents' skills only
agent-rolecall --skills --mcp                       # skills and MCP servers, any tool
agent-rolecall --mcp --format md --output mcp.md    # save a focused Markdown report
```

A focused report says so: the terminal, Markdown and HTML show a `View: ...` line, and JSON gets a `view` array (for example `["agents", "skills"]`; absent for a full report, `schemaVersion` stays 1). Findings follow the view: scan-wide findings always show, a tool's findings show in tool views, and in component views only findings about those components show (JSON `kinds` on each finding). A tool whose config cannot be read stays visible in a component view with its warning. Markdown and HTML leave out tables the view excludes; component views show only the Components and Findings tables. The exit code always comes from the full scan, so a focus never hides an incomplete scan. `--audit` expands findings within the active view.

The HTML report is self-contained and can be opened locally. Markdown and HTML include tool, component, comparison, and finding tables. JSON is the machine-readable format. Unknown or incomplete options exit with code `2`; a globally incomplete scan exits with code `1` while still producing a report when possible. Exit code `1` also results when the `--output` file cannot be written (for example, a missing parent directory): the CLI prints `Inventory could not complete.` and no report. `--output` overwrites an existing file without prompting. Individual detector warnings need not make the whole scan fail.

## What it recognizes

Coding agents: Claude Code, Claude Desktop, OpenCode, OpenCode Desktop, Codex, Grok Build (formerly Cursor), Grok Build Agent CLI (formerly Cursor CLI), Devin Desktop (formerly Windsurf), Devin CLI, Grok Build CLI, Cline, fx, Crush, Gemini CLI, Antigravity app (2.0, or IDE before 2.0), Antigravity IDE, Antigravity CLI, GitHub Copilot CLI, GitHub Copilot in VS Code, Goose, Amp, Kiro, and Warp. Warp, Grok Build (formerly Cursor) and Devin Desktop (formerly Windsurf) are also developer tools. See [Coding agents](docs/agents.md) for detection sources and caveats, and [MCP servers](docs/mcp.md) for which MCP configuration files are read.

Developer tools: 9Router, Agent Browser, Archon, Beads, Caveman, CodeRabbit CLI, ECC, Fabric, Fallow, GSD Core, Headroom, Headroom Desktop, Herdr, Impeccable, LM Studio, Oh My OpenAgent (OmO), Ollama, Promptfoo, React Doctor, and Visual Studio Code (and Insiders). See [Developer tools](docs/developer-tools.md) for detection sources, package mappings, footprint paths, and limitations.

The scan checks supported files and directories for configuration, skills, hooks, plugins, MCP declarations, and rules. It reads bounded configuration data to identify _presence and capability_, not to reproduce settings or command bodies. Skill folders, containers of skills, and symlinked skills are covered in [Skills](docs/skills.md). Product-specific coverage varies; this is not an exhaustive application, extension, package, or security inventory.

## Reading a report

- **Evidence** (shown in JSON output only, except that terminal output shows a tool's executable path when `installSources` is empty, and `--audit` lists the kinds of evidence; Markdown and HTML omit it) records where a signal came from, its detector, scope (`user`, `project`, or `system`), kind, and confidence (`confirmed` or `inferred`). Package evidence and executable evidence can combine with an agent's configuration footprint.
- **Components** are named skills, hooks, plugins, configured MCP servers, or configuration artifacts. An MCP component is only a declaration name; a component marked `unverified` is not proof it will run. One marked `(off)` (JSON: `disabled: true`) is turned off in the tool's own configuration; this is read only for Claude Code, Codex, the Grok Build CLI, and MCP servers in [several other clients](docs/mcp.md#where-servers-are-read), so a missing mark does not prove a component is on.
- **Findings** carry `info`, `warning`, or `error` severity. Examples include malformed or unreadable configuration, an [MCP server whose program is missing](docs/mcp.md#findings), a launcher link whose program is gone (`dead-launcher`), a tool installed by two package managers, the same [plugin](docs/agents.md#duplicate-plugins) or [skill](docs/skills.md#findings) twice in one tool, unavailable package sources, and detector failures. Each one has a suggested fix (JSON: `suggestion`), which agent-rolecall never carries out. The terminal, Markdown and HTML list the most serious first. Inspect the message and path rather than treating a count alone as a verdict. A problem in a file that several tools read (such as a malformed project `.mcp.json`) is reported once, naming each tool (JSON: `toolIds`, a sorted list; absent for scan-wide findings).
- **Comparison** summarizes each detected tool's presence, capabilities, and counts of its findings by severity; it does not compare raw configuration values.
- **JSON** has `schemaVersion: 1` and top-level `generatedAt`, `scope`, `tools`, `findings`, and `comparison` fields, plus `node` ([which Node.js ran the scan](docs/package-managers.md#which-nodejs-is-in-use), and the others version managers keep). Use the schema version when consuming it programmatically. A tool's `category` is `agent` or `developer-tool`; a tool that is both also has `alsoCategory`.

## Ask your coding agent

agent-rolecall's JSON report is meant for programs, so a coding agent can read it for you. Paste this into Claude Code, Codex or any agent that can run commands:

```text
Run `npx agent-rolecall --format json` and read the JSON report. Don't change any files. Tell me:
1. which coding agents and developer tools are installed, and which only left configuration behind;
2. each finding, most serious first, with its suggested fix;
3. any tool installed with npm only in a Node.js version that is not on my PATH (finding `package-not-on-path`).
```

Add a focus flag such as `--mcp` or `--skills` to ask about one kind of component.

## Package managers

Installed packages count as install evidence for cataloged tools. Homebrew, npm, pnpm, and (on Linux) dpkg and rpm are queried with one fixed, read-only command each, using only managers found in a short list of trusted system directories (`/usr/bin`, `/bin`, `/usr/local/bin`, `/opt/homebrew/bin`, `/home/linuxbrew/.linuxbrew/bin`), never from `PATH` or a project. nvm, fnm, pnpm global homes, Volta, mise (npm backend and mise's own Node.js), asdf, nodenv, nvm-windows, and on Windows the `%APPDATA%\npm` prefix are read from disk without running anything. On Windows no manager is probed.

Common findings: `<manager> not probed (not in trusted dirs)` when a manager is on your `PATH` outside those directories (on Windows, `no manager is run on Windows`), and `<manager> inventory unavailable` (with `(timed out)` or `(output too large)` when known) when a query fails. See [Package managers](docs/package-managers.md) for the trusted directories, probe limits, install roots read from disk, findings, and what is not covered.

## Safety and limitations

- The scan does not execute agent binaries, discovered hooks, plugin scripts, or configuration scripts (including Crush `crushrc`). File inspection is bounded. Any path reached through a symlink — including a symlinked home or project directory, or a dotfile manager's symlinked `~/.claude`-style directory — is skipped **silently, without a finding**, so such setups can appear empty. Symlink names and raw targets are read as data, never opened, in three cases: a symlink that is itself an entry in a skills folder (verified only when the target lies inside a known skill root; see [Symlinked skills](docs/skills.md#symlinked-skills)); a folder on `PATH` that is a link, with at most one further link from that target; and the native launcher links of Claude Code, the Devin CLI (also its `current` version link), the Grok Build Agent CLI, and the Grok Build CLI.
- The only subprocesses used during a scan are fixed, read-only installed-package metadata queries for Homebrew, npm, pnpm, and (on Linux) dpkg and rpm. They run without a shell, with time and output limits and offline settings, using trusted system installation paths rather than project-local package-manager shims.
- Package managers are resolved only from trusted system directories, and Corepack shims are rejected. The scanner does not run Volta, mise, or Corepack. It reads the install folders listed under [Package managers](#package-managers) from disk; Corepack-managed packages are not inventoried. Roots that are symlinks, or reached through a symlink, are not followed. See [Package managers](docs/package-managers.md).
- Reports omit parsed configuration values and apply redaction to sensitive-looking names and paths. **Redaction is best-effort, not a guarantee**: paths, filenames, and tool names may still reveal local information. JSON, Markdown, and HTML print a scope line with your full home and working-directory paths, which usually contain your username. Terminal output shortens home to `~`. Review reports before sharing or uploading them.
- A malformed or unreadable input generally produces a finding while other detectors continue. Scans are limited to known locations, bounded files and directory listings, the current project (and, for tools that look upward, parent folders up to the repository root), and recognized package identifiers; absence of evidence is not evidence of absence.

## Development

```sh
pnpm install
npm run build
npm test
node bin/agent-rolecall.mjs --help
```

The CLI is defined in `src/cli.ts`; the curated product/package mappings live in `src/catalog.ts`, agent-specific filesystem checks in `src/adapters/`, package metadata readers in `src/sources/`, and output formats in `src/render/`. Tests live in `test/`. `npm test` builds the TypeScript project and runs the compiled Node test suite.

See the [contributor checklist](docs/development/CONTRIBUTING.md) for detector changes and verification commands.

### Releasing

Releases publish from GitHub Actions (`.github/workflows/publish.yml`) on a `v*` tag, with npm trusted publishing (no stored npm token) and staged publishing: each version goes live only after a maintainer approves it with 2FA, and the workflow drafts the matching GitHub release. The full steps, from the terminal or from github.com and npmjs.com, are in [docs/development/RELEASING.md](docs/development/RELEASING.md).

## License

MIT
