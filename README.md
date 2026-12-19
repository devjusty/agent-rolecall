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

Plugins found in configuration or plugin directories are listed under their tool (names only; local-path entries show as `[unverified plugin]`). Configured MCP server names are also listed under their owning tool; this reports declarations, not installed or running servers.

`installed` means an executable on `PATH` or a recognized installed package was detected. Cline has no executable or package mapping, so it can only appear as `footprint`. `footprint` means only configuration or resource evidence was found; it does **not** establish that the product is installed. A footprint entry says what it rests on, e.g. `footprint: config only` or `footprint: skills only` (JSON: `basis`, a list drawn from `executable`, `package`, `extension`, `config`, `instructions`, `skills`, `plugins`, `hooks`, `rules`, `data`; additive, `schemaVersion` stays 1). A product missing from the report is not proof that it is absent from the computer.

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

| Option                              | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--format terminal\|json\|md\|html` | Choose the output format; `terminal` is the default.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `--output PATH`                     | Write the report to one file instead of stdout.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `--audit`                           | Expand findings in terminal output and add per-tool `Skills: N, Hooks: N` counts (zero counts omitted; counted per scope, not deduplicated). JSON, Markdown, and HTML include findings and components without it.                                                                                                                                                                                                                                                                            |
| `--skills`                          | Replace the terminal agent and developer-tool lists with a "Skills" section listing each tool's skill names grouped by scope (`user`, `project`), with linked, broken-link and missing-`SKILL.md` skills flagged, per-tool linked counts, and a closing total of skill entries versus unique skill sources. The findings count is kept (add `--audit` to expand them); the closing `Summary:` line is omitted. Other formats already list every skill as a component, so they are unchanged. |
| `--help` / `--version`              | Print information without scanning.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

The HTML report is self-contained and can be opened locally. Markdown and HTML include tool, component, comparison, and finding tables. JSON is the machine-readable format. Unknown or incomplete options exit with code `2`; a globally incomplete scan exits with code `1` while still producing a report when possible. Exit code `1` also results when the `--output` file cannot be written (for example, a missing parent directory): the CLI prints `Inventory could not complete.` and no report. `--output` overwrites an existing file without prompting. Individual detector warnings need not make the whole scan fail.

## What it recognizes

Agent adapters inspect known user and project configuration locations and, where applicable, an executable on `PATH`. Package-source detection recognizes **only** the identifiers in this curated catalog:

| Coding agent       | Executable checked | Recognized installed package metadata                                                      |
| ------------------ | ------------------ | ------------------------------------------------------------------------------------------ |
| Claude Code        | `claude`           | npm/pnpm `@anthropic-ai/claude-code`                                                       |
| OpenCode           | `opencode`         | npm/pnpm `opencode-ai`; Homebrew formula `opencode`                                        |
| Codex              | `codex`            | npm/pnpm `@openai/codex`; Homebrew cask `codex`                                            |
| Cursor             | `cursor`           | Homebrew cask `cursor`; dpkg/rpm `cursor`                                                  |
| Windsurf           | `windsurf`         | Homebrew cask `windsurf`; dpkg/rpm `windsurf`                                              |
| Devin              | `devin`            | —                                                                                          |
| Grok Build         | `grok`             | —                                                                                          |
| Cline              | —                  | —                                                                                          |
| fx                 | `fx`               | Homebrew formula `fx-agent`                                                                |
| Crush              | `crush`            | npm/pnpm `@charmland/crush`; Homebrew formula `crush`                                      |
| Gemini CLI         | `gemini`           | npm/pnpm `@google/gemini-cli`; Homebrew formula `gemini-cli`                               |
| Antigravity        | `agy`              | Homebrew casks `antigravity`, `antigravity-cli`, `antigravity-ide`; dpkg/rpm `antigravity` |
| GitHub Copilot CLI | — (see note)       | npm/pnpm `@github/copilot`; Homebrew cask `copilot-cli`                                    |
| Goose              | — (see note)       | Homebrew formula `block-goose-cli`                                                         |
| Amp                | `amp`              | npm/pnpm `@sourcegraph/amp`, `@ampcode/cli`                                                |
| Kiro               | `kiro-cli`         | —                                                                                          |

| Developer tool                                                                                    | Executable checked                  | Recognized installed package metadata                      |
| ------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------- |
| 9Router ([decolua/9router](https://github.com/decolua/9router))                                   | `9router`                           | npm/pnpm `9router`                                         |
| Agent Browser ([vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser))         | `agent-browser`                     | npm/pnpm `agent-browser`; Homebrew formula `agent-browser` |
| Archon ([coleam00/Archon](https://github.com/coleam00/Archon))                                    | `archon`                            | Homebrew formula `archon` (tap `coleam00/archon`)          |
| Beads ([gastownhall/beads](https://github.com/gastownhall/beads))                                 | `bd`                                | npm/pnpm `@beads/bd`; Homebrew formula `beads`             |
| ECC ([affaan-m/ECC](https://github.com/affaan-m/ECC))                                             | `ecc-install`, `ecc-universal`      | npm/pnpm `ecc-universal`                                   |
| Fallow                                                                                            | `fallow`                            | npm/pnpm `fallow`                                          |
| GSD Core ([open-gsd/gsd-core](https://github.com/open-gsd/gsd-core))                              | `gsd-core`, `gsd-tools`             | npm/pnpm `@opengsd/gsd-core`                               |
| Headroom ([headroomlabs-ai/headroom](https://github.com/headroomlabs-ai/headroom))                | `headroom`                          | —                                                          |
| Headroom Desktop ([gglucass/headroom-desktop](https://github.com/gglucass/headroom-desktop))      | `headroom-desktop`                  | Homebrew cask `headroom`; dpkg `headroom`                  |
| Herdr ([herdrdev/herdr](https://github.com/herdrdev/herdr))                                       | `herdr`                             | Homebrew formula `herdr`                                   |
| LM Studio                                                                                         | `lms`                               | Homebrew cask `lm-studio`                                  |
| Oh My OpenAgent ([code-yeongyu/oh-my-openagent](https://github.com/code-yeongyu/oh-my-openagent)) | `oh-my-openagent`, `oh-my-opencode` | npm/pnpm `oh-my-openagent`, `oh-my-opencode`               |
| Ollama                                                                                            | `ollama`                            | Homebrew formula `ollama`; Homebrew cask `ollama-app`      |

An em dash means this scanner has **no package mapping or executable check** for that entry, not that the product cannot be installed another way. In particular, the `libfx` npm SDK is not treated as the fx CLI, and the `fx` Homebrew/npm packages (the `antonmedv/fx` JSON viewer) are excluded. A bare `fx` executable on `PATH` or shared-convention files (`AGENTS.md`, `.mcp.json`, `~/.agents/skills`, `.agents/skills`) only corroborate `fx` when fx-specific configuration (`~/.fx/` or `$FX_HOME`, `.fx.json`, or `.fx/skills`) or the `fx-agent` Homebrew formula is present; otherwise a bare `fx` executable emits an `info` finding (`ambiguous-executable`) without claiming the coding agent. Configuration-only detection still applies where an agent adapter has known paths. Shared skill roots (`~/.agents/skills`, `~/.config/agents/skills`, and a project `.agents/skills`) appear separately as one **inferred** "Unattributed agent resources" entry, because several agents read them; it is not an identified agent installation. Skills there are scanned like any skills directory (containers and symlinks included), and a skill linked into an agent's own directory is counted once in the `--skills` unique total. Antigravity checks `~/.gemini/antigravity-cli/`, `~/.gemini/config/`, and `~/.gemini/antigravity/` (rather than claiming shared `.agents/` project directories) to avoid attributing shared workspace files solely to Antigravity.

GitHub Copilot CLI and Goose have no executable check because the bare names collide with unrelated tools (the AWS Copilot CLI `copilot`; the pressly `goose` database-migration tool, whose Homebrew formula is also `goose`). They are found by package metadata or configuration (`~/.copilot/`; `~/.config/goose/config.yaml` and `recipes/`, project `.goose/`). Goose's YAML config is checked for existence only. Amp checks `~/.config/amp/` and project `.amp/` and does not claim the shared `.agents/skills`, `~/.config/agents/skills` or `.claude/skills` roots. Kiro checks `~/.kiro/` and project `.kiro/` (settings, skills, hooks, steering) and the `kiro-cli` executable; the `kiro` IDE launcher is not probed.

Ollama and LM Studio (local model runtimes, reported as developer tools) are also detected as footprints: `~/.ollama/` (or an absolute `$OLLAMA_MODELS`, or the Linux service directory `/usr/share/ollama/.ollama`) and `~/.lmstudio/` (or the older `~/.cache/lm-studio/`). Model files are never read. LM Studio's `lms` CLI is normally installed under `~/.lmstudio/bin` and may not be on `PATH`, so the footprint is the main signal there.

ECC is also detected as a footprint from its install state (`~/.claude/ecc/install-state.json`, project `.claude/ecc/install-state.json`), `~/.claude/rules/ecc/`, or `~/.ecc/`. The bare `ecc` executable is not checked because the name is too generic.

Fallow is detected by its `fallow` executable or npm/pnpm package, and by project-root `.fallowrc.json`, `.fallowrc.jsonc`, `fallow.toml`, or `.fallow.toml` configuration. The `.fallow/` cache and separate `fallow-mcp` package are not counted.

Oh My OpenAgent is also detected as a footprint from `omo.json[c]` in `~/.omo/` or project `.omo/`, or legacy `oh-my-openagent.json[c]` / `oh-my-opencode.json[c]` in `~/.config/opencode/` or project `.opencode/`.

9Router is also detected as a footprint from `~/.9router/` (a custom `DATA_DIR` is not followed).

Headroom is a Python (`pip`) tool and this scanner has no pip source, so it is detected by the `headroom` executable or the `~/.headroom/` footprint (a custom `HEADROOM_WORKSPACE_DIR` is not followed). The `headroom-ai` npm package is the TypeScript SDK only (no CLI) and is deliberately not mapped.

Headroom Desktop (the tray app) is a separate entry from the Headroom CLI. It is also detected as a footprint from `<data dir>/Headroom` (`~/.local/share` or an absolute `$XDG_DATA_HOME` on Linux; `~/Library/Application Support` on macOS; Windows is not checked). The app also writes `~/.headroom/`, which this scanner attributes to the Headroom CLI, so that directory cannot tell the two apart. The `headroom-desktop` executable name and the dpkg name `headroom` come from the app's Tauri build config and were not verified against a real install.

Archon is also detected as a footprint from `$ARCHON_HOME` (absolute only; default `~/.archon/`) or a project `.archon/` directory. The unrelated npm package `archon` is deliberately not mapped, and the Homebrew formula name is not verified against an install.

Beads is also detected as a project footprint from `.beads/` in the working directory (or an absolute `$BEADS_DIR`). A cloned repository can ship `.beads/`, so this shows as `footprint`, not `installed`.

GSD Core is also detected as a footprint from the `gsd-file-manifest.json` its installer writes into a runtime config directory (`~/.claude`, `~/.codex`, `~/.config/opencode`, `~/.opencode`, `~/.config/kilo`, `~/.kilo`, `~/.copilot`, or project `.claude`/`.codex`/`.opencode`). A project `.planning/` directory is not used as evidence. Custom config dirs (`CLAUDE_CONFIG_DIR` and similar) are not followed.

The scan checks supported files and directories for configuration, skills, hooks, plugins, MCP declarations, and rules. It reads bounded configuration data to identify _presence and capability_, not to reproduce settings or command bodies. A skill directory without its expected `SKILL.md` may produce a missing-reference finding, unless it is a container: directories holding skills one to three levels down (for example `~/.claude/skills/synced/<uuid>/<skill>/` or `~/.codex/skills/.system/<skill>/`) are searched and the skills inside are counted. A dot-prefixed directory is reported only when it holds its own `SKILL.md`. Product-specific coverage varies; this is not an exhaustive application, extension, package, or security inventory.

### Configured MCP servers

MCP components report **configured server names only**. They do not show whether packages are installed, servers are running, or declarations work at runtime. The scanner never starts a server, runs its configured command, contacts a remote endpoint, or reports command arguments, URLs, headers, or environment values. Components retain the source scope; VS Code saved profiles also retain their profile label. JSON, Markdown, and HTML use the common component output; terminal output groups names by host, scope, and profile. `--skills` remains a skills-only view.

Supported configuration includes:

- **Claude Code:** `~/.claude.json` current-project entry and project `.mcp.json` (`mcpServers`).
- **Codex:** `$CODEX_HOME/config.toml` or `~/.codex/config.toml`, plus project `.codex/config.toml` (`mcp_servers`).
- **OpenCode:** user `~/.config/opencode/opencode.json` / `opencode.jsonc` and project-root or `.opencode/` `opencode.json` / `opencode.jsonc` (`mcp.servers`).
- **Goose:** `~/.config/goose/config.yaml` or `%APPDATA%/Block/goose/config/config.yaml` (`extensions`).
- **Cursor:** user `~/.cursor/mcp.json` and project `.cursor/mcp.json` (`mcpServers`).
- **Cline:** `CLINE_MCP_SETTINGS_PATH`, `~/.cline/data/settings/cline_mcp_settings.json`, and project `.cline/settings.json` (`mcpServers`).
- **Gemini CLI:** `~/.gemini/settings.json` and project `.gemini/settings.json` (`mcpServers`).
- **Kiro:** `~/.kiro/settings/mcp.json` and project `.kiro/settings/mcp.json` (`mcpServers`).
- **Amp:** user `~/.config/amp/settings.json` or `settings.jsonc` and project `.amp/settings.json` or `settings.jsonc` (`amp.mcpServers`).
- **Windsurf:** user `~/.codeium/windsurf/mcp_config.json` (`mcpServers`).
- **Devin:** user `~/.config/devin/mcp_config.json` or `%APPDATA%/devin/mcp_config.json`; project `.devin/mcp_config.json` and `.devin/mcp_config.local.json` (`mcpServers`).
- **Grok Build:** `$GROK_HOME/config.toml` or `~/.grok/config.toml`, project `.grok/config.toml` (`mcp_servers`), plus documented Claude/Cursor-compatible files.
- **Antigravity:** user `~/.gemini/config/mcp_config.json` (also the legacy `~/.gemini/antigravity/mcp_config.json`) and project `.agents/mcp_config.json` (`mcpServers`).
- **GitHub Copilot CLI:** `$COPILOT_HOME/mcp-config.json` or `~/.copilot/mcp-config.json`, plus project `.mcp.json` (`mcpServers`).
- **VS Code:** stable and Insiders `User/mcp.json`, saved profiles' `mcp.json`, and current-project `.vscode/mcp.json` (`servers`).

JSONC, TOML, and Goose YAML are parsed only at these client-specific locations. VS Code profile discovery is bounded. Other clients, custom roots, formats, and server registries are not covered. These documented paths were not verified against every client version or a real installation.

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

- **`<manager> not probed (not in trusted dirs)`** (`info`): the manager is on your `PATH` but not in a trusted directory (for example Volta, mise, or a per-user install such as `~/.local/bin`). Its packages are not listed. Tools it installed can still appear as `installed` through their executable on `PATH`, without a `via` source.
- **No finding at all:** the manager is not installed anywhere on `PATH`, so there is nothing to probe. For example, `rpm` on a Debian-based machine.
- **`<manager> inventory unavailable`** (`info`): the manager was found but the query failed or timed out.
- **To get package metadata for a manager outside these directories:** install it (or a copy of it) in a trusted directory. The directory list is intentionally not configurable, so an untrusted environment variable or project file cannot widen it.
- nvm, fnm, and user-level pnpm global installs do not need a trusted manager: they are read directly from disk (see below).

## Safety and limitations

- The scan does not execute agent binaries, discovered hooks, plugin scripts, or configuration scripts (including Crush `crushrc`). File inspection is bounded. Any path reached through a symlink — including a symlinked home or project directory, or a dotfile manager's symlinked `~/.claude`-style directory — is skipped **silently, without a finding**, so such setups can appear empty. The one exception is a symlink that is itself an entry in a known skills directory (for example `~/.claude/skills/x -> ../../.agents/skills/x`): its name and raw link target are read as data (the link is never opened), the target is resolved textually, and the skill is listed as `linked` only when the target lies inside a known skill root (`~/.agents/skills`, `~/.config/agents/skills`, a project `.agents/skills`, or the agent's own skills directory) and contains a `SKILL.md`. A dangling link is reported as a missing skill (`broken link` in `--skills`); a link pointing elsewhere gets an `info` finding (`skill-link-outside-roots`) and is shown as an `unverified link`; a link whose target is itself a link is also `unverified`. Dot-named links are ignored.
- The only subprocesses used during a scan are fixed, read-only installed-package metadata queries for Homebrew, npm, pnpm, and (on Linux) dpkg and rpm. They run without a shell, with time and output limits and offline settings, using trusted system installation paths rather than project-local package-manager shims.
- Package managers are resolved only from the [trusted directories](#trusted-directories), and corepack shims are rejected. Managers installed through Volta, mise, or corepack are therefore unavailable as package sources, so a tool installed that way can appear `installed` (via `PATH`) with no `via` source. nvm, fnm, and user-level pnpm global installs are instead read directly from disk, without running anything: nvm (`$NVM_DIR`, `~/.nvm`, `$XDG_CONFIG_HOME/nvm`), fnm (`$FNM_DIR`, `$XDG_DATA_HOME/fnm`, `~/.local/share/fnm`, `~/.fnm`, and on macOS `~/Library/Application Support/fnm`), and pnpm (`$PNPM_HOME`, `$XDG_DATA_HOME/pnpm`, `~/.local/share/pnpm`, and on macOS `~/Library/pnpm`). Roots that are symlinks, or reached through a symlink, are not followed. On Windows, package-manager probes are skipped because common manager shims require a shell; filesystem and PATH inspection remain available.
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
