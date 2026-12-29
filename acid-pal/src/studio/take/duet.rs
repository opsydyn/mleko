//! Independent monitor timeline. Input timestamps steer the answering grid,
//! but the performer is heard and recorded at the next render cursor.
use super::{Error, Recorder, mixer::Mixer};
use crate::studio::monitor::Monitor;
use serde::{Deserialize, Serialize};

pub(super) const LIMIT: usize = 16_384;
const MAX_AT_FRAME: usize = 64;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Note {
    pub(super) frame: u64,
    status: u8,
    pitch: u8,
    velocity: u8,
}

pub(super) fn validate(events: &[Note], stop: Option<u64>, end: u64) -> Result<(), Error> {
    if events.len() > LIMIT {
        return Err(Error::Range("too many monitor events"));
    }
    let mut prev = 0;
    let mut count = 0;
    for &e in events {
        let reset = (e.status, e.pitch, e.velocity) == (0, 0, 0);
        if e.frame < prev
            || e.frame >= end
            || stop.is_some_and(|at| e.frame > at)
            || !reset
                && (!matches!(e.status >> 4, 8 | 9)
                    || !(12..=96).contains(&e.pitch)
                    || e.velocity > 127)
        {
            return Err(Error::Range("invalid monitor event or time"));
        }
        count = if e.frame == prev { count + 1 } else { 1 };
        if count > MAX_AT_FRAME && !(count == MAX_AT_FRAME + 1 && reset) {
            return Err(Error::Range("too many simultaneous monitor events"));
        }
        prev = e.frame;
    }
    Ok(())
}

pub(in crate::studio) struct Duet {
    voice: Monitor,
    pub(in crate::studio) mixer: Mixer,
    events: Vec<Note>,
    cursor: usize,
    part: usize,
    end: u64,
    fade: u64,
    #[cfg(feature = "arrangement")]
    last: u64,
    #[cfg(feature = "arrangement")]
    burst: usize,
}

impl Duet {
    pub(in crate::studio) fn new(rate: u32, end: u64) -> Self {
        Self {
            voice: Monitor::new(rate),
            mixer: Mixer::new(),
            events: Vec::new(),
            cursor: 0,
            part: 0,
            end,
            fade: u64::from(rate / 200),
            #[cfg(feature = "arrangement")]
            last: 0,
            #[cfg(feature = "arrangement")]
            burst: 0,
        }
    }

    pub(super) fn load(&mut self, events: Vec<Note>, end: u64, part: usize) {
        self.events = events;
        self.end = end;
        self.part = part;
    }

    #[cfg(feature = "arrangement")]
    pub(in crate::studio) fn key(&self) -> u8 {
        self.voice.key()
    }

    /// A dense burst gets one final all-off. Never lose a release to overflow.
    #[cfg(feature = "arrangement")]
    pub(in crate::studio) fn event(
        &mut self,
        frame: u64,
        status: u8,
        pitch: u8,
        velocity: u8,
        recorder: Option<&mut Recorder>,
    ) -> bool {
        if frame >= self.end || status == 0 && self.voice.idle() {
            return true;
        }
        if frame != self.last {
            self.last = frame;
            self.burst = 0;
        }
        if self.burst > MAX_AT_FRAME {
            return false;
        }
        let ok = self.burst < MAX_AT_FRAME;
        self.burst += 1;
        let (status, pitch, velocity) = if ok {
            (status, pitch, velocity)
        } else {
            (0, 0, 0)
        };
        self.voice.event(status, pitch, velocity);
        if let Some(data) = recorder.and_then(|r| r.data.as_mut()) {
            let notes = &mut data.take.document.monitor;
            if notes.len() < LIMIT {
                notes.push(Note {
                    frame,
                    status,
                    pitch,
                    velocity,
                });
            } else {
                data.overflow = true;
            }
        }
        ok
    }

    pub(in crate::studio) fn mix(
        &mut self,
        start: u64,
        out: &mut [f32],
        channels: usize,
        stopping: bool,
        recorder: Option<&mut Recorder>,
    ) {
        if self.part == 1 || out.is_empty() || start >= self.end {
            return;
        }
        if stopping {
            self.end = self.end.min(start + self.fade);
            self.cursor = self.events.len();
            self.mixer.cancel_future();
        }
        self.mixer.advance(start, &mut self.voice, recorder);
        let mut change = self.mixer.next();
        let next = self.events.get(self.cursor);
        if self.part == 0
            && self.voice.bypass()
            && change >= start + (out.len() / channels) as u64
            && next.is_none_or(|e| e.frame >= start + (out.len() / channels) as u64)
        {
            return;
        }
        for (i, frame) in out.chunks_exact_mut(channels).enumerate() {
            let at = start + i as u64;
            if at >= self.end {
                break;
            }
            if at >= change {
                self.mixer.advance(at, &mut self.voice, None);
                change = self.mixer.next();
            }
            while let Some(e) = self.events.get(self.cursor)
                && e.frame == at
            {
                self.voice.event(e.status, e.pitch, e.velocity);
                self.cursor += 1;
            }
            let remaining = self.end - at;
            let fade = if remaining <= self.fade {
                (remaining - 1) as f32 / self.fade as f32
            } else {
                1.
            };
            let sample = if self.part == 2 {
                self.voice.solo(fade)
            } else {
                self.voice.mix(frame[0], fade)
            };
            frame.fill(sample);
        }
    }
}
