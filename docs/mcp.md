# MCP servers

Agent Rolecall lists the **names of configured MCP servers** under the tool whose configuration declares them. A listed server is a declaration only: it does not show that the server's package is installed, that the server runs, or that the declaration works.

The scan never starts a server, runs its configured command, or contacts a remote endpoint, and never reports command arguments, URLs, headers, or environment values. Only the server name, the file it came from, its scope (`user` or `project`), and for VS Code the saved profile are kept.

## Output

- **Terminal:** an `MCP` row under each tool with one line per scope, for example `user: context7, github` and `project: fallow`; VS Code adds the profile: the main `User/mcp.json` shows as `user (default): ...`, and a saved profile as `user (<profile folder>): ...`, using the folder name under `User/profiles/`.
- **`--mcp`:** focuses the report (every format) on MCP servers, grouped by tool, scope and VS Code profile. A tool whose configuration cannot be read stays visible with its warning.
- **JSON, Markdown, HTML:** each server is a component with `kind: "mcp"`, `name`, `source` (path and scope) and, for VS Code profiles, `profile`. A tool with at least one server gets the `mcp-servers` capability.

## Where servers are read

Each entry under the listed key whose value is an object counts as one server, so servers marked disabled in their client are still listed.

| Tool                                                                       | User configuration                                                                                                                                                                               | Project configuration                                                                           | Key                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Claude Code                                                                | `~/.claude.json` (`$CLAUDE_CONFIG_DIR/.claude.json` when set): top-level `mcpServers` (user scope) and the current project's entry (local scope, shown as `project`)                             | `.mcp.json`                                                                                     | `mcpServers`                              |
| Codex                                                                      | `$CODEX_HOME/config.toml` or `~/.codex/config.toml`; admin `/etc/codex/config.toml` (`%ProgramData%\OpenAI\Codex\config.toml` on Windows, scope `system`)                                        | `.codex/config.toml`                                                                            | `mcp_servers`                             |
| Crush                                                                      | `$XDG_CONFIG_HOME/crush/crush.json` (default `~/.config/crush/crush.json`)                                                                                                                       | `.crush.json` or `crush.json`                                                                   | `mcp`                                     |
| OpenCode                                                                   | `~/.config/opencode/opencode.json` or `opencode.jsonc`                                                                                                                                           | `opencode.json[c]` in the project root or `.opencode/`                                          | `mcp.servers`                             |
| Goose                                                                      | `~/.config/goose/config.yaml` or `%APPDATA%/Block/goose/config/config.yaml`                                                                                                                      | —                                                                                               | `extensions`                              |
| Grok Build (formerly Cursor)                                               | `~/.cursor/mcp.json`                                                                                                                                                                             | `.cursor/mcp.json`                                                                              | `mcpServers`                              |
| Grok Build Agent CLI (formerly Cursor CLI)                                 | `~/.cursor/mcp.json` (shared)                                                                                                                                                                    | `.cursor/mcp.json` (shared)                                                                     | `mcpServers`                              |
| Cline                                                                      | `$CLINE_MCP_SETTINGS_PATH` or `~/.cline/data/settings/cline_mcp_settings.json`                                                                                                                   | `.cline/settings.json`                                                                          | `mcpServers`                              |
| Gemini CLI                                                                 | `~/.gemini/settings.json`                                                                                                                                                                        | `.gemini/settings.json`                                                                         | `mcpServers`                              |
| Kiro                                                                       | `~/.kiro/settings/mcp.json`                                                                                                                                                                      | `.kiro/settings/mcp.json`                                                                       | `mcpServers`                              |
| Warp                                                                       | `~/.warp/.mcp.json`                                                                                                                                                                              | `.warp/.mcp.json`; also shared `.mcp.json` and `.agents/.mcp.json` (all at the repository root) | `mcpServers` (see below)                  |
| Amp                                                                        | `~/.config/amp/settings.json` or `settings.jsonc`                                                                                                                                                | `.amp/settings.json` or `settings.jsonc`                                                        | `amp.mcpServers`                          |
| Devin Desktop (formerly Windsurf)                                          | `~/.codeium/<channel>/mcp_config.json` (`windsurf`, `windsurf-next`, `windsurf-insiders`), `~/.codeium/mcp_config.json`; also the Devin CLI's user `mcp_config.json` (shared)                    | `.devin/mcp_config.json`, `.devin/mcp_config.local.json` (shared)                               | `mcpServers`                              |
| Devin CLI                                                                  | `$XDG_CONFIG_HOME/devin/mcp_config.json`, `~/.config/devin/mcp_config.json` or `%APPDATA%/devin/mcp_config.json`; also Devin Desktop's `~/.codeium/<channel>/mcp_config.json` (shared, imported) | `.devin/mcp_config.json`, `.devin/mcp_config.local.json` (shared)                               | `mcpServers`                              |
| Grok Build CLI                                                             | `$GROK_HOME/config.toml` or `~/.grok/config.toml`; also `~/.claude.json` (current project) and `~/.cursor/mcp.json`                                                                              | `.grok/config.toml`; also `.cursor/mcp.json` and `.mcp.json`                                    | `mcp_servers` (TOML), `mcpServers` (JSON) |
| Antigravity app (2.0, or IDE before 2.0), Antigravity IDE, Antigravity CLI | `~/.gemini/config/mcp_config.json` (legacy `~/.gemini/antigravity/mcp_config.json`), shared by all three                                                                                         | `.agents/mcp_config.json` (shared)                                                              | `mcpServers`                              |
| GitHub Copilot CLI                                                         | `$COPILOT_HOME/mcp-config.json` or `~/.copilot/mcp-config.json`                                                                                                                                  | `.mcp.json`                                                                                     | `mcpServers`                              |
| fx                                                                         | `$FX_HOME/mcp.json` or `~/.fx/mcp.json`                                                                                                                                                          | `.mcp.json` (only once fx is detected from fx-specific files)                                   | `mcpServers`                              |
| VS Code (and Insiders)                                                     | `User/mcp.json` and each saved profile's `mcp.json` (bounded profile discovery)                                                                                                                  | `.vscode/mcp.json` (stable only)                                                                | `servers`                                 |

VS Code's `User` folder is `~/Library/Application Support/Code/User` on macOS, `$XDG_CONFIG_HOME/Code/User` (default `~/.config/Code/User`) on Linux, and `%APPDATA%/Code/User` on Windows; Insiders uses `Code - Insiders`.

Codex's project `.codex/config.toml` is read in the current directory and each parent up to the repository root. A Codex server with `enabled = false` is listed as `(off)`; other clients' own off settings are not read.

For Claude Code, `mcpServers` written inline in a synced plugin's `.claude-plugin/plugin.json` (`~/.claude/plugins/synced/`, or under `CLAUDE_CONFIG_DIR`) is also read, with scope `user`. A plugin's own `.mcp.json` is not.

Warp's own `.mcp.json` files may hold servers under `mcpServers`, `mcp_servers`, `servers` or `mcp.servers`, or as a flat map of server names; in a flat map only entries with a `command` or `url` are listed. Warp can also start servers from Claude Code's, Codex's and other agents' configuration, but those are not listed under Warp.

Files that several clients read (project `.mcp.json`, also read by Warp along with `.agents/.mcp.json`; the Grok Build CLI's Claude- and Cursor-compatible files; the Grok Build Agent CLI (formerly Cursor CLI)'s `mcp.json` files; the Devin products' project `.devin/` MCP files; fx's project `.mcp.json`) are shared: they are read only for a tool already shown by its own files or executable, and then listed under each such tool. On their own they never make a tool appear.

JSON, JSONC, TOML and Goose YAML are parsed only at these locations. These paths come from each client's documentation and were not verified against every client version or a real installation.

## Findings

MCP declarations live in general configuration files, so a configuration problem is tagged with `kinds` including `mcp` (JSON) and shows in `--mcp` views:

| Finding             | Severity  | Meaning                                       |
| ------------------- | --------- | --------------------------------------------- |
| `unreadable-config` | `warning` | The file exists but cannot be read.           |
| `malformed-config`  | `warning` | The file cannot be parsed; nothing is listed. |
| `empty-config`      | `info`    | The file is empty.                            |

## Not covered

- **Crush `crushrc`** (including `mcp add` lines) is never parsed; only `crush.json` files are read.
- MCP servers bundled inside agent plugins or extensions, managed or enterprise configuration, and remote server registries.
- Clients not in the table above, custom configuration roots, and undocumented formats.
