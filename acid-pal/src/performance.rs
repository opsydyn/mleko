//! One frame cursor for prepared audio and outbound MIDI. No device, wall
//! clock, scheduling thread or dynamic allocation in the period function.
use crate::{
    clock::{CLOCK, Plan},
    midi::{self, Packet, Route},
    playback::{self, Output, Renderer},
};

#[derive(Clone, Copy, Debug)]
pub enum Feed {
    ClockOnly,
    Notes { route: Route, clock: bool },
}

impl Feed {
    pub fn channel(self) -> Option<u8> {
        match self {
            Self::ClockOnly => None,
            Self::Notes { route, .. } => Some(route.channel()),
        }
    }

    pub fn clock(self) -> bool {
        !matches!(self, Self::Notes { clock: false, .. })
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Timing {
    pub rate: u32,
    pub audio_start: u64,
    pub midi_start: u64,
    pub transport_start: u64,
    pub music_frames: u64,
    pub pulse: std::time::Duration,
    pub packets: usize,
}

#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum Failure {
    #[error("audio queue depleted")]
    Starved,
    #[error("MIDI output could not accept a scheduled packet")]
    Write,
}

pub struct Performance {
    timing: Timing,
    audio: Option<Output>,
    packets: Vec<Packet>,
    cursor: u64,
    index: usize,
    stopped: bool,
}

impl Performance {
    /// In combined mode Start precedes the first F8 by one straight pulse.
    /// Signed compensation moves the entire MIDI stream including Stop.
    fn schedule(plan: &Plan, feed: Feed, offset: i32, combined: bool) -> Self {
        let packets = match feed {
            Feed::ClockOnly => midi::clock_only(plan),
            Feed::Notes { route, clock } => route.sequence(plan, clock),
        };
        let lead = if combined && feed.clock() {
            plan.frame(CLOCK)
        } else {
            0
        };
        // The earliest event is always at frame zero. No negative timestamps.
        let audio_start = (lead as i64 - i64::from(offset)).max(0) as u64;
        let midi_start = audio_start.checked_add_signed(i64::from(offset)).unwrap();
        let timing = Timing {
            rate: plan.rate(),
            audio_start,
            midi_start,
            transport_start: midi_start - lead,
            music_frames: plan.frames(),
            pulse: std::time::Duration::from_nanos(plan.nanos(CLOCK)),
            packets: packets.len(),
        };
        Self {
            timing,
            audio: None,
            packets,
            cursor: 0,
            index: 0,
            stopped: false,
        }
    }

    /// Existing send-only behavior, with simultaneous Start and first Clock.
    pub fn midi_only(plan: &Plan, route: Route, clock: bool) -> Self {
        Self::schedule(plan, Feed::Notes { route, clock }, 0, false)
    }

    pub fn prepare(
        plan: Plan,
        feed: Feed,
        offset: i32,
        period: u32,
        cancelled: impl FnMut() -> bool,
    ) -> Option<(Option<Renderer>, Self)> {
        let mut run = Self::schedule(&plan, feed, offset, true);
        let (renderer, output) = playback::prepare_device(plan, Some(period), false, cancelled)?;
        run.audio = Some(output);
        Some((renderer, run))
    }

    pub fn timing(&self) -> Timing {
        self.timing
    }
    pub fn dispatched(&self) -> usize {
        self.index
    }
    pub fn finished(&self) -> bool {
        (self.stopped || self.index == self.packets.len())
            && self.audio.as_ref().is_none_or(Output::finished)
    }

    /// Call once per device period. The emit offset is relative to this
    /// period. Stop is sticky, including during a pre-roll or a write failure.
    pub fn period(
        &mut self,
        frames: u32,
        out: &mut [f32],
        channels: usize,
        cancel: bool,
        mut emit: impl FnMut(u32, Packet) -> bool,
    ) -> Result<(), Failure> {
        self.stopped |= cancel;
        let end = self.cursor + u64::from(frames);
        if let Some(output) = &mut self.audio {
            debug_assert_eq!(out.len(), frames as usize * channels);
            if output.finished() || (self.stopped && self.cursor <= self.timing.audio_start) {
                // Avoid starting even a short fade of a note that never played.
                out.fill(0.);
                output.silence();
            } else {
                let skip = self
                    .timing
                    .audio_start
                    .saturating_sub(self.cursor)
                    .min(frames.into()) as usize;
                let (lead, rest) = out.split_at_mut(skip * channels);
                lead.fill(0.);
                if !rest.is_empty() && output.fill(rest, channels, self.stopped).is_err() {
                    self.stopped = true;
                    return Err(Failure::Starved);
                }
            }
        }
        let start = self.cursor;
        self.cursor = end;
        while !self.stopped {
            let Some(&p) = self.packets.get(self.index) else {
                break;
            };
            let frame = if p.bytes() == [0xfa] {
                self.timing.transport_start
            } else {
                self.timing.midi_start + p.frame
            };
            if frame >= end {
                break;
            }
            if !emit((frame - start) as u32, p) {
                self.stopped = true;
                return Err(Failure::Write);
            }
            self.index += 1;
        }
        Ok(())
    }
}
