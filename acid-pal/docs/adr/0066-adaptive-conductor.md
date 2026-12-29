# 0066 · Adaptive phrase direction

The performer enables Conduct. Rust takes the next turn every fourth bar on the existing audio clock. The initial phase follows the position at arming. Each subsequent turn depends on the current phase, continuous manual holds, the actual line played and any reserved reply. The conductor keeps a fixed-size summary and clears it at each turn. Cancelling clears guidance and queued replies with the existing controls. A playing bar can finish safely.

Count two points per attack and one per accent or slide. An average of 22 points per bar indicates a busy phrase. These are musical heuristics. A continuous half-octave cutoff movement votes three points, while resonance, envelope, decay and accent vote one each at the existing motion thresholds. A sampled release resets the lane. Only the dial switches supply live motion, so guidance cannot vote for itself.

A fall of two votes, silence or a busy reply without a push favours a return. A rising gesture or sparse reply can restart a build directly from a return. A scheduled reply on a build boundary preserves its drop. Every drop gets a return. The player owns held knobs, notes, stop and approval. Guidance changes only unheld cutoff, resonance and accent. Take replay follows the captured events without rerunning the policy.

Astra works outside the callback. The saved performance path measures the last two complete four-bar spans ending at the requested call when available. Recorded targets can include guidance. The live suggestion leaves all five dial targets unset and yields a rest if the desired edit cannot fit. Only explicit rehearsal and submission can stage it. No microphone, transport polling or inference runs in the audio thread.
