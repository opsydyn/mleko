# ADR 0021 — Local MCP tools and human approval

Accepted for Phase 2.3. The [branch journal](0019-musical-branches.md) stores the music. The [audition engine](0020-variation-audition.md) determines what a human would hear after merging.

## One project per local process

A client launches `acid-pal mcp serve PROJECT --actor NAME` over standard input and output. The Rust executable handles the tools subset of [MCP 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) and 2025-06-18. Each request is a line of JSON-RPC up to 64 KiB including the newline. Negotiate the version, then wait for `notifications/initialized` before tool discovery or calls. Only requests can invoke tools. Errors in valid tool calls use `isError`. Successful calls return the same JSON in text and structured content. A single synchronous connection keeps the device, network and model out of the audio path.

The operator chooses a trusted project and a distinct actor name per client. The tool surface accepts musical fields only. It has no shell, caller-specified paths, network listener, device commands, merge, restore, unlock or resume operation. Actors provide local attribution. A process with independent write access to the files or CLI can act outside these constraints. Use a client with only the intended permissions. The project and review contain the entire score and history.

## Shared validation and control

Version 1 human journal entries retain their original encoding. Version 2 entries include an actor and a per-actor operation ID. A fork must start on main. A transform requires that the latest writer on the target fork is the same actor. A human edit ends that authority. Record a short listening note with each transform. Both native and WebAssembly replay enforce the rules. Identical retries return the recorded outcome. A changed request reusing the same ID fails. Main and source revisions guard all previews and mutations that depend on them. An intervening writer cannot replace a numbered entry. Old clients without version 2 support require an upgrade to reopen this history.

The local operator can stop edits, submission, analysis and rendering for a project. Kill and resume each append a state change to `.mcp-control`. Its length marks the generation. Even a rapid resume invalidates work started before a stop. Offline synthesis checks the state every 8,192 frames. Agent publication and local switch changes share a short exclusive file lock on the base. A completed temporary file is published with a no-overwrite hard link. All file access stays outside synthesis callbacks. Local inspection and human commands remain available. The score's own lock independently prevents editing and publishing. Resume never removes it.

## Audition before accepting

An agent can submit one to three of its own edited forks. Rust validates every proposed merge, requires distinct changes in the playing order and checks that the approval record would fit. The immutable review JSON contains the base and numbered records as strings, the main revision and ordered branch names and revisions. The browser replays and validates the entire submission before replacing its current project. No approval is imported. The displayed note comes from the last edit. Saved project ZIPs preserve all earlier notes and seeds.

The worker renders a full pass to preserve filter, accent and glide state. The initial loop spans the first through last affected bars, with exact boundaries from the Rust scheduler. The loop uses 96-frame edge fades and a separate constant loudness trim per side. Full exports keep the full-performance trims. Both sides start at the same frame. The existing 8 ms crossfade switches between them. No file operations, synthesis or model calls run in a Web Audio callback.

Approve arms a specific comparison. Merge applies it to the local browser session after checking the revisions again. Undo appends a restore. Save ZIP exports a new project copy. This handoff deliberately keeps browser edits separate from an active native session. Updating that project requires a separate human CLI merge with current revisions. An agent can never publish a browser approval back to the server.

See the [operating guide](../phase-2-mcp.md) for commands and evidence. Live transport control, hardware adapters, multi-user authentication and continuous synchronization remain outside this slice.
