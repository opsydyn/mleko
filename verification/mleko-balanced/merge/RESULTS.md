# Mleko Balanced consolidation · 12 December 2026

| Field | Finding |
|---|---|
| result | complete |
| claim | The consolidated Player reproduces the approved Balanced previews while Authentic stays the default. |
| evidence | [Preview digests](replay.json), [Authentic comparison](parity.json), [approved study](../RESULTS.md) |
| remaining uncertainty | Local Chrome and Apple GPU. Endurance, other devices and calibrated speaker-to-display measurements remain open. |
| next | Run the [performance qualification](../../../ROADMAP.md) before making long-session claims. |

## Scope and reproduction

The consolidation removes the standalone geometry and full-strength feedback choices. The native foreground and full fine history still feed Balanced. The earlier studies remain at their original commits, listed in [ADR-0014](../../../docs/adr/0014-resolution-independent-rendering.md). Use `?profile=enhanced&scale=reference&feedback=balanced` to select Balanced on eligible Player scenes.

Build with `bun run build` and serve apps/playground/dist on 127.0.0.1 port 48768. Use the [same score, manifest and preset pack](../RESULTS.md) in a fresh output directory. Run `python3 verification/mleko-balanced/merge/replay.py "$OUT" "$PACK"`. The probe checks the production bundle and source hashes before injecting fixture PCM and exposing reset. Each case runs 480 manual frames and samples 120 RGB previews at 320×180. All 20 4K streams and six smaller controls matched the SHA-256 values at `4a7fd5f`. This checks sampled output. The previous timing and texture readbacks belong to the original study.

Before removing the old options, the new retirement test detected the old full-strength signal. After consolidation all 33 Enhanced and fidelity Chrome tests passed. The tests exercise balanced shape order, pulse decay, resize and fallback. The retired geometry option had no visible effect on the geometry-free pulse even before removal. Its standalone branch was removed in source.

## Local checks

The [six-group Authentic replay](../../shared-rows-4.1.8/RESULTS.md) against the retained projectM 4.1.8 controls passed all 552 presets with 2,760 unchanged images and no changed rows. Production build, typecheck, lint, formatting, dead-code, 21 archived checksums and diff checks passed. The isolated unit suite passed 1,348 tests with nine skipped. Existing bundle size and dependency-ignore notices remain.

**Recommendation — merge.** Keep Balanced opt-in. The [roadmap](../../../ROADMAP.md) records the longer sessions and hardware checks separately.
