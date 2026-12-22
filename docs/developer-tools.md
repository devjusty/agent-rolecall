# Developer tools

Rolecall recognizes these developer tools:

| Developer tool                                                                                    | Executable checked                                   | Recognized installed package metadata                                 |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------- |
| 9Router ([decolua/9router](https://github.com/decolua/9router))                                   | `9router`                                            | npm/pnpm `9router`                                                    |
| Agent Browser ([vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser))         | `agent-browser`                                      | npm/pnpm `agent-browser`; Homebrew formula `agent-browser`            |
| Archon ([coleam00/Archon](https://github.com/coleam00/Archon))                                    | `archon`                                             | Homebrew formula `archon` (tap `coleam00/archon`)                     |
| Beads ([gastownhall/beads](https://github.com/gastownhall/beads))                                 | `bd`                                                 | npm/pnpm `@beads/bd`; Homebrew formula `beads`                        |
| CodeRabbit CLI ([docs](https://docs.coderabbit.ai/cli))                                           | `coderabbit`                                         | Homebrew cask `coderabbit`                                            |
| ECC ([affaan-m/ECC](https://github.com/affaan-m/ECC))                                             | `ecc-install`, `ecc-universal`                       | npm/pnpm `ecc-universal`                                              |
| Fallow                                                                                            | `fallow`                                             | npm/pnpm `fallow`                                                     |
| GSD Core ([open-gsd/gsd-core](https://github.com/open-gsd/gsd-core))                              | `gsd-core`, `gsd-tools`, `gsd-mcp-server`, `gsd_run` | npm/pnpm `@opengsd/gsd-core`                                          |
| Headroom ([headroomlabs-ai/headroom](https://github.com/headroomlabs-ai/headroom))                | `headroom`                                           | —                                                                     |
| Headroom Desktop ([gglucass/headroom-desktop](https://github.com/gglucass/headroom-desktop))      | `headroom-desktop`                                   | Homebrew cask `headroom`; dpkg `headroom`                             |
| Herdr ([herdrdev/herdr](https://github.com/herdrdev/herdr))                                       | `herdr`                                              | Homebrew formula `herdr`                                              |
| LM Studio                                                                                         | `lms`                                                | Homebrew cask `lm-studio`                                             |
| Oh My OpenAgent ([code-yeongyu/oh-my-openagent](https://github.com/code-yeongyu/oh-my-openagent)) | `oh-my-openagent`, `oh-my-opencode`                  | npm/pnpm `oh-my-openagent`, `oh-my-opencode`                          |
| Ollama                                                                                            | `ollama`                                             | Homebrew formula `ollama`; Homebrew cask `ollama-app`                 |
| Visual Studio Code                                                                                | `code`                                               | Homebrew cask `visual-studio-code`; dpkg/rpm `code`                   |
| Visual Studio Code Insiders                                                                       | `code-insiders`                                      | Homebrew cask `visual-studio-code@insiders`; dpkg/rpm `code-insiders` |

An em dash means this scanner has no package mapping or executable check for that entry; it does not mean the product cannot be installed another way.

## Footprint detection and limitations

Visual Studio Code and Insiders are also detected as a footprint from their user and profile `mcp.json` files and the project `.vscode/mcp.json` (stable only). The `.app` bundle and extensions are not checked; without `code` on `PATH` or package metadata, an install shows as footprint only.

Ollama and LM Studio are local model runtimes, reported as developer tools. Ollama is detected from `~/.ollama/`, an absolute `$OLLAMA_MODELS`, or Linux service directory `/usr/share/ollama/.ollama`. LM Studio is detected from `~/.lmstudio/` or the older `~/.cache/lm-studio/`. Model files are never read. LM Studio's `lms` CLI is normally installed under `~/.lmstudio/bin` and may not be on `PATH`, so the footprint is its main signal.

ECC is detected as a footprint from install state (`~/.claude/ecc/install-state.json`, project `.claude/ecc/install-state.json`), `~/.claude/rules/ecc/`, or `~/.ecc/`. The bare `ecc` executable is not checked because the name is too generic.

CodeRabbit CLI is detected by its `coderabbit` executable or Homebrew cask, and as a footprint from `~/.coderabbit/` (its state folder: sign-in, reviews, skills; only the folder's presence is checked, its files are never read), the Windows installer folder `%LOCALAPPDATA%\Programs\coderabbit`, and the repository config CodeRabbit applies in the current directory: `.coderabbit.yaml`, `.coderabbit.yml`, `.coderabbit.config.ts` and the `.coderabbit/` folder. Repository config belongs to the CodeRabbit review service, so a cloned repository can show a footprint without the CLI. The `cr` alias is not checked (too short to be distinctive), a custom `CODERABBIT_INSTALL_DIR` off `PATH` is not followed, and config at the repository root when run from a subfolder is not read.

Fallow is detected by its `fallow` executable or npm/pnpm package, and by project-root `.fallowrc.json`, `.fallowrc.jsonc`, `fallow.toml`, or `.fallow.toml` configuration. The `.fallow/` cache and separate `fallow-mcp` package are not counted.

Herdr is detected by its `herdr` executable or Homebrew formula, and as a footprint from its config folder (`$XDG_CONFIG_HOME/herdr`, else `~/.config/herdr`, or `%APPDATA%\herdr` on Windows) or state folder (`$XDG_STATE_HOME/herdr`, else `~/.local/state/herdr`, or `%LOCALAPPDATA%\herdr` on Windows), as resolved in its `src/config/io.rs`. Installs through `mise` are found only when `herdr` is on `PATH`; a custom `HERDR_CONFIG_PATH` file is not followed.

Oh My OpenAgent is detected as a footprint from `omo.json[c]` in `~/.omo/` or project `.omo/`, or legacy `oh-my-openagent.json[c]` / `oh-my-opencode.json[c]` in `~/.config/opencode/` or project `.opencode/`.

9Router is detected as a footprint from `~/.9router/`; a custom `DATA_DIR` is not followed.

Headroom is a Python (`pip`) tool, and this scanner has no pip source. It is detected by the `headroom` executable or `~/.headroom/` footprint; a custom `HEADROOM_WORKSPACE_DIR` is not followed. The `headroom-ai` npm package is the TypeScript SDK only, with no CLI, and is deliberately not mapped.

Headroom Desktop is separate from the Headroom CLI. It is detected as a footprint from `<data dir>/Headroom`: `~/.local/share` or absolute `$XDG_DATA_HOME` on Linux, `~/Library/Application Support` on macOS, or `%LOCALAPPDATA%` on Windows (the app's `storage.rs`). The app also writes `~/.headroom/`, which the scanner attributes to the Headroom CLI, so that directory cannot distinguish the two. The Homebrew cask `headroom` is confirmed against Homebrew; the dpkg name `headroom` (the kebab-case `productName`) and the `headroom-desktop` executable (the Cargo package name, on `PATH` only from the `.deb`) follow from its Tauri build config and Tauri's bundler. None was checked on a real install. The AppImage and the Windows installer put no command on `PATH`.

Archon is detected as a footprint from `$ARCHON_HOME` (absolute only; default `~/.archon/`) or project `.archon/`. The unrelated npm package `archon` is deliberately not mapped. The tap formula `coleam00/archon/archon` installs the `archon` command; the install script puts it in `/usr/local/bin`, `~/.local/bin` or `~/bin`, and the Windows installer in `%USERPROFILE%\.archon\bin`, inside the `~/.archon` footprint. A project `.archon/` can come from a cloned repository.

Beads is detected as a project footprint from `.beads/` in the working directory or an absolute `$BEADS_DIR`. A cloned repository can ship `.beads/`, so this shows as `footprint`, not `installed`.

GSD Core is detected as a footprint from the `gsd-file-manifest.json` its installer writes into each runtime's config folder, as listed in its capability registry: `~/.claude` (or `CLAUDE_CONFIG_DIR`), `~/.codex`, `~/.copilot`, `~/.config/opencode`, `~/.opencode`, `~/.config/kilo`, `~/.kilo`, `~/.gemini/antigravity`, `~/.gemini/antigravity-ide`, `~/.gemini/antigravity-cli`, `~/.augment`, `~/.cline`, `~/.codebuddy`, `~/.cursor`, `~/.hermes`, `~/.kimi-code`, `~/.config/agents`, `~/.agents`, `~/.pi/agent`, `~/.qwen`, `~/.trae`, `~/.codeium/windsurf` and `~/.zcode`. Each runtime's override variable (for example `CODEX_HOME`, `OPENCODE_CONFIG_DIR`, `QWEN_CONFIG_DIR`, and `XDG_CONFIG_HOME` for OpenCode and Kilo) is followed when it is an absolute path. Local installs are checked in project `.claude`, `.codex` and `.opencode`. A project `.planning/` directory is not used as evidence. Its commands (`gsd-core`, `gsd-tools`, `gsd-mcp-server`, `gsd_run`) are usually run through `npx`, so they are rarely on `PATH`.

Product-specific coverage varies. Custom roots and installation methods may not be detected. This is not an exhaustive application, extension, package, or security inventory.
