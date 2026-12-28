# Package managers

Agent Rolecall uses package-manager data as **install evidence**: when a cataloged package is installed, the tool is reported as `installed`, with the package version and `via <source>` in terminal output (JSON: `installSources`). Only package names listed in `src/catalog.ts` are recognized; see [Coding agents](agents.md) and [Developer tools](developer-tools.md) for each tool's package mappings. Every other installed package is ignored.

There are two ways to get this data:

- **Probed managers** (Homebrew, npm, pnpm, dpkg, rpm): agent-rolecall runs one fixed, read-only listing command per manager. These are the only programs a scan ever runs.
- **Managers read from disk** (nvm, fnm, pnpm global homes, Volta, mise): agent-rolecall reads `package.json` files in their documented install folders and runs nothing.

| Source                                                                                           | How                                       | Platforms             | Report source (`via`) |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------- | --------------------- | --------------------- |
| Homebrew formulae                                                                                | `brew info --json=v2 --installed`         | macOS, Linux          | `homebrew`            |
| Homebrew casks                                                                                   | same command                              | macOS, Linux          | `homebrew`            |
| npm global packages                                                                              | `npm ls --global --depth=0 --json`        | macOS, Linux          | `npm`                 |
| pnpm global packages                                                                             | `pnpm list --global --depth=0 --json`     | macOS, Linux          | `pnpm`                |
| Debian packages                                                                                  | `dpkg-query -W` (installed `ii` only)     | Linux                 | `dpkg`                |
| RPM packages                                                                                     | `rpm -qa`                                 | Linux                 | `rpm`                 |
| nvm, fnm                                                                                         | read `lib/node_modules/<package>` on disk | macOS, Linux          | `npm`                 |
| pnpm global homes                                                                                | read the global `package.json` on disk    | macOS, Linux          | `pnpm`                |
| Volta                                                                                            | read package images on disk               | macOS, Linux, Windows | `volta`               |
| mise (npm backend)                                                                               | read install folders on disk              | macOS, Linux, Windows | `mise`                |
| Native installers of Claude Code, the Devin CLI, the Grok Build Agent CLI and the Grok Build CLI | read where the launcher link points       | macOS, Linux          | `native-installer`    |
| Claude Desktop's MSIX package                                                                    | read where its app execution alias points | Windows               | `msix`                |

Claude Code's native installer makes `~/.local/bin/claude` a link to `~/.local/share/claude/versions/<version>`. The Grok Build Agent CLI's `~/.local/bin/cursor-agent` links to `~/.local/share/cursor-agent/versions/<version>/cursor-agent`, and the Grok Build CLI's `~/.grok/bin/grok` leads, in one or two links, to `~/.grok/downloads/<program>-<version>-<platform>`. The version comes from the link's text; the target is never opened.

Package evidence adds to whatever else is found for a tool (executable on `PATH`, configuration), and several sources can report the same tool.

## Probed managers

### Trusted directories

Each manager (`brew`, `npm`, `pnpm`, `dpkg-query`, `rpm`) is resolved from a short fixed list of system directories, never from your `PATH`:

| Directory                        | Typical owner                  |
| -------------------------------- | ------------------------------ |
| `/usr/bin`, `/bin`               | OS package manager             |
| `/usr/local/bin`                 | Manual or system-wide installs |
| `/opt/homebrew/bin`              | Homebrew on Apple Silicon      |
| `/home/linuxbrew/.linuxbrew/bin` | Homebrew on Linux              |

A manager is used only if its binary in one of those directories is an executable regular file whose real path (after resolving symlinks) is still inside a trusted prefix. Corepack shims are rejected. A project-local `node_modules/.bin` or any directory in a repository can therefore never supply the executable. The list is intentionally not configurable, so an untrusted environment variable or project file cannot widen it.

### How a probe runs

- Fixed arguments only (the commands in the table above), without a shell, from `/`.
- A 5 second timeout and a 2 MiB output cap; Homebrew gets 15 seconds and 8 MiB, because its installed-package JSON is larger and slower to build (about 1.4 MB and 2 to 4 seconds on a typical developer Mac).
- Offline settings: Homebrew auto-update, GitHub API and analytics off; npm and pnpm offline with no user or global config, and the npm update notifier off; Corepack network and project specs off.
- A `PATH` limited to the manager's own trusted directory plus the other trusted directories.
- dpkg and rpm are probed on Linux only. On Windows no manager is probed, because common manager shims require a shell; filesystem and `PATH` inspection still work.

### Findings

| Finding                                       | Severity  | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<manager> not probed (not in trusted dirs)`  | `info`    | The manager is on your `PATH`, but not in a trusted directory (for example a per-user install in `~/.local/bin`), so its packages are not listed. For npm the message adds that nvm/fnm/pnpm roots are still scanned from disk, and the finding is dropped when the disk scan already found npm globals. For pnpm the finding appears only when its global folder could not be fully read from disk (missing, unreadable or an unknown layout) and no known tool was found there; a `global-dir` moved in pnpm's settings is not followed. On Windows the reason reads `no manager is run on Windows`, and the npm finding appears only when `%APPDATA%\npm\node_modules` is missing or could not be fully read. |
| `<manager> inventory unavailable`             | `info`    | The manager was found but the query failed. A suffix names the cause when known: `(timed out)` or `(output too large)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `<manager> returned invalid metadata`         | `warning` | The output could not be parsed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `<manager> returned an invalid package entry` | `warning` | One entry had an unusable name or version; other entries still count.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `<manager> returned unsupported metadata`     | `warning` | The output parsed but did not have the expected shape.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

No finding for a manager means either its query succeeded (its packages count as evidence), or it is not on `PATH` anywhere, so there was nothing to probe (for example `rpm` on a Debian-based machine).

To get package data for a manager outside the trusted directories, install it (or a copy of it) in one of them.

### A tool from two package managers

`duplicate-install` (`info`) means that one tool was found through two or more package managers or installers, for example npm and pnpm. The message says when their versions differ, ignoring a package manager's own revision (`1.2.3_1`), and names the launcher that comes first on `PATH`. The same npm package in several Node.js versions does not count.

## Managers read from disk

These are read directly, without running the manager. Roots that are symlinks, or reached through a symlink, are not followed. Only cataloged npm package names are looked up.

| Manager           | Roots, in order                                                                                                                                                                                                       | Packages read from                                                                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| nvm               | `$NVM_DIR`; otherwise `~/.nvm` and `$XDG_CONFIG_HOME/nvm` (default `~/.config/nvm`)                                                                                                                                   | `versions/node/<version>/lib/node_modules/<package>`                                                                                                      |
| fnm               | `$FNM_DIR`; otherwise `$XDG_DATA_HOME/fnm` (default `~/.local/share/fnm`), `~/.fnm`, and on macOS `~/Library/Application Support/fnm`; on Windows `%APPDATA%\fnm` and `~/.fnm`                                        | `node-versions/<version>/installation/lib/node_modules/<package>`; on Windows `installation/node_modules/<package>`                                       |
| mise (Node.js)    | the mise installs root, as for mise (legacy npm) below                                                                                                                                                                | `node/<version>/lib/node_modules/<package>`; on Windows `node/<version>/node_modules/<package>`                                                           |
| asdf (Node.js)    | `$ASDF_DATA_DIR`; otherwise `~/.asdf`                                                                                                                                                                                 | `installs/nodejs/<version>/lib/node_modules/<package>`                                                                                                    |
| nodenv            | `$NODENV_ROOT`; otherwise `~/.nodenv`                                                                                                                                                                                 | `versions/<version>/lib/node_modules/<package>`                                                                                                           |
| npm (Windows)     | `%APPDATA%\npm`, the prefix set by the Node.js installer's built-in `npmrc`; a prefix changed in a user's `.npmrc` is not followed                                                                                    | `node_modules/<package>`                                                                                                                                  |
| nvm-windows       | v1: `%NVM_HOME%` (a root moved in its `settings.txt` is not followed: the file also holds proxy settings); v2: `%LOCALAPPDATA%\Author Software\nvm\installs` (a custom root is in the registry, not read)             | `v<version>/node_modules/<package>`                                                                                                                       |
| pnpm (global)     | `$PNPM_HOME`; otherwise `$XDG_DATA_HOME/pnpm` (default `~/.local/share/pnpm`), and on macOS `~/Library/pnpm`; on Windows `$XDG_DATA_HOME/pnpm` when set, and `%LOCALAPPDATA%\pnpm` (`~/.pnpm` without `LOCALAPPDATA`) | `global/<n>/package.json` (pnpm 10) or `global/v11/<id>/package.json` (pnpm 11); versions from the sibling `pnpm-lock.yaml`                               |
| Volta             | `$VOLTA_HOME`; otherwise `~/.volta`, or `%LOCALAPPDATA%/Volta` on Windows                                                                                                                                             | `tools/image/packages/<package>/lib/node_modules/<package>`; on Windows also `node_modules/<package>` (npm)                                               |
| mise (legacy npm) | `$MISE_INSTALLS_DIR`; otherwise `$MISE_DATA_DIR/installs`, `$XDG_DATA_HOME/mise/installs`, then `%LOCALAPPDATA%/mise/installs` on Windows or `~/.local/share/mise/installs` elsewhere                                 | `npm-<name>/<version>/node_modules/<package>` or `.../lib/node_modules/<package>`; scoped names are kebab-cased (`@openai/codex` uses `npm-openai-codex`) |

Up to 64 Node versions (nvm, fnm), pnpm installs, or mise versions are read per root or package.

Findings: `managed Node.js package directories could not be read` (`info`, once per scan) and `managed Node.js package metadata was invalid` (`warning`).

### Which Node.js holds a package

Each npm package's evidence names the Node.js install that holds it in a `node` field: `system` for the probed npm, or `nvm`/`fnm`/`mise`/`asdf`/`nodenv`/`nvm-windows`/`vite-plus`/`volta` with the version folder (`v20.11.0`, `22.11.0`). `--audit` shows it in the terminal, e.g. `npm (system, nvm v24.18.0 on PATH, fnm v20.11.0)`. Volta packages, mise npm-backend tools (`npm:<package>`) and pnpm packages have no `node` field: Volta and the mise npm backend run packages through their own shims, and pnpm globals have their own bin folder.

For these managers, `active` says whether that version's global bin folder is on `PATH`, which decides whether its packages' launchers run. It is read from the `PATH` variable. A `PATH` folder that is a link counts as the folder it links to; its target is read as text, following at most one further link, and never opened. A `bin` folder, on `PATH` or as a link target, counts for its install folder. On Windows, paths are compared without regard to case.

- nvm: a `PATH` entry equal to `<root>/versions/node/<version>/bin`.
- fnm: a `PATH` entry equal to `<root>/node-versions/<version>/installation/bin`, or `fnm_multishells/<id>/bin` (on Windows the `installation` and `fnm_multishells/<id>` folders themselves), where `fnm_multishells/<id>` is a link to a version's `installation` folder, or to `aliases/<name>`, itself a link to one.
- mise: a `PATH` entry equal to `<installs>/node/<version>/bin` (the install folder itself on Windows), as `mise activate` sets it. When only the mise shims folder (`<mise data>/shims`) is on `PATH`, the shim picks the version from mise config, which is not read, so `active` is left out for every mise Node.js version.
- asdf: runs Node.js only through `<asdf data>/shims`, which picks the version from `.tool-versions`, not read here. With that folder on `PATH`, `active` is left out; without it, asdf's versions are not on `PATH` and `active` is false.
- nodenv: the same, with `<nodenv root>/shims`, which picks the version from `NODENV_VERSION`, `.node-version` or the global version file, none of which are read.
- nvm-windows: v1 puts `NVM_SYMLINK` on `PATH`, a link to the active version. v2 puts `.shim` on `PATH` by default (then `active` is left out, as for asdf) or, in link mode, `.nodejs`, a link to the active version.

`active` is left out when `PATH` is empty. The probed system npm gets no `active`, because system bin folders are normally on `PATH` whatever Node.js version is in use. On Windows, where nothing is probed, `%APPDATA%\npm` globals are `system` with `active` true when `%APPDATA%\npm` (their launcher folder) is on `PATH`.

When every Node.js install holding a tool's npm package is known not to be on `PATH`, and no launcher for the tool was found on `PATH`, a `package-not-on-path` finding (`info`) names those versions, for example `Installed with npm only in Node.js installs whose global bin folder is not on PATH (nvm v18.19.0)`.

When a launcher was found, it belongs to another install (unless it is a link into that same Node.js install, which marks the package `linked` and reports nothing), so such a package is an extra copy: its version is not shown as the tool's, and an `extra-package-copy` finding (`info`) names it. When the other install's source is known too, `duplicate-install` says so instead.

### Which Node.js is in use

`--audit` shows the Node.js that runs the scan, then the versions kept by version managers, each with the known tools npm installed in it:

```text
Node.js: v26.13.0 runs this scan, not from a known version manager (C:\Program Files\nodejs\node.exe)
  - fnm v22.18.0  ~\AppData\Roaming\fnm\node-versions\v22.18.0\installation
      npm tools: Codex 0.42.0, Gemini CLI 0.7.0
```

- The version and path come from the running process; no program is run to find them. It is normally the `node` on your `PATH`, but another terminal or project can use a different one.
- Its manager is read from the path: nvm, fnm, mise, asdf, nodenv, nvm-windows, Vite+, Volta, proto, pnpm, Homebrew, Scoop, WinGet, Nix or snap. `system` in JSON means none of these, for example the Node.js installer, or a Linux distribution's package.
- Listed versions are those of nvm, fnm, mise, asdf, nodenv, nvm-windows, Vite+ and Volta. The others are named only when they run the scan.
- Vite+ versions are read from `js_runtime/node` in `$VP_HOME`, else in `~/.vite-plus`, `$VP_DATA_DIR`, and `~/.local/share/vite-plus` (or `$XDG_DATA_HOME/vite-plus`; on Windows `%LOCALAPPDATA%\vite-plus\data`). As with asdf, its shims pick the version, so `active` is left out when they are on `PATH`.
- `(fnm not found)` after a version means that its manager was not found on `PATH`, in its own folder, or where installers put programs (`~/.local/bin`, `~/.cargo/bin`, Homebrew, and on Windows Scoop, WinGet, Chocolatey and Program Files). For nvm, and older asdf, the shell script is looked for instead. The manager can still be somewhere else. Nothing is said when `PATH` is empty, or for nvm-windows 2, whose program's place is not confirmed.
- When a manager was not found and none of its versions is in use, a `leftover-node-versions` finding (`info`) names the versions and their folder.
- In JSON this is the `node` field: `current` and `installs`, each with `manager`, `version` and `path`, and for installs `active`, `tools` and `managerFound`. A focused terminal report leaves the section out.

## Limits and validation

- Package names must be 1 to 256 characters of letters, digits, `_`, `@`, `.`, `/`, `-`; probed managers also allow `+` (Homebrew formulae such as `gtk+3`). Versions must be text of at most 128 characters.
- At most 10,000 entries are read from one manager's output.
- Both kinds of source build their results through `src/sources/package-record.ts`, so a new source (such as a planned pip/pipx reader) gets the same validation.

## Not covered

- Corepack-managed packages, and mise's experimental identity layout.
- Packages installed with Vite+ itself (`vp install -g`), and Node.js versions kept by pnpm, proto, `n` or a package manager.
- Yarn, Bun and Deno globals, except where Volta manages them.
- pip/pipx, cargo, Go, uv, curl-installer and other non-Node package sources (planned: a read-only pip/pipx reader; see the [roadmap](development/ROADMAP.md)).
- Windows package managers (winget, Scoop, Chocolatey), custom nvm-windows roots, and npm prefixes set in a user's `.npmrc`.
- Package-manager stores themselves: a skill linked into a package store (for example `fallow agent install` linking into pnpm's store) is listed as an unverified link, and its finding names the owning package; the store is never opened.
