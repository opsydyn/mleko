# First Light comparison criteria

Capture canvas pixels at 640 × 400 and DPR 1. Compare the five native checkpoints against both an independently analysed stereo input and a replay of the native signal trace. Use all RGB channels. At each checkpoint allow mean absolute error of 3 levels per channel across the frame and up to 3% of pixels with any channel differing by more than 16. Additionally, in the interior (16-pixel margin), the red-channel foreground above 48 must have precision and recall of at least 90% within a two-pixel neighbourhood, when present. Report empty masks explicitly. Keep failures visible.

Removing history, exchanging stereo and freezing bass must each change the active result. Dimming the presentation for the first 59 frames must produce a different frame 30 and an identical frame 60 after release. Collect timing separately at a 1920 × 1080 backing size on a hardware adapter. Browser submission intervals measure delivered frame cadence, not GPU execution time.
