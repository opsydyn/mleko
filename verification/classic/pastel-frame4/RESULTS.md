# Pastel Primer frame-4 warp investigation

The frame-4 warp differs at nine RGB texels after frame 3 ended with byte-identical retained RGBA history. The previous blur attachment also matched byte for byte. The nine coordinates and their native/WebGPU RGBA values are recorded with individually probed shader values. [Measurements](measurements.json)

| Probe | Result among nine locations |
| --- | --- |
| Incoming UV, noise UV and noise color | All measured values agree. |
| UV after the second preset update | All measured values agree. |
| Blur-coordinate Y | Five differ by one representable float32 step in individual probes. |
| Blur texture sample, red channel | Three differ with frame-4-only instrumentation. |
| Main texture coordinate | Six X and seven Y measurements differ with frame-4-only instrumentation. |
| Main texture sample, red channel | Eight differ with frame-4-only instrumentation. |

The synthetic clock uses `(tick + 2) / 60`. A probe threshold of `time > 0.04` altered earlier feedback and gave invalid texture-sample comparisons. Those captures were discarded. Frame-4-only sample probes used `time > 0.075`, preserving frames 1–3. Native probes used frame register 3 and stopped after the fourth warp. Individual probe compilation can change floating-point optimization, so their one-step coordinate differences need a controlled production-output test before identifying a cause.

Two WebGPU A/B changes were tested against the native frame-4 warp. Preserving float32 bits immediately before the blur-coordinate subtraction left all nine pixels unchanged. Preserving bits after the second UV update also left all nine unchanged. Neither change was promoted. The first differing production shader operation remains unresolved. The five-checkpoint corpus classifications still use the preceding verified renderer commit `bcd0e02` and remain 505 matches, 36 visual divergences and eleven original-byte rejections. A replay will follow a verified output change.
