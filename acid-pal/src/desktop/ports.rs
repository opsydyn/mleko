//! One explicitly armed Core MIDI source for the native Chain Studio window.
//! No output port, sysex, clock, or device access on startup.
#![cfg(any(target_os = "macos", test))]

use midir::{Ignore, MidiInput, MidiInputConnection, MidiInputPort};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::{Deserialize, Serialize};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

const CAPACITY: usize = 256;
const DISCONNECTED: &str = "MIDI disconnected";

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase", deny_unknown_fields)]
enum Request {
    List,
    Open { id: String },
    Read { session: u32 },
    Close { session: u32 },
}

#[derive(Serialize)]
struct Source {
    id: String,
    name: String,
}

struct Note {
    at_us: u64,
    bytes: [u8; 3],
}

struct Sink {
    notes: Producer<Note>,
    overflow: Arc<AtomicBool>,
}

struct Inbox {
    notes: Consumer<Note>,
    overflow: Arc<AtomicBool>,
}

fn queue() -> (Sink, Inbox) {
    let (producer, consumer) = RingBuffer::new(CAPACITY);
    let overflow = Arc::new(AtomicBool::new(false));
    (
        Sink {
            notes: producer,
            overflow: overflow.clone(),
        },
        Inbox {
            notes: consumer,
            overflow,
        },
    )
}

// The MIDI callback only copies complete note messages to a bounded queue.
fn receive(at_us: u64, bytes: &[u8], sink: &mut Sink) {
    if let [0x80..=0x9f, 0..=127, 0..=127] = bytes {
        let note = Note {
            at_us,
            bytes: [bytes[0], bytes[1], bytes[2]],
        };
        if sink.notes.push(note).is_err() {
            sink.overflow.store(true, Ordering::Release);
        }
    }
}

impl Inbox {
    fn read(&mut self, now_us: u64) -> Result<String, String> {
        // Dropping a note-off can leave a voice held. Disarm and clear the
        // receiver instead of playing a partial stream.
        if self.overflow.load(Ordering::Acquire) {
            return Err("MIDI overflow · arm again".into());
        }
        let count = self.notes.slots();
        if count == 0 {
            return Ok("[]".into());
        }
        let mut events = Vec::with_capacity(count);
        for _ in 0..count {
            let Ok(Note {
                at_us,
                bytes: [status, pitch, velocity],
            }) = self.notes.pop()
            else {
                break;
            };
            events.push((status, pitch, velocity, now_us.saturating_sub(at_us)));
        }
        json(&events)
    }
}

fn json(value: &impl Serialize) -> Result<String, String> {
    serde_json::to_string(value).map_err(|_| "Invalid MIDI response".to_owned())
}

// midir reports Core MIDI packet timestamps as host microseconds. Send ages
// to WebKit so that it doesn't need to share Core Audio's time origin.
#[cfg(target_os = "macos")]
fn host_us() -> u64 {
    #[link(name = "CoreAudio", kind = "framework")]
    unsafe extern "C" {
        fn AudioGetCurrentHostTime() -> u64;
        fn AudioConvertHostTimeToNanos(host: u64) -> u64;
    }
    // SAFETY: Core Audio host time APIs take and return only scalar ticks.
    unsafe { AudioConvertHostTimeToNanos(AudioGetCurrentHostTime()) / 1000 }
}

#[cfg(not(target_os = "macos"))]
fn host_us() -> u64 {
    // Non-Mac tests supply their own clock to Inbox::read.
    0
}

struct Active {
    _connection: MidiInputConnection<Sink>,
    inbox: Inbox,
    port: MidiInputPort,
    checked: Instant,
}

#[derive(Default)]
pub(super) struct Ports {
    scanner: Option<MidiInput>,
    active: Option<Active>,
    session: u32,
}

fn client() -> Result<MidiInput, String> {
    MidiInput::new("ACID PAL").map_err(|_| "Core MIDI unavailable · use Keys".into())
}

impl Ports {
    pub(super) fn dispatch(&mut self, raw: &str) -> Result<String, String> {
        match serde_json::from_str(raw).map_err(|_| "Invalid MIDI request")? {
            Request::List => self.list(),
            Request::Open { id } => self.open(id),
            Request::Read { session } => {
                if session != self.session || self.active.is_none() {
                    return Err(DISCONNECTED.into());
                }
                let result = self.read();
                if result.is_err() {
                    self.shutdown();
                }
                result
            }
            Request::Close { session } => {
                // Late replies from an older arm must never silence a new one.
                if session == self.session {
                    // A later discovery may already be using the scanner.
                    // The scanner itself has no connected input.
                    self.active = None;
                }
                Ok("null".into())
            }
        }
    }

    fn list(&mut self) -> Result<String, String> {
        if self.scanner.is_none() {
            self.scanner = Some(client()?);
        }
        let scanner = self.scanner.as_ref().ok_or(DISCONNECTED)?;
        let sources: Vec<_> = scanner
            .ports()
            .iter()
            .map(|port| Source {
                id: port.id(),
                name: scanner.port_name(port).unwrap_or_default(),
            })
            .collect();
        json(&sources)
    }

    fn open(&mut self, id: String) -> Result<String, String> {
        let scanner = self.scanner.as_ref().ok_or(DISCONNECTED)?;
        let port = scanner.find_port_by_id(&id).ok_or(DISCONNECTED)?;
        self.active = None;
        let mut input = client()?;
        // midir uses All for sysex, timing and active sensing together.
        input.ignore(Ignore::All);
        let (sink, inbox) = queue();
        let connection = input
            .connect(&port, "ACID PAL input", receive, sink)
            .map_err(|_| "Cannot open input · use Keys")?;
        self.active = Some(Active {
            _connection: connection,
            inbox,
            port,
            checked: Instant::now(),
        });
        self.session = self.session.wrapping_add(1);
        json(&self.session)
    }

    fn read(&mut self) -> Result<String, String> {
        let active = self.active.as_mut().ok_or(DISCONNECTED)?;
        if active.checked.elapsed() >= Duration::from_millis(250) {
            let scanner = self.scanner.as_ref().ok_or(DISCONNECTED)?;
            if !scanner.ports().contains(&active.port) {
                return Err(DISCONNECTED.into());
            }
            active.checked = Instant::now();
        }
        active.inbox.read(host_us())
    }

    pub(super) fn shutdown(&mut self) {
        self.active = None;
        self.scanner = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_complete_notes_survive_with_channel_velocity_order_and_age() {
        let (mut sink, mut inbox) = queue();
        for bytes in [
            &[0xf8][..],
            &[0x90, 60],
            &[0x90, 60, 128],
            &[0x90, 128, 80],
            &[0xb0, 1, 64],
            &[0xf0, 0, 0xf7],
            &[0x90, 60, 100, 60],
        ] {
            receive(100, bytes, &mut sink);
        }
        receive(200, &[0x9f, 127, 127], &mut sink);
        receive(400, &[0x9f, 127, 0], &mut sink);
        receive(601, &[0x80, 0, 1], &mut sink);
        assert_eq!(
            inbox.read(600).unwrap(),
            "[[159,127,127,400],[159,127,0,200],[128,0,1,0]]"
        );
        assert_eq!(inbox.read(610).unwrap(), "[]");
    }

    #[test]
    fn lost_release_fails_the_whole_stream() {
        let (mut sink, mut inbox) = queue();
        for _ in 0..CAPACITY {
            receive(0, &[0x90, 45, 80], &mut sink);
        }
        receive(1, &[0x80, 45, 0], &mut sink);
        assert!(inbox.read(2).unwrap_err().contains("overflow"));
    }

    #[test]
    fn no_implicit_device_access_or_midi_output() {
        let mut host = Ports::default();
        for request in [
            r#"{"op":"open","id":"1"}"#,
            r#"{"op":"read","session":0}"#,
            r#"{"op":"send","bytes":[144,60,100]}"#,
            r#"{"op":"open","index":1}"#,
        ] {
            assert!(host.dispatch(request).is_err());
        }
        assert_eq!(
            host.dispatch(r#"{"op":"close","session":1}"#).unwrap(),
            "null"
        );
        assert!(host.scanner.is_none());
        assert!(host.active.is_none());
    }
}
