# Codex instructions
Read docs/HANDOFF.md, docs/ARCHITECTURE.md and docs/ACCEPTANCE.md before implementation. Begin with research and a headless vertical slice; do not build UI first. Verify actual dependency versions and APIs. Record decisions in docs/adr. Never fabricate benchmarks, hardware support or integrations. Use small tested increments. Functional core, imperative shell; immutable state, typed failures, seeded transformations. No allocations, locks, network or model inference in audio callbacks. Preserve human override and local operation. Do not reproduce existing compositions. Run tests and report blockers at every milestone.

## UI

Use our Effect Knobs library (`@opsydyn/effect-knobs`) for all ACID PAL UI, including prototypes and audition tools. Reuse its controls, displays, meters and panels. See [the library guide](../packages/effect-knobs/README.md) for integration details.
