# Originals that neither Mleko nor projectM loads

> **Superseded on 10 December 2026.** Mleko now joins equation lines as MilkDrop 2 does and loads all eleven originals. projectM still rejects them. [The eleven originals projectM rejects](../split-names/RESULTS.md)

All eleven originals that fail Mleko's original-byte import also fail to load in projectM 4.1.3. The pinned reference reports `Preset failed` for each and renders no frames, so Mleko's rejection matches the reference and there is nothing to compare. [Native load results](native-load.json)

Nine of _martin_'s presets split one name across two code lines:

```
per_frame_22=k1 =  is_
per_frame_23=beat*equal(index%2,0);
```

projectM's `PresetFileParser::GetCode` joins code lines with a newline, so its evaluator reads two names, `is_` and `beat`, and refuses the per-frame code. Mleko stops at the same token. The other two originals also fail in both:

- _Rozzor & Neuro - Starover (Semicolon Mix)_ fails just after `-sign(ypos)`;
- _Zylot & Idiot24-7 - Unknown Power Source_ fails with an unclosed parenthesis in a long per-pixel `atan2` expression.

Joining the lines without a separator would let the nine _martin_ presets load in Mleko, but they would then render where projectM shows nothing.

| Original                                  | Mleko                                | projectM 4.1.3 |
| ----------------------------------------- | ------------------------------------ | -------------- |
| Rozzor & Neuro - Starover (Semicolon Mix) | per-frame: unexpected token `yspeed` | load failed    |
| Zylot & Idiot24-7 - Unknown Power Source  | per-pixel: expected `)`              | load failed    |
| martin - Thinking about you               | per-frame: unexpected token `beat`   | load failed    |
| martin - disco mix 1                      | per-frame: unexpected token `beat`   | load failed    |
| martin - fruit machine                    | per-frame: unexpected token `beat`   | load failed    |
| martin - liquid gold                      | per-frame: unexpected token `beat`   | load failed    |
| martin - purple pulsator                  | per-frame: unexpected token `beat`   | load failed    |
| martin - sparky caleidoscope              | per-frame: unexpected token `beat`   | load failed    |
| martin - the Dome ps2                     | per-frame: unexpected token `beat`   | load failed    |
| martin - the Dome ps3                     | per-frame: unexpected token `beat`   | load failed    |
| martin - the forge of Isengard            | per-frame: unexpected token `beat`   | load failed    |

## Reproduce

Run the pinned reference on each original, with `MLEKO_TRACE` set and `MLEKO_TEXTURE_DIR` naming `packages/mleko/assets`:

```sh
"$REFERENCE" "$PACK/Milkdrop-Original/martin - disco mix 1.milk" "$OUTPUT"
```
