# effect-knobs-fixture

This small consumer checks the contents of the Effect Knobs tarball in a project outside the workspace.

## Tutorial

From the [workspace root](../../../README.md#tutorial), run `bun run knobs:pack-check`. The check packs the library, installs a copy of this fixture in a temporary directory, typechecks and builds it, then opens the built page in Chrome. Look for the message that the tarball installs, typechecks, builds and runs.

## How-to guides

- Save a screenshot with `FIXTURE_SCREENSHOT="$PWD/fixture.png" bun run knobs:pack-check` from the root. Choose a new output path if you want to keep an earlier image.
- When adding an export, exercise it in [the consumer](src/main.ts) and add an observable assertion in [the runner](../pack-check.ts). Import through `@opsydyn/effect-knobs`.

## Reference

| Control | Expected behaviour                                                    |
| ------- | --------------------------------------------------------------------- |
| Gain    | One Arrow Up step reads 0.5 dB                                        |
| Cue     | Enter reports down while held and up on release                       |
| Sleeve  | Artwork appears square and a missing image yields the Techno fallback |

The runner supplies the local tarballs named in [package.json](package.json). [Vite](vite.config.ts) and [TypeScript](tsconfig.json) both resolve Pleat’s source condition.

## Explanation

Workspace aliases can hide a missing declaration, export or peer dependency. The temporary consumer sees only the package and its declared installation inputs. The runner removes that copy after the check.
