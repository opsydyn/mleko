# ADR 0004 — Separate rendering from device deadlines

Accepted for finite play.

The first live slice synthesized the current period inside CPAL. In the 512-frame baseline, a 10.046 ms fill left less than one millisecond for the rest of a 10.667 ms cycle. The operating system can also schedule a client too late even when its fill is cheap. These are distinct risks.

Render mono on the control thread into an rtrb 0.4.1 single-producer single-consumer queue (MIT or Apache-2.0). Before opening the stream, prefill the next power of two above one eighth of a second. At 48 kHz that is 8192 frames or 32 KiB. Refill in at most 256-frame commits. Memory is independent of song length. In the callback, read the ready frames, duplicate to the device channels and update atomic diagnostics. Preserve the same sample cursor and DSP as offline. Stop fades immediately at the read head even if the queue is full. An empty queue causes explicit failure and silence instead of late playback.

Report application deadlines, queue starvation, maximum callback gap and CPAL xrun notifications separately. A device callback that never runs cannot be rescued by queuing more samples upstream. JACK determines its own period. Do not silently retune another user's audio server. A future interactive controller will need a shorter mutable horizon or boundary-aware invalidation of speculative audio.
