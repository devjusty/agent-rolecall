# Interactive CLI: library options

Status: undecided. Companion to the "interactive CLI" item in `docs/development/ROADMAP.md`.

Scope of the roadmap item: an opt-in layer (guided menu, browse view, progress on stderr). The default non-interactive path stays unchanged.

Notes on each option come from Context7 doc lookups (what the library is for) plus general knowledge (size, maintenance). Re-check maintenance status and install size before deciding.

## Options

| Option                                                   | What it is                                                                                             | Fit for agent-rolecall                                                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **@clack/prompts**                                       | Polished prompts (select, multiselect, spinner, `log`, `note`) with a fixed, attractive style.         | Best fit for the guided menu and the progress spinner. Small, ESM and TypeScript-friendly. Opinionated look.                    |
| **@inquirer/prompts**                                    | Modern, modular Inquirer (input, select, checkbox, confirm). `@inquirer/core` supports custom prompts. | Most mature and widely used. More flexible, but no spinner and plainer styling.                                                 |
| **Ink** (plus Ink UI)                                    | React renderer for the terminal, with flexbox layout.                                                  | Only option that handles a navigable, live-updating browse view well. Heavy dependency, needs React, more than a menu requires. |
| **enquirer**                                             | Lightweight, customizable prompt library.                                                              | Capable, but believed to be less actively maintained than the two above.                                                        |
| **prompts** (terkelg)                                    | Small, simple prompt library.                                                                          | Believed to be in maintenance mode. Skip for new work.                                                                          |
| **Node built-ins** (`readline/promises` plus ANSI codes) | No dependency.                                                                                         | Fine for one confirm or a numbered menu. A browse view or spinner means writing a lot by hand.                                  |

## Considerations

- **Dependency footprint.** The CLI currently has three runtime dependencies, all config parsers (`jsonc-parser`, `smol-toml`, `yaml`), and no UI library. Keeping that small matters for a tool that audits a machine. Check install size and transitive dependencies of the chosen library.
- **Lazy loading.** Import the library only when interactive mode is requested and stdout is a TTY, so the default path never loads it.
- **Safety invariants still apply.** Interactive code must go through the read-only `ctx.fs` and must not change exit codes or the sanitized report output.

## Leaning (not a decision)

- Menu and progress only: `@clack/prompts` (or `@inquirer/prompts` if a more established library is preferred).
- Rich browse view: Ink, kept behind the interactive layer.
- Starting point if undecided: `@clack/prompts`.
