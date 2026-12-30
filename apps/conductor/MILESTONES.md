# Conductor source history

The 49 prototype folders were imported as one sequence based on their original manifest timestamps. Each commit records the source folder and its manifest hash. These are import commits, not the original development dates. Each revision preserves the source, tests, scores, runtime assets, supplied WASM and any prebuilt controls. Generated HTML, evidence, dependency installs and compiler caches remain outside Git.

Use `git log --oneline -- apps/conductor` from the repository root. To read an earlier file without switching branches, use `git show REV:apps/conductor/README.md` with a revision below. A new sparse worktree needs `apps/conductor`, `packages/effect-knobs` and `vendor/pleat`.

| Milestone | Source folder | Revision |
|---|---|---|
| 1 | `source` | `1ffa628` |
| 2 | `source` | `ef71d1c` |
| 3 | `source` | `ebb143d` |
| 4 | `source` | `dd9aaee` |
| 5 | `source` | `060e055` |
| 6 | `source` | `92429ca` |
| 7 | `source` | `26f92da` |
| 8 | `source` | `8831bb3` |
| 9 | `source` | `1600998` |
| 10 | `source` | `db28203` |
| 11 | `source` | `afad3b4` |
| 12 | `source` | `22ace60` |
| 13 | `source` | `7e5d876` |
| 14 | `source` | `1b70fc9` |
| 15 | `source` | `7485978` |
| 16 | `source` | `7c58674` |
| 17 | `source` | `22927b2` |
| 18 | `source` | `44f947e` |
| 19 | `source` | `0eddca7` |
| 20 | `source` | `410a6c4` |
| 21 | `source` | `32245c4` |
| 22 | `source` | `c821164` |
| 23 | `source` | `5ba3761` |
| 24 | `source` | `61f83e6` |
| 25 | `source` | `11289c6` |
| 26 | `source` | `cf5d460` |
| 27 | `source` | `9e2235b` |
| 28 | `source` | `ff5b8cc` |
| 29 | `source` | `cfd40ed` |
| 30 | `source` | `a546eb9` |
| 31 | `source` | `cd1deab` |
| 32 | `source` | `3ea4d33` |
| 33 | `source` | `51ce8a6` |
| 34 | `source` | `1a6819c` |
| 35 | `source` | `ca4ce36` |
| 36 | `source` | `900528b` |
| 37 | `source` | `6f4c89f` |
| 38 | `source` | `f30f333` |
| 39 | `source` | `bbe3993` |
| 40 | `source` | `a6e6cad` |
| 41 | `source` | `4f31e85` |
| 42 | `source` | `eb22f20` |
| 43 | `source` | `c850188` |
| 44 | `source` | `2d6df5c` |
| 45 | `source` | `ede9814` |
| 46 | `source` | `50392cd` |
| 47 | `source` | `1e34cfe` |
| 48 | `source` | `108dd40` |
| 49 | `source` | `5a79c30` |
