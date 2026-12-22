# Coding agents

Rolecall is not yet published to npm. Its report schema, repository structure, and coding conventions may change before public release; they are not fixed public contracts.

Agent adapters inspect known user and project configuration locations and, where applicable, an executable on `PATH`. Package-source detection recognizes **only** the identifiers in this curated catalog:

| Coding agent                               | Executable checked     | Recognized installed package metadata                                                      |
| ------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------ |
| Claude Code                                | `claude`               | npm/pnpm `@anthropic-ai/claude-code`                                                       |
| OpenCode                                   | `opencode`             | npm/pnpm `opencode-ai`; Homebrew formula `opencode`                                        |
| Codex                                      | `codex`                | npm/pnpm `@openai/codex`; Homebrew cask `codex`                                            |
| Grok Build (formerly Cursor)               | `cursor`, `grok-build` | Homebrew cask `grok-build-app` or `cursor`; dpkg/rpm `cursor`                              |
| Grok Build Agent CLI (formerly Cursor CLI) | `cursor-agent`         | —                                                                                          |
| Windsurf                                   | `windsurf`             | Homebrew cask `windsurf`; dpkg/rpm `windsurf`                                              |
| Devin                                      | `devin`                | —                                                                                          |
| Grok Build CLI                             | `grok`                 | —                                                                                          |
| Cline                                      | —                      | —                                                                                          |
| fx                                         | `fx`                   | Homebrew formula `fx-agent`                                                                |
| Crush                                      | `crush`                | npm/pnpm `@charmland/crush`; Homebrew formula `crush`                                      |
| Gemini CLI                                 | `gemini`               | npm/pnpm `@google/gemini-cli`; Homebrew formula `gemini-cli`                               |
| Antigravity                                | `agy`                  | Homebrew casks `antigravity`, `antigravity-cli`, `antigravity-ide`; dpkg/rpm `antigravity` |
| GitHub Copilot CLI                         | — (see note)           | npm/pnpm `@github/copilot`; Homebrew cask `copilot-cli`                                    |
| Goose                                      | — (see note)           | Homebrew formula `block-goose-cli`                                                         |
| Amp                                        | `amp`                  | npm/pnpm `@sourcegraph/amp`, `@ampcode/cli`                                                |
| Kiro                                       | `kiro-cli`             | —                                                                                          |

An em dash means this scanner has **no package mapping or executable check** for that entry, not that the product cannot be installed another way. In particular, the `libfx` npm SDK is not treated as the fx CLI, and the `fx` Homebrew/npm packages (the `antonmedv/fx` JSON viewer) are excluded. A bare `fx` executable on `PATH` or shared-convention files (`AGENTS.md`, `.mcp.json`) only corroborate `fx` when fx-specific configuration (`~/.fx/` or `$FX_HOME`, `.fx.json`, or `.fx/skills`) or the `fx-agent` Homebrew formula is present; otherwise a bare `fx` executable emits an `info` finding (`ambiguous-executable`) without claiming the coding agent. Configuration-only detection still applies where an agent adapter has known paths.

Files that several clients read are **shared** and never create a footprint on their own: project `.mcp.json` (Claude Code, GitHub Copilot CLI, Grok Build CLI, fx), the desktop app's `~/.cursor/mcp.json` and project `.cursor/mcp.json` for the Grok Build Agent CLI (formerly Cursor CLI), the Grok Build CLI's Claude- and Cursor-compatible MCP files (`~/.claude.json`, `~/.cursor/mcp.json`, project `.cursor/mcp.json`), and fx's project `AGENTS.md`. They are read only for a tool already found through its own files or executable, and then add their components to it.

Shared skill roots (`~/.agents/skills`, `~/.config/agents/skills`, and a project `.agents/skills`) appear separately as one **inferred** "Unattributed agent resources" entry, because several agents read them; it is not an identified agent installation. See [Skills](skills.md) for every agent's skill folders and how skills, containers and links are checked. Antigravity checks `~/.gemini/antigravity-cli/`, `~/.gemini/config/`, and `~/.gemini/antigravity/` (rather than claiming shared `.agents/` project directories) to avoid attributing shared workspace files solely to Antigravity.

**Cursor is now Grok Build.** On 2026-11-30 the Cursor desktop app was renamed Grok Build, and its terminal agent and xAI's `grok` terminal tool became part of the same product line. Rolecall keeps three entries:

- **Grok Build (formerly Cursor)** (`cursor` in JSON): the desktop app. Found through the `cursor` and `grok-build` launchers, the Homebrew cask `grok-build-app` (formerly `cursor`), `~/.cursor` and project `.cursor/` MCP, hook and skill files, project `.cursor-plugin/plugin.json`, project rules (files directly in `.cursor/rules/`, listed by name), local plugins (`~/.cursor/plugins/local/<name>`, listed by name), subagent folders `~/.cursor/agents/` and `.cursor/agents/` (presence only), and the state folders the renamed app keeps in `~/.grok` (`build-desktop/`, `agent-host-daemon/`, presence only). The `~/.local/bin/cursor` shim that the terminal agent's installer adds is not counted, because it only runs the agent when no desktop app is installed.
- **Grok Build Agent CLI (formerly Cursor CLI)** (`cursor-agent`): the terminal agent. Found through the `cursor-agent` executable (the bare `agent` alias is too generic to check) and its own config, `$CURSOR_CONFIG_DIR/cli-config.json` or `~/.cursor/cli-config.json` and project `.cursor/cli.json`. It reads the desktop app's `mcp.json` files, so those are shared: listed under it only once its own evidence exists. The desktop app's skills folders are not repeated under it.
- **Grok Build CLI** (`grok`): xAI's `grok` terminal tool, found through `grok` and `$GROK_HOME` or `~/.grok` config, skills, hooks and plugins. The desktop app's folders in `~/.grok` do not count for it.

GitHub Copilot CLI and Goose have no executable check because the bare names collide with unrelated tools (the AWS Copilot CLI `copilot`; the pressly `goose` database-migration tool, whose Homebrew formula is also `goose`). They are found by package metadata or configuration (`~/.copilot/`; `~/.config/goose/config.yaml` and `recipes/`, project `.goose/`). Goose's YAML config is inspected for configured extensions. VS Code's GitHub Copilot Chat extension also runs the Copilot CLI agent runtime with `~/.copilot/` as its home (it writes `config.json`, `ide/*.lock` and `logs/` there), so a GitHub Copilot CLI footprint can come from VS Code alone, without a standalone Copilot CLI install; rolecall cannot tell the two apart. Amp checks `~/.config/amp/` and project `.amp/` and does not claim the shared `.agents/skills`, `~/.config/agents/skills` or `.claude/skills` roots. Kiro checks `~/.kiro/` and project `.kiro/` (settings, skills, hooks, steering) and the `kiro-cli` executable; the `kiro` IDE launcher is not probed.

## Configured MCP servers

Configured MCP server names are listed under each agent; see [MCP servers](mcp.md) for the files and keys read per client, output, findings, and gaps.

## Configured LSP servers (opt-in, `--lsp`)

With `--lsp`, configured language-server names are listed under each agent; see [LSP servers](lsp.md) for the files read per agent, Claude Code plugin discovery, findings, and gaps.
