# Coding agents

Agent Inventory is not yet published to npm. Its report schema, repository structure, and coding conventions may change before public release; they are not fixed public contracts.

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

An em dash means this scanner has **no package mapping or executable check** for that entry, not that the product cannot be installed another way. In particular, the `libfx` npm SDK is not treated as the fx CLI, and the `fx` Homebrew/npm packages (the `antonmedv/fx` JSON viewer) are excluded. A bare `fx` executable on `PATH` or shared-convention files (`AGENTS.md`, `.mcp.json`, `~/.agents/skills`, `.agents/skills`) only corroborate `fx` when fx-specific configuration (`~/.fx/` or `$FX_HOME`, `.fx.json`, or `.fx/skills`) or the `fx-agent` Homebrew formula is present; otherwise a bare `fx` executable emits an `info` finding (`ambiguous-executable`) without claiming the coding agent. Configuration-only detection still applies where an agent adapter has known paths.

Shared skill roots (`~/.agents/skills`, `~/.config/agents/skills`, and a project `.agents/skills`) appear separately as one **inferred** "Unattributed agent resources" entry, because several agents read them; it is not an identified agent installation. Skills there are scanned like any skills directory (containers and symlinks included), and a skill linked into an agent's own directory is counted once in the `--skills` unique total. Antigravity checks `~/.gemini/antigravity-cli/`, `~/.gemini/config/`, and `~/.gemini/antigravity/` (rather than claiming shared `.agents/` project directories) to avoid attributing shared workspace files solely to Antigravity.

GitHub Copilot CLI and Goose have no executable check because the bare names collide with unrelated tools (the AWS Copilot CLI `copilot`; the pressly `goose` database-migration tool, whose Homebrew formula is also `goose`). They are found by package metadata or configuration (`~/.copilot/`; `~/.config/goose/config.yaml` and `recipes/`, project `.goose/`). Goose's YAML config is inspected for configured extensions. Amp checks `~/.config/amp/` and project `.amp/` and does not claim the shared `.agents/skills`, `~/.config/agents/skills` or `.claude/skills` roots. Kiro checks `~/.kiro/` and project `.kiro/` (settings, skills, hooks, steering) and the `kiro-cli` executable; the `kiro` IDE launcher is not probed.

## Configured MCP servers

MCP components report **configured server names only**. They do not show whether packages are installed, servers are running, or declarations work at runtime. The scanner never starts a server, runs its configured command, contacts a remote endpoint, or reports command arguments, URLs, headers, or environment values. Components retain the source scope; VS Code saved profiles also retain their profile label. JSON, Markdown, and HTML use the common component output; terminal output groups names by host, scope, and profile. `--mcp` focuses the report (every format) on MCP servers, including agents whose config could not be read.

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

## Configured LSP servers (opt-in, `--lsp`)

LSP components report **configured language-server names only**, and only when `--lsp` is passed; without it no LSP configuration is read and reports are unchanged. They do not show whether a server binary is installed or running, and they do not cover servers an agent starts or downloads on its own. The scanner never runs a server and never reports commands, arguments, environment values, or initialization options. Entries with `disabled: true` are skipped. Components keep their source scope. `--lsp` is a focused view: the terminal shows an `LSP servers` section grouped by agent and scope, and every format contains only LSP components; combine it with other focus flags (for example `--lsp --skills`).

Supported configuration:

- **OpenCode:** user `~/.config/opencode/opencode.json` / `opencode.jsonc` and project-root or `.opencode/` `opencode.json` / `opencode.jsonc` (`lsp`; the boolean form lists nothing).
- **Crush:** `$XDG_CONFIG_HOME/crush/crush.json` (absolute only) or `~/.config/crush/crush.json`, plus project `.crush.json` and `crush.json` (`lsp`).
- **GitHub Copilot CLI:** `$COPILOT_HOME/lsp-config.json` or `~/.copilot/lsp-config.json`, plus project `.github/lsp.json` (`lspServers`).
- **Kiro CLI:** project `.kiro/settings/lsp.json` (`languages`, keyed by language ID).
- **Claude Code:** plugins enabled in `enabledPlugins` (precedence: project `.claude/settings.local.json`, then `.claude/settings.json`, then `~/.claude/settings.json`), located through the active install record in `~/.claude/plugins/installed_plugins.json` and only inside the plugin cache (`~/.claude/plugins/cache`, or an absolute `CLAUDE_CODE_PLUGIN_CACHE_DIR`). Server names come from the plugin's `.lsp.json` and the inline `lspServers` of `.claude-plugin/plugin.json`. Project and local installs count only for the current project. The scope is the scope of the settings file that enabled the plugin.

Not covered: built-in and auto-downloaded servers (OpenCode built-ins and `~/.cache/opencode/bin`, Crush auto-start, Grok's npm cache), Crush `crushrc` files, Grok CLI LSP settings, Copilot root `lsp.json` and plugin LSP files, Claude `lspServers` given as a file path, and agents without documented LSP configuration (Codex, Gemini CLI, Goose, Amp, Cline, Cursor, Windsurf, Devin, Antigravity).
