# OSC input for Conductor Port

The optional Node bridge lets a controller, DAW or show-control tool on this computer send OSC over UDP. The player runs in a browser. The bridge handles small control messages and never receives the audio tracks or recording.

## Cinema

Run `node tools/port-osc.mjs --cinema` in the kit and open the printed local address. [Cinema](Cinema.mleko) uses Duplex’s mappings. With **Link** enabled, **REC** captures controller changes alongside the stereo output and stage. After **STOP**, choose **Movie** or **To disk** to export. The movie contains no control traffic or device identifiers. It includes the recorded score, which may contain OSC paths.

## Duplex

Run `node tools/port-osc.mjs --duplex` from the extracted kit. Put the player flag before any port options. Open the printed local address, enable OSC under **I/O**, and leave **Link** lit on the Gestures panel. The [Duplex score](Duplex.mleko) uses the assignments below.

1. Press **REC** on the stereo recorder. Start the decks or continue an existing mix.
2. Send changes to `/port/morph` and `/port/b/drums`. Try different values on consecutive laps of a beat loop. The stereo take captures the live main output. The session keeps accepted movements in chronological order, including repeated beats.
3. Press **STOP** to keep both. Use **Play** on the recorder to hear the take with the recorded gestures. Use **Replay** on Gestures to run the editable score. Export the **Session** to carry the audio and synchronized performance together.

OSC timing starts at browser receipt. The recorded movement uses the audio sample clock. **Snap** affects the score edit only. The bridge cannot restore lost packets or compensate for sender jitter. Transport messages control the decks live. They do not arm or stop the recorder. Turn **Link** off before recording for stereo alone.

## Longplay

Run `node tools/port-osc.mjs --longplay` from the kit. Put the player flag before the port numbers. Enable OSC under **I/O**, select **Free** on the Gestures panel and press **Write**, then **Play**. **Keep** saves all accepted movements at distinct beats into the applied score. The timestamp is the browser’s receipt time. UDP loss, bridge rate limits and controller precision still apply. The [Longplay score](Longplay.mleko) uses Port’s default mappings.

## Trace

For the Trace player use `node tools/port-osc.mjs --trace` instead of the Port command below. Put `--trace` before any HTTP or UDP options. Enable OSC under **I/O**, press **Write** on the gesture rack, then **Play**. Send values for any mapped continuous lane. Press **Keep** to write the movements into the applied score. Replaying a saved pass needs no OSC traffic.

## Connect

1. From the extracted kit directory run `node tools/port-osc.mjs` with Node 24. No package installation is needed.
2. Open the printed address, normally `http://127.0.0.1:8088/`. A player opened directly from disk cannot receive UDP.
3. Enable **OSC** in Port. Wait for the UDP address to appear. Configure the sending application to use **127.0.0.1**, UDP port **9000**, with one float per fader and a press and release for each button.
4. Choose an assignment in the hardware panel or edit the score. Apply your change and return to the performance controls. Start playback from the player to enable audio in the browser.

The default [Port score](Port.mleko) already includes this line inside the `carbon` block. Edit it to use a different OSC address.

```mleko
    control(ring.scatter, by: osc("/port/scatter"))
```

With this mapping applied, sending a float of 0.8 to `/port/scatter` should disperse the figure. Send zero to bring it back. Use a button that emits **1** on press and **0** on release for a transport control. Repeating the pressed value alone will not rearm the button.

For a quick loopback check, the following Python 3 snippet sends the example float and then releases it. Use the actual port shown in Port.

```python
import socket
import struct
import time

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sender:
    for value in (0.8, 0.0):
        payload = struct.pack(">16s4sf", b"/port/scatter", b",f", value)
        sender.sendto(payload, ("127.0.0.1", 9000))
        time.sleep(1)
```

Turn OSC off to disconnect the tab. When the last client disconnects, the bridge releases the UDP socket. Press **Ctrl+C** in the terminal to stop the HTTP server too. To avoid a port conflict run `node tools/port-osc.mjs --http 8089 --udp 9001` and update the browser and sender. Setting either port to zero requests an available port. An automatic UDP port may change on reconnect.

## Included assignments

| Address | Control |
| --- | --- |
| `/port/mix` | Crossfader from Deck A to Deck B |
| `/port/main` | Master volume in Port. During a gesture pass this controls the performance trim before the master. |
| `/port/play` | Play or pause both decks |
| `/port/a/play`, `/port/b/play` | Play or pause one deck |
| `/port/a/bass`, `/port/b/drums` | Deck A bass stem and Deck B drum stem gains |
| `/port/fold` | Taffeta fold |
| `/port/scatter`, `/port/morph`, `/port/abstract` | Stage swarm, shape and abstraction |

## Wire format and limits

- Use case-sensitive literal addresses of up to 64 ASCII bytes including the initial slash. Segments contain letters, digits, underscores or hyphens. Empty segments and wildcards are invalid.
- Send one OSC 1.0 argument. Big-endian int32 (`i`), float32 (`f`), true (`T`) and false (`F`) are accepted. Finite numbers are clamped to 0–1. Scale faders to this interval at the sender. A MIDI-style integer of 64 would saturate at 1.
- Immediate bundles use OSC timetag 1. Nested bundles are allowed to four levels with at most 32 controls per packet. Use standard OSC four-byte alignment and zero padding. Datagrams over 4096 bytes, scheduled bundles or malformed elements cause the whole packet to be discarded.
- Rate limits allow 256 control values per second with a burst of 64. The parser accepts up to 512 datagrams per second with a burst of 128. Excess packets are dropped whole. A slower stream of current values is preferable to a backlog. UDP does not guarantee delivery.

## Scope and diagnostics

The bridge listens on IPv4 loopback only. Any local application able to send UDP to this port can drive mapped controls while OSC is enabled. This setup is intended for a trusted machine. A controller on a phone or another computer cannot connect directly. Each enabled tab receives the same events, so use one active tab when performing.

The HTTP server exposes only `GET /` for the packed player and `GET /osc` for a same-origin event stream. It validates Host and origin information and permits up to four subscribers. The first event is named `ready` and includes the UDP port. Subsequent messages contain only the OSC path and normalized value. There is no replay of stale controls after reconnecting.

If the player reports that the bridge is unavailable, check that the terminal is still running, the page was opened at its exact printed URL and another application has not taken the UDP port. Re-enable OSC after correcting the issue.

Run `node tests/port-osc.test.mjs` for offline decoder tests. Run `node tests/port-osc.test.mjs --loopback` to include real UDP delivery, HTTP origin checks, connection teardown and occupied-port recovery. These tests use temporary ports on this computer. The packaged browser test, `python3 -B tests/conductor-port-osc.py`, uses Chromium and Playwright to exercise the full route from a UDP sender through the local bridge to the decks and visuals.
