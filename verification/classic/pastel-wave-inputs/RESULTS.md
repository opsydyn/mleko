# Custom waveform precision and feedback in Pastel Primer

Matching projectM's float32 custom-wave smoothing and scaling made all 2,048 filtered stereo values from frames 1 and 2 agree bit for bit. The previous calculation differed in 1,360 values. All 3,072 captured frame-2 vertex components now agree after accounting for the Y-axis convention. The unit regression checks four independently captured channel digests.

At frame 2 the incoming history, old blur and raw warp agree. Drawing the four thick waveform copies with the native vertices yields 2, 5, 13 and 16 differing texels respectively. On the first copy, segment 842 covers pixel (291,172) in projectM and (291,173) in WebGPU. Frame 3 starts with those sixteen differing history texels while old blur still agrees. The discrepancy therefore survives substitution of exact vertex and audio inputs.

The 44 controls for frames 2 through 12 independently replace incoming history, old blur, both or neither. Each reports RGB mean absolute error, differing texels, outliers and peak channel error. At frame 12 supplying both native inputs leaves 93 differing raw warp texels, zero outliers and a maximum error of four levels. A trial viewport rounding change improved frame 2 but regressed held-out coverage. The production change is limited to the verified waveform arithmetic. [Controlled draws](controlled-draws.json)

The ordinary replay covers every renderable original, or 2,705 checkpoint comparisons. All 501 prior matches remain within tolerance. All 40 divergent originals still miss at least one checkpoint. Zero checkpoints changed classification. The eleven original-byte rejections retain their own entries. [Full ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)
