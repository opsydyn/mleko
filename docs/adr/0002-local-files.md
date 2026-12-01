# Local audio and preset selection

Use browser file pickers in the Effect UI playground. A user can change either input independently. Decode MP3s to stereo-accessible PCM at 48 kHz using Web Audio. Playback and analysis read the same decoded buffer and playhead. An explicit transport action starts audible playback. Scope teardown stops playback and closes the audio context.

Read a local MilkDrop preset as data. Support the fixed-function stereo line renderer, its scalar parameters and a bounded arithmetic grammar for supported per-frame assignments. Reject unsupported options with the offending field or line before replacing the running preset. The audio and generic GPU packages remain independent of MilkDrop. Keep the previous inputs on read or decode failure, and give the most recent selection precedence when reads overlap.

Verify both file pickers in the production browser, using a real encoded MP3 and modified First Light colours. Exercise invalid files and the transport. Retain the existing native comparison for the built-in scene.

The scene carries its frame-input binding as a GPU vocabulary property. On a valid preset selection Effect UI commits the preset's binding and keyed passes together. Changing only colours or equations reuses the same pipeline descriptors. The audio playhead remains independent of a scene replacement.

The browser tests use a two-second stereo MP3 with silence followed by a left-channel 440 Hz tone. They inspect the samples written to WebGPU, capture the pixels from a modified border, exercise file rejection and out-of-order completion, and verify the downloadable example against the original fixture. [File-picker tests](../../apps/playground/browser/files.spec.ts)
