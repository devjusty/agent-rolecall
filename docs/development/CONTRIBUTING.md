# Contributing

Use this checklist for detector and CLI changes. Keep detailed rules in their
authoritative docs:

- Put agent-specific filesystem checks in `src/adapters/`, package-manager
  readers in `src/sources/`, recognized product and package mappings in
  `src/catalog.ts`, output formatting in `src/render/`, and command behavior in
  `src/cli.ts`.
- Register each new adapter in `src/registry.ts` and add its product entry to
  `src/catalog.ts`.
- Keep scans read-only and offline. Use `ctx.fs` for filesystem access and
  preserve the probe restrictions in [package-manager guidance](../package-managers.md)
  and the [security promises](../../SECURITY.md).
- Add fixture-based tests with injected filesystem and probe context. Never
  inspect the real machine in tests.
- Update the relevant user docs and add every user-visible change to
  `CHANGELOG.md` under `Unreleased`. Follow [release rules](RELEASING.md) for
  public CLI and JSON compatibility.
- Run a focused test first, then run all project checks:

  ```sh
  npm run build && node --test dist/test/cli.test.js
  npm run build && node --test --test-name-pattern "<name>" dist/test/cli.test.js
  npm test
  npm run check
  pnpm fallow:architecture
  fallow audit --format json --quiet --gate-marker agent
  ```

See [AGENTS.md](../../AGENTS.md) for architecture, safety, and command details.
