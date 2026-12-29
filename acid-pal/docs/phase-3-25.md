# Phase 3.25 · Live replies

## Try a jam

Open Chain-3.25.html in a desktop browser at a low monitoring level. Choose **Jam 01 → Play**. The Effect Knobs reply row appears during unlocked score playback. Tap Ghost, Slingshot and Rattler. The first phrase enters at the next available downbeat. The original chain plays one bar between queued answers. A late launch waits for the following bar. Keep turning the knobs.

- **Cut Queue** disconnects Auto Link and drops all future reply bars. The bar you hear finishes naturally. A valid manual pattern cue also takes priority.
- **Stop** or **Esc** stops the whole pass with a short fade.
- The answers are temporary. They do not consume pattern slots, overwrite automation, earn listening credit or change a proposal’s status. Use History and A/B Review separately for any permanent decision.

The 27-second WAV is an offline demonstration through the Rust queue in the browser build. It uses Jam 01 bars 81–96 at 142 BPM. The chain plays bars 81, 86, 91 and 96. Ghost enters at 1.69 s, Slingshot at 10.14 s and Rattler at 18.59 s. No model or audio device was used to generate this example.

## Bring in new replies during playback

Choose **Open** and load the included Jam-01.history.json. Press **Play**, then **Load Replies** and select Pick.history.json. Tap SoftLanding or GhostLift. These two files share an exact history. The built-in Jam 01 button starts a separate project with different IDs. End the pass and open the new history separately to review or keep its proposals.

For a connected session, start from the same saved history in Chain and in the local Astra session. Use the updated MCP executable and the [jam skill](../integrations/astra-6.3/acid-pal-jam/SKILL.md). In a compatible Chromium browser choose **Auto Link** and select the trusted MCP project folder named song, one level above agent-output. Wait for the linked indicator before asking for a reply. Only newly published jam histories are considered. If directory selection is unavailable, use Load Replies.

> Answer bars 81–82 with a two-bar phrase. Keep the low D, change the pickup and leave room for my filter moves. Rehearse once and submit one pending reply.

The last eligible plan in a batch plays first. Other choices appear on the pads. Use a fresh batch ID for each call. The link polls for new files and checks the operator switch. It does not stream your microphone, live cursor or knob movements to Astra. Keep the tab foregrounded. A disabled or changed MCP switch disconnects the link when detected. Stop locally for an immediate halt.

## Verification

Run the arrangement, allocations, song_review and mcp integration suites with the arrangement feature. Build the player and run the parity checks. For the live browser test set ACID_PAL_LIVE and ACID_PAL_REPLY to the two absolute fixture paths above, then run player/check_song_history.py. The browser test substitutes the folder picker and uses real history bytes and a real AudioWorklet. Physical device latency and xrun validation remain outstanding.
