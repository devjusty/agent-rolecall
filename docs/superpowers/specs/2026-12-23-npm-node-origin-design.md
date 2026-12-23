# npm Package Node Origin Design

## Intent

When a tool is reported as installed with npm, say which Node.js install holds it (system npm, or an nvm/fnm version) and whether that Node.js install's global bin folder is on `PATH`. Today every such package reads `via npm`, so a package that lives only in an inactive nvm/fnm version looks the same as one the user can run.

## Decisions

### Report shape (`schemaVersion` stays 1)

- Add an optional `node` field to package `Evidence`: `{ manager: 'system' | 'nvm' | 'fnm'; version?: string; active?: boolean }`.
  - It sits on evidence, not on the tool, because one tool can be installed in several Node.js installs.
  - `installSources` keeps its current values (`npm`). Adding a field is not breaking; redefining `installSources` would be.
- `system`: packages from the probed `npm ls -g` (the npm found in the probe's trusted directories). No `version` and no `active`: system global bins (`/usr/local/bin`, `/opt/homebrew/bin`) are normally on `PATH` whatever Node.js version is in use, and the probe does not tell us which bin folder npm uses.
- `nvm` / `fnm`: packages read from disk by `managed.ts`; `version` is the version folder name (e.g. `v20.11.0`).
- Volta, mise and pnpm packages get no `node` field: Volta and mise run their packages through their own shims with a pinned Node.js, and pnpm globals have their own bin folder.

### `active`

`active` means "this Node.js install's global bin folder is on `PATH`", which is what decides whether the package's launchers run. It is `true` or `false` when that can be decided, and absent otherwise.

- nvm: `true` when a `PATH` entry equals `<nvm root>/versions/node/<version>/bin`.
- fnm: `true` when a `PATH` entry equals `<fnm root>/node-versions/<version>/installation/bin`, or is `<dir>/fnm_multishells/<id>/bin` where `<dir>/fnm_multishells/<id>` is a link whose target (read as text, never opened) names that version folder. A target that names `<fnm root>/aliases/<alias>` is followed one more hop the same way. Relative targets are resolved textually against the link's folder.
- Empty `PATH`: `active` is absent.
- A Windows fnm layout is not scanned today (`scanNode` reads only `installation/lib/node_modules`), so it is out of scope.

### Reading link targets

Add `ReadonlyFs.readLink(path)`: the raw target of one symlink as text, or nothing when `path` is not a symlink or has a symlink ancestor. Like `links()`, it never opens or follows the target. `links()` is not usable for fnm: `fnm_multishells` collects one entry per shell and `links()` stops at 256 entries.

### Finding

Add an `info` finding `package-not-on-path` for a tool when:

- every evidence entry with a `node` field has `active === false`, and
- the tool has no `executable` evidence (no launcher was found on `PATH`).

Message: `Installed with npm only in Node.js installs whose global bin folder is not on PATH (nvm v18.19.0, fnm v20.11.0)`. The message avoids the word `node` followed by a space, which `sanitizeReport` redacts as a command. The finding carries the tool id and the first such evidence path. Because it is a finding, the JSON, Markdown and HTML reports show it too.

### Terminal output

With `--audit` (expanded), the terminal `via` text expands `npm` with its Node.js installs, in a fixed order (system, then nvm, then fnm, versions sorted), marking the ones on `PATH`:

```
- Claude Code (installed; no footprint) via homebrew, npm (system, nvm v24.18.0 on PATH, fnm v20.11.0)
```

The default (non-`--audit`) line is unchanged.

## Safety

- No new process runs. `PATH` is read from `context.env`. Link targets are read as text with `readLink`, the same rule as `links()`. `SECURITY.md` already allows reading symlink targets as data; check its wording and update it if it names only `links()`.

## Tests

- `managed.test.ts`: nvm and fnm evidence carry `node` with `manager` and `version`; `active` is true or false from `PATH` (direct nvm bin, direct fnm bin, fnm multishell link, fnm multishell link through an alias, relative link target), absent with empty `PATH`.
- `sources.test.ts`: probed npm evidence carries `node: { manager: 'system' }`.
- `fs.test.ts`: `readLink` returns a symlink's raw target, nothing for a regular file, nothing under a symlinked folder.
- `audit`/`findings` tests: `package-not-on-path` raised when all node evidence is inactive and there is no executable evidence; not raised when one install is active, when a launcher is on `PATH`, or when `active` is unknown.
- `render.test.ts`: `--audit` terminal line shows the Node.js installs; the default line does not.

## Docs

- `CHANGELOG.md` `Unreleased`: the new `node` evidence field, the `package-not-on-path` finding and the `--audit` text.
- `docs/package-managers.md`: the `PATH` and fnm link-target reads.
- `docs/development/ROADMAP.md`: done item.

## Addendum: more Node.js managers

Added one at a time after checking each manager's source and docs.

- **mise** (`manager: 'mise'`): `<installs>/node/<version>`, globals in `lib/node_modules` (`node_modules` on Windows, where the install folder is the bin folder; `node_path`/`list_bin_paths` in `src/plugins/core/node.rs`). `mise activate` puts the chosen version's bin folder on `PATH` ahead of the shims (mise docs, "Shims vs PATH activation"). `active` is true/false from `PATH` when any mise Node.js install is on it directly or no shims folder is; with only `<mise data>/shims` on `PATH`, `active` is absent.
- **asdf** (`manager: 'asdf'`): `${ASDF_DATA_DIR:-~/.asdf}/installs/nodejs/<version>` (`InstallDirectory` in `internal/data/data.go`, `dataDirDefault` in `internal/config/config.go`), built by node-build with `bin/` and `lib/node_modules`. asdf puts only `<data>/shims` on `PATH` (getting-started guide) and picks the version from `.tool-versions`, which is not read: `active` is absent with the shims on `PATH`, false without them.
- **nodenv** (`manager: 'nodenv'`): `${NODENV_ROOT:-~/.nodenv}/versions/<version>` with `bin/` and per-version npm globals (README; `libexec/nodenv` sets the root default). Only `<root>/shims` goes on `PATH`; the version comes from `NODENV_VERSION`, `.node-version` or `<root>/version`, not read: `active` as for asdf.
- **npm on Windows** (`manager: 'system'`): nothing is probed on Windows, so `%APPDATA%\npm\node_modules` is read from disk. npm's own default prefix on Windows is the `node.exe` folder (`loadGlobalPrefix` in `workspaces/config/lib/index.js`), but the Node.js MSI installs `node_modules\npm\npmrc` with `prefix=${APPDATA}\npm` and adds that folder to the user `PATH` (`tools/msvs/npm/npmrc`, `tools/msvs/msi/nodemsi/product.wxs`). Globals go in `<prefix>\node_modules` and launchers in `<prefix>` (`globalDir`/`globalBin` in npm's `lib/npm.js`), so `active` is whether `%APPDATA%\npm` is on `PATH`. The zip builds that fnm and nvm-windows install have no such `npmrc`, so their globals stay in the version folder.
- **pnpm on Windows** (no `node` field, as before): pnpm's home is `PNPM_HOME`, then `XDG_DATA_HOME/pnpm`, then `%LOCALAPPDATA%\pnpm` on Windows (`~/.pnpm` without `LOCALAPPDATA`) — `getDataDir` in pnpm 10's `config/config/src/dirs.ts` and `default_pnpm_home_dir` in the Rust rewrite's `pnpm/crates/config/src/defaults.rs`.
- **fnm on Windows:** base folder `FNM_DIR`, else `%APPDATA%\fnm` (etcetera's Windows `data_dir`), else `~/.fnm` (`default_base_dir` in `src/directories.rs`). Versions in `node-versions\<v>\installation` (`installation_path` in `src/version.rs`) hold `node.exe`; npm's prefix is that folder, so globals are in `installation\node_modules`. `fnm env` puts `fnm_multishells\<id>` itself on `PATH` on Windows, not `<id>\bin` (`src/commands/env.rs`). The link is read at the `PATH` entry as written; absolute targets are recognised with Windows rules.
- **nvm-windows** (`manager: 'nvm-windows'`): v1 (`coreybutler/nvm-windows` tag `1.2.2`, `src/nvm.go`) keeps versions in `<root>\v<version>` (root from `settings.txt`, default `%NVM_HOME%`) with `node_modules` beside `node.exe`, and `NVM_SYMLINK` links to the active one. v2 (`nvm-windows/cli` `src/bootstrap/paths.go`, `nvm-windows/common` `settings/options.go`) stores settings in the registry; default install root `%LOCALAPPDATA%\Author Software\nvm\installs`, data root `%LOCALAPPDATA%\Author Software\nvm` with `.shim` (default `shim` mode) or `.nodejs` / `.link\nodejs` links (`link` mode). Only `v<digit>` folders count as versions. `settings.txt` is not read (it holds proxy settings) and the registry cannot be read, so custom roots are not followed.
- **Generic `PATH` links:** instead of special-casing `fnm_multishells`, any `PATH` folder that is a link has its target read as text (at most two hops) and counts as that folder. This covers fnm shells, `NVM_SYMLINK` and v2's `.nodejs` alike.
