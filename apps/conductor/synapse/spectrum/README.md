# Synapse Spectrum

[Mac testing guide](../../MAC-HANDOFF.md) · [Complete score](Spectrum.mleko)

Use Open Spectrum and load A mix. The reference is optional. The score controls which acoustic estimates can inform listening preferences.

```mleko
  context {
    genre audio
    section audio
    certainty 65
    scope exact
    metadata off
  }
  spectrum {
    genres [trance techno metal house ambient acoustic jazz rock pop classical hiphop drumandbass electronic]
    sections [intro buildup drop breakdown verse chorus bridge outro]
    margin 6
  }
```

The browser extracts features from decoded mix samples. Blood/WASM scores genre candidates using rhythm, spectral balance, attack, sustain and stereo information. Section rules use changes in energy, position, repetition and structural markers. See genres.blood and sections.blood.

Scores are heuristic evidence, not calibrated probabilities. Ambiguous or excluded winners stay unresolved. Compare the top two scores, audition the passage and correct the label if needed. Other and cue are manual choices. Metadata stays off. Learning requires separate consent.
