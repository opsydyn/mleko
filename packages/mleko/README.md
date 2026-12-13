# @mleko/visuals

The `packages/mleko` directory contains the MilkDrop interpreter and Mleko scene definitions. Its workspace import name is `@mleko/visuals`.

## Tutorial

From the [workspace root](../../README.md), read the First Light preset and evaluate its zoom equation.

```sh
bun -e 'import { parseMilk } from "./packages/mleko/src/milk.ts";
const text = await Bun.file("verification/fixtures/first-light.milk").text();
const preset = parseMilk(text);
console.log(preset.values.fdecay, preset.frame.zoom(0, 4))'
```

Expect decay `0.97` and zoom close to `1.014`. Change the second argument to `0` and observe how the bass input affects zoom.

## How-to guides

- To diagnose a rejected preset, start with [importMilk](src/import-milk.ts). Look for a shader version declaration and numbered warp or composite lines. Reduce the failure to a fixture and add a case beside the [parser tests](src/milk.test.ts) or [programmable tests](src/legacy.test.ts).
- Run `bun moon run mleko:test` for the interpreter and `bun moon run playground:gpu` for rendering. Compare the [classic](../../verification/classic/RESULTS.md) and [programmable](../../verification/programmable/RESULTS.md) evidence for the affected path.

## Reference

[The entry point](src/index.ts) exports `parseMilk`, `importMilk`, `programmableMilk`, `VisualScene`, `FirstLight` and `firstLightInput`. An import returns either `kind: "stereo"` with a preset or `kind: "graph"` with a scene.

## Explanation

The fixed stereo path can replay captured audio signals. More complex presets need a render graph for equations, warp geometry and shader passes. A successful parse establishes that a file can be interpreted. Frame comparisons measure how closely its output matches projectM. See [ADR 0012](../../docs/adr/0012-milkdrop-fidelity.md).
