# 0064 · Audition a transient scene merge before staging

Accepted for Phase 3.40.

Expose the start, end and role of each pending arrangement scene in the editor overview. Keep the selection in the web panel. Choose whole scenes at their written locations. Selecting a different source at the same range replaces that selection. Refuse partial overlap. Sort by bar, preserve gaps and limit the selection to eight scenes from at least two proposals.

The editor Wasm instance checks the musical head and journal tip, resolves the existing splice recipe, and returns a standalone review packet plus current and proposed scores. Preview never stages. Keep score serialization and revision handling in Rust. Use the existing bounded worker renderer and two synchronized buffers for each two-bar transition. Start on B. Count playback only when B spans the downbeat using the existing listening clock. Changing selected music clears all checks. Changing review focus leaves the score unchanged.

Require one audition per interior source change, including entrances and exits into the current score. Adjacent scenes from one source form a continuous run. This panel previews linear joins only. Rust validates the song wrap. Checks indicate playback and do not measure audible quality. They are local to a draft, separate from a saved focused approval receipt. Existing imported proposals retain their original review flow.

Stage creates a pending plan with the original source IDs and opens normal A/B review. No new vote authority, audio callback work, journal format or Mac host changes.
