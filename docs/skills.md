# Skills

A skill is a directory containing a `SKILL.md` file. Agent Rolecall lists the skills each agent can see by name, grouped by scope (`user` or `project`), and flags skills that are broken or cannot be verified. It never reads a skill's contents beyond checking that `SKILL.md` exists, and never runs anything in it.

## Where skills are read

| Agent                                                                      | User skills                                                                                                                                                                              | Project skills                                                  |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Claude Code                                                                | `~/.claude/skills` (`$CLAUDE_CONFIG_DIR/skills` when set)                                                                                                                                | `.claude/skills`                                                |
| Codex                                                                      | `$CODEX_HOME/skills` or `~/.codex/skills`; admin `/etc/codex/skills` (`%ProgramData%\OpenAI\Codex\skills` on Windows, scope `system`)                                                    | `.codex/skills`                                                 |
| OpenCode                                                                   | `skills` and `skill` in `~/.config/opencode` (or `$XDG_CONFIG_HOME/opencode`) and `$OPENCODE_CONFIG_DIR`                                                                                 | `.opencode/skills`, `.opencode/skill`                           |
| Grok Build (formerly Cursor)                                               | `~/.cursor/skills`                                                                                                                                                                       | `.cursor/skills`                                                |
| Cline                                                                      | `~/.cline/skills`                                                                                                                                                                        | `.cline/skills`                                                 |
| Gemini CLI                                                                 | `$GEMINI_CLI_HOME/.gemini/skills` or `~/.gemini/skills`                                                                                                                                  | `.gemini/skills` (skipped when it is the user folder)           |
| Antigravity app (2.0, or IDE before 2.0), Antigravity IDE, Antigravity CLI | `~/.gemini/config/skills` and legacy `~/.gemini/antigravity/skills` (shared by all three); `~/.gemini/antigravity-cli/skills` (Antigravity CLI only)                                     | —                                                               |
| Kiro                                                                       | `~/.kiro/skills`                                                                                                                                                                         | `.kiro/skills`                                                  |
| Warp                                                                       | `~/.warp/skills`                                                                                                                                                                         | `.warp/skills`, at each level up to the repository root         |
| Crush                                                                      | `$XDG_CONFIG_HOME/crush/skills` or `~/.config/crush/skills`                                                                                                                              | `.crush/skills`                                                 |
| Grok Build CLI                                                             | `$GROK_HOME/skills` or `~/.grok/skills`                                                                                                                                                  | `.grok/skills`                                                  |
| Amp                                                                        | `~/.config/amp/skills`                                                                                                                                                                   | —                                                               |
| GitHub Copilot CLI                                                         | `$COPILOT_HOME/skills` or `~/.copilot/skills`                                                                                                                                            | `.github/skills` (shared)                                       |
| GitHub Copilot in VS Code                                                  | `~/.copilot/skills` (shared with the CLI)                                                                                                                                                | `.github/skills` (shared)                                       |
| Goose                                                                      | —                                                                                                                                                                                        | `.goose/skills`                                                 |
| Devin Desktop (formerly Windsurf)                                          | `~/.codeium/<channel>/skills` (`windsurf`, `windsurf-next`, `windsurf-insiders`); admin `skills/` (scope `system`, see [Coding agents](agents.md)); the Devin CLI's user folder (shared) | `.windsurf/skills`; `.devin/skills` (shared)                    |
| Devin CLI                                                                  | `$XDG_CONFIG_HOME/devin/skills`, `~/.config/devin/skills` or `%APPDATA%\devin\skills`; Devin Desktop's `~/.codeium/<channel>/skills` (shared, imported)                                  | `.devin/skills`, `.windsurf/skills`, `.codeium/skills` (shared) |
| fx                                                                         | `$FX_HOME/skills` or `~/.fx/skills`                                                                                                                                                      | `.fx/skills` (skipped when it is the profile folder)            |

Project `.devin/skills` is shared by both Devin products: listed under each one already found, never on its own. Each also lists the other's folders once it is found by its own files. The Grok Build Agent CLI (formerly Cursor CLI) reads the desktop app's `~/.cursor/skills`; those skills are listed once, under the desktop app. Project folders are relative to the directory agent-rolecall runs in; Claude Code's `.claude/skills`, Codex's `.codex/skills`, the Grok Build app's `.cursor/skills`, the Grok Build CLI's `.grok/skills`, the Devin products' folders and OpenCode's `.opencode/skills` and `.opencode/skill` are also read in each parent folder up to the repository root. OpenCode's admin folder (see [MCP servers](mcp.md)) and Claude Code's (`.claude/skills` inside it, see [Coding agents](agents.md)) can hold skills too. Claude Code skills that `skillOverrides` sets to `"off"` are marked `(off)`, matched by folder name. Grok Build CLI skills named in `[skills] disabled` are marked `(off)` the same way. Codex skills turned off in its user `config.toml` are marked `(off)`; a skill in a shared root is not, because the setting applies only to Codex.

### Shared skill roots

`~/.agents/skills`, `~/.config/agents/skills` and project `.agents/skills` folders (in the current directory and each parent up to the repository root) are read by several agents, so no agent claims them. They appear once, as the **inferred** "Unattributed agent resources" entry (`generic` in JSON), which is not an identified agent installation. A shared root alone never makes an agent appear.

## What counts as a skill

Each directory entry in a skills folder is checked:

- **Skill:** a directory with its own `SKILL.md`.
- **Container:** a directory without `SKILL.md` that holds skills one to three levels below it (for example `~/.claude/skills/synced/<uuid>/<skill>/` or `~/.codex/skills/.system/<skill>/`). The skills inside are listed under their own names; the container itself is not, and folders inside it without `SKILL.md` are skipped silently.
- **Missing manifest:** a directory with no `SKILL.md` and no skills below it. It is listed as `missing SKILL.md` and gets a `missing-reference` finding.
- **Unverified:** `SKILL.md` could not be checked (for example, a permission error).
- Dot-named directories (`.system`, `.cache`, ...) are listed only when they hold their own `SKILL.md` or contain skills; otherwise they are ignored silently. Files and other non-directories are ignored.

## Symlinked skills

A skills folder reached through a symlink (for example a dotfile manager linking `~/.claude`) is skipped **silently, without a finding**, like every symlinked path agent-rolecall meets. The one exception is a symlink that is itself an entry in a skills folder, such as `~/.claude/skills/x -> ../../.agents/skills/x`:

- Its name and raw link target are read as data; the link is never opened or followed.
- The target is resolved from the link text.
- If the target lies inside a known skill root (the shared roots above, the agent's own skills folders, or `node_modules` in the current directory or a parent up to the repository root), agent-rolecall checks that folder directly:

| Target                                  | Shown in `--skills` | Finding                             |
| --------------------------------------- | ------------------- | ----------------------------------- |
| Folder with `SKILL.md`                  | `linked`            | —                                   |
| Missing, or a folder without `SKILL.md` | `broken link`       | `missing-reference` (`warning`)     |
| Itself a symlink, or behind one         | `unverified link`   | —                                   |
| Outside every known skill root          | `unverified link`   | `skill-link-outside-roots` (`info`) |

For a link outside the known roots whose target path lies inside another `node_modules` folder (npm and Yarn globals, pnpm's store, nested dependencies), the finding names the owning package, read from the path text only. For example, a skill linked into pnpm's store by `fallow agent install` shows as `Skill link points into the fallow package, outside known skill directories`. Such a link keeps working only while that package version stays in the store; pruning the store breaks it.

Dot-named links are ignored.

## The `--skills` view

`--skills` focuses the report on skills, in every format. In the terminal, each tool shows its skill count, how many of them are links, and the names per scope with a marker for anything that is not a plain skill:

```text
Skills
- Claude Code (6, 5 linked)
  user: abs-real (linked), broken (broken link), chained (unverified link), escape (unverified link), own, real (linked)
- Unattributed agent resources (1)
  user: real
Total: 7 skill entries, 6 unique
```

- The per-tool count includes every link, working or not.
- **Total** counts skill entries across all tools, and how many unique skills they point to: a skill linked into several agents' folders (or listed both in a shared root and through a link) counts once in the unique total.
- Combine it with other focus flags, for example `--agents --skills` for agents' skills only.

Without `--skills`, the full terminal report shows only per-tool skill counts, and only with `--audit` (`Skills: N`). JSON, Markdown and HTML list every skill as a component (`kind: "skill"`, with `status`, `referencedPath` pointing at the `SKILL.md`, and `linkTarget` for links); a tool with skills gets the `skills` capability.

## Findings

| Finding                    | Severity  | Meaning                                                                            |
| -------------------------- | --------- | ---------------------------------------------------------------------------------- |
| `missing-reference`        | `warning` | A skill directory has no `SKILL.md`, or a skill link's target is missing or empty. |
| `skill-link-outside-roots` | `info`    | A skill link points outside every known skill root; it is listed as unverified.    |
| `unreadable-directory`     | `warning` | A skills folder exists but cannot be listed.                                       |
| `duplicate-skill`          | `info`    | One tool has the same skill name in two folders, as different files.               |

`duplicate-skill` is one finding per tool, naming up to 10 skills. A project skill that replaces a user skill of the same name is often intended. Which copy a tool uses is not reported. Links to the same file, missing skills and skills marked `(off)` do not count.

## Not covered

- Skills inside plugins, extensions or packages, unless a skills folder links to them.
- Skill folders at custom paths, and skills of agents not listed above.
- The contents of `SKILL.md` (front matter, descriptions, referenced files) and whether the agent actually loads the skill.
