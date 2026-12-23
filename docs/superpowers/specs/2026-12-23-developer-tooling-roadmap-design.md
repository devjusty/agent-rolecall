# Developer Tooling Roadmap Design

## Intent

Make repository feedback faster and make routine changes easier for coding agents to complete consistently.

## Goals

- Investigate and reduce the slowest tests without weakening coverage.
- Reduce duplicated tool registration between `src/cli.ts` and `src/catalog.ts`.
- Add explicit architecture boundaries that protect the existing module structure.
- Give agents a short contributor checklist for common detector changes.

## Non-goals

- Change scanner behavior, report schema, CLI flags, or safety guarantees.
- Add dependencies or restructure unrelated modules.
- Fix unrelated Fallow findings or expand detector coverage.

## Approaches

- **One roadmap with independent phases (chosen):** one ordered plan, with a separate review and verification gate per improvement. This keeps the requested overview while allowing phases to stop or reorder.
- **Four separate plans:** clearer for separate owners, but adds coordination and documentation overhead for this repository-sized scope.

## Design

Use four standalone phases in this order:

1. Profile the slow tests, then make only measured optimizations. Keep assertions and coverage intact.
2. Design and test a single source of truth for tool registration, then migrate registrations with no report or CLI behavior changes.
3. Configure Fallow architecture boundaries based on current module responsibilities. Verify rules against the existing code and add a check that enforces them.
4. Add a concise contributor checklist that links to existing authoritative docs instead of repeating them.

Each phase must have a focused test or check, run the relevant project verification commands, and remain independently reviewable. Preserve current safety invariants and public CLI/report contracts.

## Constraints

- TypeScript ESM; Node.js `>=22`.
- Use existing Node test, Biome, and Fallow tooling.
- Tests must use injected filesystem/probe context, not the real machine.
- Do not edit generated `dist/` files.
- No product behavior or dependency changes.

## Success

Agents receive faster local feedback, add tools through fewer coordinated edits, get enforceable module-boundary guidance, and can find the right contributor instructions quickly.
