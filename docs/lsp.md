# LSP servers (opt-in, `--lsp`)

Agent Rolecall lists the **names of language servers (LSP) that an agent's configuration declares**, and only when you pass `--lsp`. Without the flag no LSP configuration is read and reports are unchanged.

A listed server is a declaration only. It does not show that the server binary is installed or running, and it does not cover servers an agent starts or downloads on its own. The scan never runs a server and never reports commands, arguments, environment values, or initialization options.

## Output

`--lsp` is a focused view: every format contains only LSP components. The terminal shows an `LSP servers` section grouped by agent and scope:

```text
LSP servers
- Claude Code
  user: pyright
```

Combine it with other focus flags, for example `--lsp --skills`. In JSON, Markdown and HTML each server is a component with `kind: "lsp"`, `name` and `source` (path and scope); a tool with servers gets the `lsp-servers` capability.

- Entries with `disabled: true` are skipped.
- A server name declared more than once for the same agent and scope is listed once.

## Where servers are read

| Agent              | User configuration                                                                  | Project configuration       | Key                                                              |
| ------------------ | ----------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| OpenCode           | the [files read for MCP servers](mcp.md)                                            | the same                    | `lsp` (the boolean form lists nothing)                           |
| Crush              | `$XDG_CONFIG_HOME/crush/crush.json` (absolute only) or `~/.config/crush/crush.json` | `.crush.json`, `crush.json` | `lsp`                                                            |
| GitHub Copilot CLI | `$COPILOT_HOME/lsp-config.json` or `~/.copilot/lsp-config.json`                     | `.github/lsp.json`          | `lspServers`                                                     |
| Kiro CLI           | —                                                                                   | `.kiro/settings/lsp.json`   | `languages` (keyed by language ID)                               |
| Claude Code        | enabled plugins (see below)                                                         | enabled plugins (see below) | plugin `.lsp.json`; `lspServers` in `.claude-plugin/plugin.json` |

### Claude Code plugins

Claude Code declares language servers through plugins, so agent-rolecall finds them in steps, reading data only:

1. **Enabled plugins** come from `enabledPlugins` in the settings files, with Claude Code's precedence: project `.claude/settings.local.json` (at the repository root, then in the current directory), then `.claude/settings.json`, then `~/.claude/settings.json`. With an absolute `CLAUDE_CONFIG_DIR`, the user settings file and the `plugins` folder below are read from that folder instead of `~/.claude`. A plugin's scope is the scope of the settings file that decided it.
2. **Install folders** come from the active install records in `~/.claude/plugins/installed_plugins.json`. User installs always count; project and local installs count only for the current project.
3. An install folder is used only if it lies inside the plugin cache: `~/.claude/plugins/cache`, or an absolute `CLAUDE_CODE_PLUGIN_CACHE_DIR`.
4. **Server names** come from the plugin's `.lsp.json` and from the inline `lspServers` object (or array of objects) in `.claude-plugin/plugin.json`. `lspServers` given as a file path is not followed.

## Findings

OpenCode merges its files, so a server that a closer file turns off with `disabled: true` is not listed, even when a file further up declares it.

Files that the agent's own adapter already reads (OpenCode's and Crush's config, Copilot's `lsp-config.json`) report their problems through that adapter. The LSP-only files report their own, with `kinds: ["lsp"]`:

| Finding             | Severity  | Files                                                                                             |
| ------------------- | --------- | ------------------------------------------------------------------------------------------------- |
| `unreadable-config` | `warning` | Copilot `.github/lsp.json`, Kiro `lsp.json`, Claude `installed_plugins.json` and plugin LSP files |
| `malformed-config`  | `warning` | same                                                                                              |
| `empty-config`      | `info`    | same                                                                                              |

## Not covered

- Built-in and auto-downloaded servers: OpenCode's built-ins and `~/.cache/opencode/bin`, Crush's auto-started servers, Grok's npm cache.
- Crush `crushrc` files; Grok CLI LSP settings (`~/.grok/user-settings.json` may belong to a different Grok CLI than the one agent-rolecall detects); Copilot's root `lsp.json` and plugin LSP files.
- Agents without documented LSP configuration: Codex, Gemini CLI, Goose, Amp, Cline, Grok Build (formerly Cursor) and its agent CLI, Devin Desktop (formerly Windsurf), Devin CLI, Antigravity app (2.0, or IDE before 2.0), Antigravity IDE, Antigravity CLI, Warp (its servers are built in). Kiro IDE uses VS Code extensions instead.
- Language servers installed on the machine but not configured for an agent (for example `typescript-language-server` or `gopls` on `PATH`); see the [roadmap](development/ROADMAP.md).
