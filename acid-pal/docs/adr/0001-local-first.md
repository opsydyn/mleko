# ADR 0001 — Local-first, headless first

[ADR 0018](0018-rust-reference.md) supersedes the language choices below.

Status: accepted for the headless slice by ADR 0002.
Keep audio and MIDI on the local machine. Validate a headless instrument before UI or cloud. Blood is experimental; Effect is fallback; Rust is proposed for real-time audio. Revisit after feasibility tests. Consequence: fewer infrastructure dependencies, but native integration must be tested on actual macOS hardware.
