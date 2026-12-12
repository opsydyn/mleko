# @opsydyn/opensubsonic-effect

An Effect client for OpenSubsonic metadata and audio streams. The client speaks protocol 1.16.1.

## Tutorial

Run `bun moon run opensubsonic-effect:test` from the [workspace root](../../README.md) with `OPENSUBSONIC_NAVIDROME_URL` unset. Follow the [unit tests](src/unit.test.ts) from request construction to the [ping response](test/fixtures/ping.json). Compare a successful envelope with [wrong credentials](test/fixtures/wrong-credentials.json). The separate server tests are skipped in this mode.

## How-to guides

### Exercise a real server locally

With Docker Compose, FFmpeg and local port 4533 available, run these commands from this directory.

```sh
bun run test:navidrome
bun run navidrome:down
```

The [fixture](navidrome/fixture.sh) generates two tones. The [server](navidrome/compose.yaml) binds to localhost and uses a disposable account. Run the second command after a failed test as well.

### Refresh the generated API

Review the [specification and patches](vendor/PROVENANCE.md), run `bun run generate` in this directory and inspect both generated files. Use `bun run generate:check` to detect drift without writing files.

## Reference

- [`connect`](src/client.ts) requires an Effect HTTP client and a connection with `url`, `clientName` and `credentials`. Supply the server base URL without `/rest`.
- `api` exposes the generated operations. Pass JSON results to [`unwrap`](src/envelope.ts) to handle protocol failures.
- `stream` reads audio. [Byte ranges](src/byte-range.ts) start at zero and include the last requested byte. See [stream errors](src/stream.ts).

## Explanation

A server can return an HTTP success with a failed protocol envelope. Separating transport and envelope handling keeps that distinction visible. Audio responses carry bytes and range metadata, so the stream path handles those responses separately.
