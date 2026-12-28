# Local audio and channel layouts

Drop a recording on the left or right half of the player to replace that deck. Dropping two files assigns them to A and B in order. If decoding fails, the previous recording stays loaded. When you drop another file onto the same deck before analysis finishes, the latest drop wins. A successful replacement pauses that deck at the start. Press **Play both** to rejoin the other deck.

Browser decoding produces 48 kHz PCM. Mono and stereo pass directly to the existing analyser. For more than two channels the player creates a stereo mix once, before analysis. Playback, stem selection, the waveform and exported stems all use this same mix. Summing dry stem exports reconstructs the stereo mix.

Web Audio exposes channel count without individual speaker labels. The following assumptions apply to decoded channels in order. L and R stand for left and right, C for centre and LFE for the low-frequency effects channel.

| Channels | Assumed order | Fold into stereo |
| ---: | --- | --- |
| 3 | L, R, C | Add C to both sides at 0.7071 gain |
| 4 | L, R, rear L, rear R | Average front and rear on each side |
| 5 | L, R, C, surround L, surround R | Add C to both sides and the corresponding surround to each at 0.7071 gain |
| 6 | L, R, C, LFE, surround L, surround R | Same as five channels, omit LFE |
| 7 | L, R, C, LFE, rear C, side L, side R | Same as six channels, add rear C to both sides at 0.5 gain |
| 8 | L, R, C, LFE, rear L, rear R, side L, side R | Add C at 0.7071 gain, add rear and side at 0.5 gain on each side, omit LFE |
| More than 8 | Discrete channels | Sum alternating channels to left and right if the browser can decode them |

As in the Web Audio 5.1 downmix, the dedicated effects channel is omitted. Full-range bass in the other channels remains in the mix. A file carrying only LFE will be silent. If a multichannel sum exceeds full scale, a single constant trim applied to both sides preserves the stereo balance. For unusual speaker orders, ambisonics, discrete instrument channels or an essential LFE signal, use a prepared stereo mix.

## Automated checks

Run `python3 -B tests/conductor-files.py` with Python, Playwright, Chromium and FFmpeg installed. The test creates diagnostic tones and silence in memory, dispatches file drag and drop events to the offline player, and sums the four exported float WAV stems for each tested signal. It checks channel placement and peaks, silent decisions, cancellation, recovery from failed imports, and replacement during playback. [Recorded results](evidence/conductor-files.json) cover one through eight input channels, including 22.05 kHz mono WAV, 44.1 kHz silence, 48 kHz surround WAV and 96 kHz FLAC. Larger layouts depend on browser support and have no automated decode coverage.
