# Where the vendored specification came from

| | |
| --- | --- |
| File | `opensubsonic.json` |
| Fetched from | https://opensubsonic.github.io/docs/openapi/openapi.json |
| Fetched on | 2026-12-07 |
| SHA-256 | `fe32e867ac61b0c3d3223dfbdf8d8319070b4cdabd08d964fec7882ccdac9463` |
| Size | 453,599 bytes |
| Document | OpenAPI 3.0.0, `info.version` 1.16.1, 87 paths, 195 schemas |
| Upstream repository | https://github.com/opensubsonic/open-subsonic-api |
| Upstream head when fetched | `dfbfccf427c2dd33f6a9effd68a5de427c2aec83` (2026-11-13) |
| Last upstream commit under `openapi/` | `62ece71da11833d66cc71ec9f4a34c362a3d0153` (2026-11-12) |
| Licence | Apache-2.0, copied here as `LICENSE`. The repository has no NOTICE file. |

The file is the published site's copy, byte for byte. It was not checked against a
build of the upstream commit, so the commits above say what upstream was when it was
fetched, not that the file was built from them.

Do not edit `opensubsonic.json`. A change the generator needs goes in a patch that is
applied when generating, so the difference from upstream stays readable.

## Patches

Applied in this order by `bun run generate`.

| Patch | What it changes | Why |
| --- | --- | --- |
| `untyped-xml-errors.patch.json` | Removes the `text/xml` alternative from the binary responses and from `hls.m3u8` | Upstream leaves it as an untyped object marked "TO BE DESCRIBED", and the `httpapi` output for it does not type-check |
| `unrated-is-zero.patch.json` | Lets `userRating` be 0 on an album, track, artist or directory | Navidrome 0.65.0 sends `"userRating": 0` for an album nobody has rated, where upstream says 1 to 5. Seen on albums; applied to the other three on the same reading |
