# ADR 0039 — A full-length signal path check

Use an authored Rust score for AP-001. The example creates the bank, arranges eight scenes, bakes the five controls into a normal v1 score and checks every clip seam. Commit the generated score so that an offline build only needs the existing player toolchain. Check score regeneration and compare the embedded download to it. The web app still opens on the shorter Pressure example.

An arrangement proposal on a long song uses the time budget of its changed span, including gaps. Check both potential loop seams before accepting a bounded audition. Fall back to the full budget if a section cannot loop. Keep the two-minute cap for every agent render and for the fixed-order pattern journal.

Exercise the complete signal path six times offline, recording once and parsing that take for subsequent replay. Use 512, 256, 128 and a non-dividing 509 frames to ensure decisions never depend on the block grid. Prefill each audio block with NaNs and check the sample cursor, duration, finiteness, headroom and exact float bits. Measure elapsed fills separately. A busy host can stall an offline process arbitrarily. This test proves rendering continuity and reproducibility and has no access to the output clock.
