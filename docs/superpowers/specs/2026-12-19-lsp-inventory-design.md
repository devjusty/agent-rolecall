# Agent LSP Server Inventory Design

## Intent

Show which language servers (LSP) each supported coding agent is configured to use, separated by user and project scope. The question answered is "which agents are wired to which language servers", not "which language servers are installed on this machine".

The feature is opt-in behind a new `--lsp` flag while it matures. A later piece of work will decide how much detail the default run and `--audit` show, and will add a `--verbose` flag for the main audit and targeted scans; this design must not pre-empt those decisions.

## Goals

- With `--lsp`, report each LSP server declared in a supported agent's documented configuration as an `lsp` component on that agent, in every output format (terminal, JSON, Markdown, HTML).
- Separate user-level from current-project configuration via the existing `Evidence.scope`.
- Without `--lsp`, produce exactly the same report as today in every format: no LSP parsing, no new evidence paths, no new components or capabilities.
- Keep the scan read-only, offline, bounded, and safe.

## Non-goals

- Machine-level language server inventory (`gopls`, `rust-analyzer` on `PATH`, Mason, VS Code extension bundles, Zed, rustup). Possible follow-up as catalog entries.
- Checking whether a configured server's binary exists, or joining agent config to installed binaries.
- Built-in or auto-downloaded servers that are not declared in config (OpenCode's ~30 built-ins and `~/.cache/opencode/bin`, Crush root-marker auto-start, Grok's `~/.grok/cache/lsp`). Listed as gaps in the roadmap.
- Deciding default or `--audit` detail levels, or adding `--verbose`.
- Projects other than the current working directory.

## Anti-goals

- Any change to default output, exit codes, or `schemaVersion` when `--lsp` is absent.
- Copying `command`, `args`, `env`, `initializationOptions`, `settings`, paths, or parser errors into the report. Only server names (config keys) are reported.
- Executing any language server or agent binary.

## Constraints

- All reads through `ctx.fs` (`ReadonlyFs`): no symlinks followed, `MAX_FILE_BYTES` and `MAX_ENTRIES` bounds apply.
- Everything reaching the report passes `sanitizeReport`.
- `schemaVersion` stays `1`; `lsp` is an additive `Component.kind` value.
- Exit codes unchanged: `--lsp` is a valid flag (no `2`); a failing LSP adapter becomes an `adapter-error` finding like any adapter.
- Parse only documented, client-specific keys. Do not infer LSP config from arbitrary keys.

## Approaches

1. **Extend existing parsers** (rejected): add an `lspParsers` table in `src/adapters/config-parsers.ts`, add LSP file paths to each agent adapter, and gate everything on a new `ScanContext.features.lsp`. One read per config file and the same pattern as MCP, but the gate threads through shared code and every path (parsers, new evidence paths such as Kiro's `lsp.json`) must remember to check it, or LSP data leaks into default output.
2. **Separate LSP adapter, registered only with `--lsp`** (selected): a new `src/adapters/lsp.ts` holds a per-agent table of LSP files and keys and emits `lsp` components on the agent's existing tool `id`; `scan()` merges them by `id`. `src/cli.ts` appends this adapter to the adapter list only when `--lsp` is set. Default runs cannot change because the code never runs; no `ScanContext` change; easy to promote into the default scan or `--verbose` later. Cost: under `--lsp`, some config files (`opencode.json`, `crush.json`) are read twice, and LSP file paths live in a second table beside the agent adapters.

Picked by the user: approach 2, because the main requirement is that LSP stays out of default output while it matures, and approach 2 guarantees that structurally.

## Design

### CLI

- New boolean option `--lsp` in `src/cli.ts` (`Options.lsp`, `toggles` entry). Add it to `usage`.
- When set, the adapter list passed to `scan()` is the normal list plus `lspAdapter`, appended after the agent adapters (order only matters for merging; components append).
- `--lsp` combines with every `--format`, `--output`, `--audit`, and `--skills`. Under `--skills` the focused skills view is unchanged (LSP components are in the report but the skills view does not show them).

### Model

- Add `'lsp'` to `Component['kind']` in `src/model.ts`.
- Each LSP component: `kind: 'lsp'`, `name` = the server's config key (or Kiro language ID), `source` = evidence for the file it came from with the correct `scope`.
- Capability `lsp-servers` added to a tool when it has at least one `lsp` component (mirrors `mcp-servers`).
- Evidence for each LSP file read gets `kind: 'config'`, `role: 'config'`, `detector: 'lsp'`, `confidence: 'confirmed'`.

### Merge behavior

`scan()` merges tools by `id`. The LSP adapter emits tools with the agent's existing `id`, `name`, and `category: 'agent'`, with `installed: false`, `footprint: true`, the LSP-file evidence, and the `lsp` components. If the agent was already detected, its components and evidence are appended and `installed ||= false` leaves status unchanged. If the agent's only evidence is an LSP file, the `--lsp` run creates its entry as a footprint; this is accepted (the file is genuine agent config).

### Supported agents and sources (v1)

Paths are relative to `home` (user) or `cwd` (project). Only declared server names are extracted.

| Agent (tool id)                                                                  | User files                                                                       | Project files                                                   | Key and shape                                                                                                                                                |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OpenCode (`opencode`)                                                            | `~/.config/opencode/opencode.json`, `opencode.jsonc`                             | `opencode.json(c)` and `.opencode/opencode.json(c)` in cwd only | top-level `lsp`: object keyed by server name; `lsp: true/false` boolean yields no components                                                                 |
| Crush (`crush`)                                                                  | `$XDG_CONFIG_HOME/crush/` (absolute only, else `~/.config/crush/`): `crush.json` | cwd: `.crush.json`, `crush.json`                                | top-level `lsp`: object keyed by name. `crushrc`/`.crushrc` are not parsed (the Crush adapter treats them as presence-only `plain` files; format unverified) |
| GitHub Copilot CLI (`copilot-cli`, confirm id against `src/adapters/copilot.ts`) | `$COPILOT_HOME` or `~/.copilot/lsp-config.json`                                  | `.github/lsp.json`                                              | top-level `lspServers`: object keyed by name                                                                                                                 |
| Kiro CLI (`kiro`)                                                                | none (no documented global)                                                      | `.kiro/settings/lsp.json`                                       | top-level `languages`: object keyed by language ID                                                                                                           |
| Claude Code (`claude-code`)                                                      | enabled, installed plugins (below)                                               | none in v1                                                      | plugin `.lsp.json` (object keyed by name, no wrapper) and `lspServers` in `.claude-plugin/plugin.json`                                                       |

Reuse each agent adapter's existing path logic where it is exported or trivially shared (e.g. Crush `XDG_CONFIG_HOME` handling, Copilot `COPILOT_HOME`); do not duplicate env-override rules inconsistently.

### Findings and evidence for shared files (builder's call, from review)

Several LSP files are already read by the agent adapters in every run (`opencode.json(c)`, Crush `crush.json`/`.crush.json`, Copilot `lsp-config.json`, Claude settings files). `audit()` does not de-duplicate findings or evidence, so the LSP adapter must not repeat them:

- Each table row is marked `shared: true` when the agent adapter already reads that file. For shared files the LSP adapter emits no evidence and no findings; a malformed or unreadable shared file is silently skipped (the agent adapter already reports it). Components still carry a `source` evidence object describing the file and scope; it is not pushed into `tool.evidence`.
- For files only the LSP adapter reads (Kiro `.kiro/settings/lsp.json`, Copilot `.github/lsp.json`, Claude plugin `.lsp.json`/`plugin.json` under the cache, `installed_plugins.json`), it emits evidence and the generic `malformed-config`/`unreadable-config` findings.
- No change to `audit.ts` or `scan.ts`.

Entries are skipped when the value is not an object or has `disabled: true`. Duplicate names across scopes stay separate components; duplicate names within one scope and tool are de-duplicated.

### Claude Code plugins (resolution rules are the builder's call, from review)

- Enabled state follows Claude Code's settings precedence: `.claude/settings.local.json` over `.claude/settings.json` over `~/.claude/settings.json`. For each `<plugin>@<marketplace>` key, the highest-precedence file that sets it decides; only plugins resolved to `true` count. The component scope is the scope of that deciding file (`user` for `~/.claude/settings.json`, `project` otherwise).
- Install location comes from `~/.claude/plugins/installed_plugins.json` (the active install record), not from listing every cached version directory, because stale version directories remain in the cache. Use each record's `installPath` for the enabled plugin key, accepting only paths that resolve textually inside the plugins cache root (`~/.claude/plugins/cache/`, or an absolute `CLAUDE_CODE_PLUGIN_CACHE_DIR`). Records with `scope: 'project'` or `'local'` count only when `projectPath` equals the current working directory. A plugin's `plugin.json` becomes evidence only when it declares LSP servers (every plugin has a manifest); a malformed one still yields the generic finding. Verify the exact record shape against a real file before implementing; fixtures follow that shape.
- If `installed_plugins.json` is missing, emit no Claude LSP components and no finding; if it is malformed or unreadable, emit the generic config finding (it is not read by the Claude adapter today, so this is not a duplicate).
- In the install directory read `.lsp.json` and `.claude-plugin/plugin.json`; take `lspServers` only when it is an inline object, or an array containing inline objects. The string-path form is ignored in v1 (gap).
- Plugin and marketplace names are used only for lookup in the index, never as raw path segments.

### Rendering

- Terminal: per-tool line in the same style as MCP lines, e.g. `lsp (user): gopls, pyright`, grouped by scope, sorted, wrapped with existing `list()` behavior. Shown only in the normal (non-`--skills`) view; only appears when the report contains `lsp` components, i.e. only under `--lsp`.
- JSON, Markdown, HTML: `lsp` components flow through the common component model like `mcp`. Check each renderer for hard-coded kind lists and add `lsp` where `mcp` is handled.

### Findings

- Malformed or unreadable LSP files produce the existing generic malformed/unreadable-config findings (no values or parser text).
- No new finding codes.

### Docs

- README: `--lsp` row in the options table, a short section listing supported agents and stating that entries are configured servers, not installed or running ones.
- `docs/ROADMAP.md`: mark the roadmap item's agent half done, keep machine-level detection as a planned item, and add "Not covered" notes: built-in/auto-downloaded servers (OpenCode, Crush, Grok), `crushrc` LSP config (format unverified), Grok CLI (unclear which Grok CLI the adapter targets; superagent-ai/grok-cli uses `~/.grok/user-settings.json` `lsp`), Copilot root `lsp.json` and plugin LSP files (unverified), Claude `lspServers` string-path form and project-scoped plugins, Kiro IDE (uses VS Code extensions).

### Tests

- Fixture fs per agent: user and project files, keyed shapes, `disabled: true`, non-object entries, malformed JSON, Claude settings precedence (user enables, project disables), `installed_plugins.json` missing/malformed, `installPath` outside the cache root rejected, stale version dirs ignored; shared-file malformed config yields exactly one finding with and without `--lsp`.
- Default-run invariance: same fixture scanned without `--lsp` yields a report with no `lsp` components, no LSP evidence paths, and output identical to the adapter list without `lspAdapter`.
- Non-disclosure: commands, args, env values, and paths inside entries never appear in any rendered format.
- CLI: `--lsp` accepted, combines with `--format json`, appears in `--help`.

## Left to the builder

- Exact module layout inside `src/adapters/lsp.ts` (table shape, helper names), and whether to export small path helpers from `crush.ts`/`copilot.ts` or recompute.
- Exact terminal label wording (`lsp` vs `LSP`), as long as it matches the MCP line style.
- Test file organization.
