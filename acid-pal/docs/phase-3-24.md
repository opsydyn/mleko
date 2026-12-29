# Phase 3.24 · Undertow

Open Chain Studio, choose **Open** and load **Undertow.history.json**. The latest pending plan develops a two-bar motif from bars 81–82 of The Harmonica. This scripted example travelled through the local jam MCP server. No model session or personal approval was used.

Use **First Scene → Listen**. Switch A and B while the loop runs. Stop before choosing **Next Scene**. Close returns to the pending plan.

| Scene | Bars | Listen for |
| --- | --- | --- |
| Breakdown | 49–52 | The sustained low D remains as the answering notes disappear. |
| Build | 93–96 | Accents strengthen and cutoff rises to 1760 Hz. Step 16 glides from A♯2 into D2 across the boundary. |
| Drop | 97–100 | The first attack is accented as the motif enters Signals. |
| Return | 161–164 | The original notes return with a darker ending at 153 Hz. |

**A/B Review** focuses on bars 93–96 with context at 92 and 97. Hear the focused bars in full on both sides and stop. **Accept** applies all four scenes together. **Later** keeps them pending. Review the other scenes separately before deciding.

The full Evolution render runs 5 minutes 24.5 seconds at 142 BPM. The comparison plays bars 92–101 of the original followed by the same bars of Undertow at 16.90 seconds. Both were measured at −23.58 LUFS integrated after constant gain adjustment. Only the comparison has short edge fades and matched gain.

## Reproduce

Build the release CLI and Chain Studio. Run `python3 tools/pick-demo.py NEW_DIRECTORY Jam-01.history.json --arc`. The [recipe](../compositions/ap-001/the-harmonica.arc.json) can be adapted with the [local Astra skill](../integrations/astra-6.3/acid-pal-jam/SKILL.md). Run `cargo test --release --locked --test song_review --test mcp` to test arrangement scope, failures and journal safety.

For the browser check, set ACID_PAL_ARC to the absolute path of the new Undertow.history.json and run python3 player/check_song_history.py against the built player. The test only decides a disposable copy.
