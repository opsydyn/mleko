//! The enabled subset of each receiver's chart. No inference from a USB name.
use super::Packet;
use crate::{
    clock::{Action, BAR, CLOCK, Plan, SIXTEENTH},
    score::Error,
};
use serde::Serialize;

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Voice {
    Melodic { low: u8, high: u8 },
    Rhythm { hits: &'static [(&'static str, u8)] },
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Profile {
    pub id: &'static str,
    pub default_channel: Option<u8>,
    pub voice: Voice,
    /// Controls emitted by this adapter, not an exhaustive receiver CC list.
    pub controls: &'static [(&'static str, u8)],
}

// First-choice receive notes. TR-6S defaults are configurable on the device.
const T8: &[(&str, u8)] = &[
    ("kick", 36),
    ("snare", 38),
    ("clap", 50),
    ("tom", 47),
    ("closed-hat", 42),
    ("open-hat", 46),
];
const TR6S: &[(&str, u8)] = &[
    ("kick", 36),
    ("snare", 38),
    ("clap", 39),
    ("tom", 43),
    ("closed-hat", 42),
    ("open-hat", 46),
];
const S1: &[(&str, u8); 4] = &[
    ("cutoff", 74),
    ("resonance", 71),
    ("env_mod", 24),
    ("decay", 75),
];

pub static PROFILES: &[Profile] = &[
    Profile {
        id: "generic",
        default_channel: None,
        voice: Voice::Melodic { low: 0, high: 127 },
        controls: &[],
    },
    Profile {
        id: "t-8",
        default_channel: Some(2),
        voice: Voice::Melodic { low: 12, high: 96 },
        controls: &[],
    },
    Profile {
        id: "s-1",
        default_channel: Some(3),
        voice: Voice::Melodic { low: 0, high: 127 },
        controls: S1,
    },
    Profile {
        id: "t-8-rhythm",
        default_channel: Some(10),
        voice: Voice::Rhythm { hits: T8 },
        controls: &[],
    },
    Profile {
        id: "tr-6s",
        default_channel: Some(10),
        voice: Voice::Rhythm { hits: TR6S },
        controls: &[],
    },
];

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Route {
    profile: &'static str,
    channel: u8,
    hit: Option<u8>,
    controls: bool,
}

impl Route {
    pub fn new(
        id: &str,
        channel: Option<u8>,
        hit: Option<&str>,
        controls: bool,
    ) -> Result<Self, Error> {
        let profile = PROFILES
            .iter()
            .find(|p| p.id == id)
            .ok_or(Error::Range("MIDI profile, see midi profiles"))?;
        let channel = channel
            .or(profile.default_channel)
            .filter(|c| (1..=16).contains(c))
            .ok_or(Error::Range("MIDI channel (1–16, required for generic)"))?;
        let hit = match (profile.voice, hit) {
            (Voice::Melodic { .. }, None) => None,
            (Voice::Melodic { .. }, Some(_)) => {
                return Err(Error::Range("--hit on a melodic output"));
            }
            (Voice::Rhythm { hits }, Some(label)) => Some(
                hits.iter()
                    .find(|(name, _)| *name == label)
                    .ok_or(Error::Range("drum hit, see midi profiles"))?
                    .1,
            ),
            (Voice::Rhythm { .. }, None) => {
                return Err(Error::Range("rhythm output, specify --hit"));
            }
        };
        if controls && profile.controls.is_empty() {
            return Err(Error::Range("--controls for this MIDI profile (S-1 only)"));
        }
        Ok(Self {
            profile: profile.id,
            channel,
            hit,
            controls,
        })
    }

    pub fn channel(self) -> u8 {
        self.channel
    }

    /// Precompute all messages. Keep release/attack pairs adjacent, even on clock ticks.
    pub fn sequence(self, plan: &Plan, clock: bool) -> Vec<Packet> {
        let mut packets = if clock {
            super::clock_only(plan)
        } else {
            Vec::new()
        };
        let mut push = |tick, data| packets.push(Packet::new(plan, tick, data));

        let ch = self.channel - 1;
        let mut held = None;
        for event in plan.events() {
            let tick = event.tick;
            match event.action {
                Action::Note {
                    pitch,
                    accent,
                    legato,
                } => {
                    let velocity = if accent { 120 } else { 78 };
                    if let Some(hit) = self.hit {
                        // Mirror only fresh attacks. A slide has no new envelope trigger.
                        if !legato {
                            push(tick, [0x90 | ch, hit, velocity]);
                            push(tick + SIXTEENTH / 4, [0x80 | ch, hit, 0]);
                        }
                    } else if held != Some(pitch) {
                        // Last-note priority. Overlap only across a slide, onset first.
                        push(tick, [0x90 | ch, pitch, velocity]);
                        if let Some(prev) = held.replace(pitch) {
                            push(tick, [0x80 | ch, prev, 0]);
                        }
                    }
                }
                Action::Release => {
                    if let Some(prev) = held.take() {
                        push(tick, [0x80 | ch, prev, 0]);
                    }
                }
                Action::Sweep { .. } => {}
            }
        }
        if self.controls {
            s1_sweeps(plan, ch, push);
        }
        // Clock, then notes, then continuous controllers at equal ticks.
        packets.sort_by_key(|p| p.tick);
        packets
    }
}

// Translate the studio's dial travel. A 7-bit position does not identify a
// physical cutoff frequency or envelope time on a different instrument.
fn s1_sweeps(plan: &Plan, ch: u8, mut push: impl FnMut(u64, [u8; 3])) {
    let log = |x: u16, lo: f64, hi: f64| (f64::from(x) / lo).ln() / (hi / lo).ln();
    let cutoff = |hz| log(hz, 40., 6000.);
    let decay = |ms| log(ms, 60., 1500.);
    let mut last = [u8::MAX; 4];
    for event in plan.events() {
        let Action::Sweep { from, to, .. } = event.action else {
            continue;
        };
        let a = cutoff(from.cutoff_hz);
        let b = cutoff(to.cutoff_hz);
        for offset in (0..BAR).step_by(CLOCK as usize) {
            let t = offset as f64 / BAR as f64;
            let lerp = |x: f64, y: f64| x + (y - x) * t;
            let positions = [
                lerp(a, b),
                lerp(from.resonance, to.resonance),
                lerp(from.env_mod, to.env_mod),
                lerp(decay(from.decay_ms), decay(to.decay_ms)),
            ];
            for ((&(_, cc), value), prev) in S1.iter().zip(positions).zip(&mut last) {
                let step = (value.clamp(0., 1.) * 127.).round() as u8;
                if *prev != step {
                    push(event.tick + offset, [0xb0 | ch, cc, step]);
                    *prev = step;
                }
            }
        }
    }
}
