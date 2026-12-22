# MCP Server Inventory Design

## Intent

Show which MCP servers are declared in each supported agent's configuration and in VS Code configuration. Separate user-level configuration from the current project's configuration.

## Goals

- Inventory MCP server names for every agent adapter registered in `src/cli.ts` that has a documented MCP configuration format. Add documented paths when current adapters do not scan them.
- Include VS Code's editor-managed configuration across the default user config and all saved user profiles, plus the current project's `.vscode/mcp.json`.
- Include GitHub Copilot's native global and project configuration under GitHub Copilot, separately from VS Code editor-managed configuration.
- Identify each entry's host, scope, and source file in JSON, Markdown, and HTML; show useful MCP names in terminal output.
- Keep the scan read-only, offline, bounded, and safe.

## Non-goals

- Do not start MCP servers, invoke configured commands, contact remote servers, or verify packages or server health.
- Do not inventory arbitrary MCP packages or infer which agent uses a shared or unreferenced server. Attribute a config only to clients that document it.
- Do not scan projects other than the current working directory.
- Do not inspect server commands, arguments, environment values, URLs, headers, or credentials into report output.
- Do not support VS Code forks, remote profiles, or unsaved temporary profiles in the first version.

## Constraints

- Preserve the existing `ReadonlyFs` boundary: never follow symlinks or open symlink targets.
- Keep file reads bounded by existing `MAX_FILE_BYTES` and directory listings bounded by existing `MAX_ENTRIES`.
- Reuse existing `Evidence.scope` values: `user` for global/profile configuration and `project` for the current working directory.
- Keep `schemaVersion: 1`; add MCP components and an optional profile label without changing existing report structure.
- Continue sanitizing all report strings through `sanitizeReport`.
- Parse only client-specific, documented configuration keys. Reuse existing generic malformed/unreadable-config findings.

## Approaches

1. **Configuration inventory (selected):** parse declared server names from each supported client format. It answers which hosts have MCP definitions without executing untrusted commands. It does not claim that a server is installed or running.
2. **Configuration plus installation checks:** inspect referenced executables and packages. This adds false negatives for `npx`, Docker, and remote servers, while still not proving server health. It conflicts with the read-only inventory's narrow purpose.

## Design

- Add `mcp` to `Component['kind']`. Each server is a component named only by its configuration key, with evidence pointing to the config file and scope identifying `user` or `project`.
- Add an optional `profile` label for VS Code MCP components. Use `default` for root `User/mcp.json`; use the saved profile directory ID for `User/profiles/<id>/mcp.json`.
- Extend per-agent config parsing with client-specific MCP extractors. Cover all registered agents with documented global or current-project config formats, including documented files not yet scanned. Do not infer support from arbitrary keys or claim config support for clients without a documented format.
- Add a configuration-only Visual Studio Code host under developer tools; its presence means MCP configuration exists, not that VS Code is installed. Inspect stable and Insiders user config roots, root `User/mcp.json`, every saved `User/profiles/<id>/mcp.json`, and current-project `.vscode/mcp.json`. Parse the editor-managed `servers` object.
- On macOS, use `~/Library/Application Support/Code/User`; on Windows, `%APPDATA%/Code/User`; on Linux, `${XDG_CONFIG_HOME:-~/.config}/Code/User`. Apply the corresponding `Code - Insiders` root. Enumerate saved profile directories through `ReadonlyFs.list`, retaining its 256-entry bound.
- Parse GitHub Copilot native MCP configuration through its Copilot adapter: user `mcp-config.json` and project-root `.mcp.json`, when documented for Copilot. Do not report those files as VS Code editor-managed components or attribute shared `.mcp.json` files to fx.
- Preserve duplicate server names across scopes or profiles as separate components. Report declarations even when client-specific enablement cannot be established; the report describes configuration, not runtime availability.
- Extract only server-name keys. Never copy commands, arguments, URLs, headers, environment values, or parser errors into report components or findings. Existing redaction remains defense in depth.
- Add an `mcp-servers` capability when a host has at least one declared MCP server.
- Show MCP names grouped by host and scope in terminal output; distinguish VS Code profiles using the `profile` label. Existing Markdown, HTML, and JSON component output should include MCP entries through the common component model. Keep `--skills` focused on skills.
- Update README coverage and terminology to distinguish configured MCP entries from installed or running servers.
- Update roadmap notes with implemented coverage and known client-format gaps.

## Open implementation work

- Verify current documented global and project MCP locations and keys for every registered agent before adding an extractor. List clients without a documented MCP config as coverage gaps.
- Test JSON, JSONC, and TOML formats where clients use them; test user/project separation, all VS Code profiles, duplicate names, malformed configs, and secret/command non-disclosure.
- Confirm terminal output remains concise when many servers or profiles exist; sort names and profiles and wrap long lists using existing terminal behavior.
- Keep file-level source paths as MCP component locations; do not add JSON pointer or line-number tracking.

## References

- Visual Studio Code MCP configuration: `https://code.visualstudio.com/docs/agents/reference/mcp-configuration`
- Visual Studio Code profiles: `https://code.visualstudio.com/docs/configure/profiles`
