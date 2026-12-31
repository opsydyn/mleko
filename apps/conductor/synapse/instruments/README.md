# Synapse Instruments

From the extracted kit root, run `node synapse/instruments/server.mjs` with Node 24. From a source checkout first run `npm run synapse:build` in `apps/conductor`. Open the private URL printed in the terminal in Chromium. Keep it private because its token grants operator access. The server listens on loopback port 8774 by default. Stop with Ctrl+C.

## Try Taffeta without a model

1. Open Discoveries. If the library already contains notes, choose New note. Choose Experiment as the record type and click Insert Taffeta test while the body is empty.
2. Keep the plan standalone or link it to a saved conclusion. Save the discovery.
3. Drop one audio file on the Taffeta panel or click to choose a file. Click Review scan, check the file and approve one run. Scanning is silent.
4. Inspect the level envelope, pink transient markers, stereo and dynamics meters and three frequency bands. Save as conclusion to retain the report. On a linked plan you can instead save support or a challenge to update the evidence graph. Discard clears the pending result.
5. Select the saved finding on the graph to read the numbers. The graph retains the report and timestamps. The detailed 96-bin display is available during review.

## Agent requests and sharing

The default team uses local Ollama with llama3.2. Configure other providers with `node synapse/instruments/server.mjs agents.json` using the [Relay format](../relay/README.md) in Plan, Draft, Draft, Review, Final order. Provider charges can apply.

Ask the team to propose a Taffeta scan. A permitted agent can append a proposal to a public deliverable.

```text
Check the recording for phase cancellation.
DISCOVERY {"kind":"experiment","target":0,"title":"Check mono compatibility","body":"taffeta audio","quote":"Check the recording for phase cancellation."}
```

A target of 0 is standalone. A positive target identifies an attached reference by position. Review and approve the plan after the run, then open it in Discoveries. Only the operator can choose the file and authorize scanning. Agents receive no file access.

The default score keeps results local. To invite agent interpretation, set the memory block to `access approved`. When saving a scan as a conclusion, explicitly allow future attachment. The saved shareable summary omits the fingerprint. After clearing the previous team session, attach this conclusion to a new objective and confirm the exact text sent to participating providers. Evidence linked as support or challenge remains local.

## What the meters mean

Taffeta's Weave, feature and discovery routines run in Blood/WASM in the browser. Mono is mirrored. Multichannel inputs use Taffeta's stereo fold where a layout is known. WAV and AIFF PCM decoding is built in. Other codec support depends on the browser and may involve resampling.

- Correlation measures normalized left/right cross-power. Mono change compares mid-channel power with average channel power. Side power is the percentage in the difference channel.
- Sample peak and whole-record RMS use full-scale amplitude as reference. Crest is their difference in dB. These are sample measurements, not true peak or integrated LUFS.
- Low, mid and high show normalized energies from Taffeta's three overlapping filters with nominal corners at 160 Hz and 3 kHz. Values describe spectral balance approximately.
- Transient candidates are detected from changes in energy and peak level. The display marks up to nine strongest candidates in time order. Silence and undefined ratios are handled explicitly.

## Score and storage

The [complete score](Instruments.mleko) extends [Laboratory](../laboratory/README.md). Its synthetic stereo sweep remains available.

```mleko
instruments {
  taffeta permit
  seconds 600
  megabytes 128
}
```

Taffeta can be set to `off`. Seconds allow 1–1800 and megabytes allow 1–256 in decimal units. File size is checked before reading. Duration and the 86,400,000-frame ceiling are checked after decoding, so large compressed files may need substantial memory. Scans share the Laboratory run budget. A confirmed attempt consumes one run even on decode failure. The synthetic sweep frame limit applies only to generated tests.

The browser sends numerical measurements, envelope, transient positions, byte count and a SHA-256 file fingerprint to the private local server. Audio samples, tags and filenames stay in the browser. The server validates the report shape and bounds and trusts the operator's browser to perform the measurement. A fingerprint can identify known files. Saved local reports include it for provenance. Identical files cannot add multiple laboratory votes to the same conclusion. A re-encoded file has a different fingerprint.

Saved records use plaintext SQLite in `~/.mleko/synapse-instruments`. Override with SYNAPSE_INSTRUMENTS_DIR. Clearing the session or restarting loses pending results. The source checkout includes `npm run synapse:instruments:test` with analytical and local-provider browser tests. FFmpeg enables extra AIFF, FLAC and MP3 fixtures.
