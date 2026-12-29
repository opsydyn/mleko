//! Compile MIDI 1.0 messages on the same grid as the voice, before opening a device.
use crate::{
    clock::{CLOCK, Plan, SIXTEENTH},
    score::Error,
};
use std::time::Duration;

mod route;
mod smf;
pub use route::{PROFILES, Profile, Route, Voice};

pub const PPQN: u16 = (SIXTEENTH * 4) as u16;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Packet {
    pub tick: u64,
    pub at: Duration,
    pub frame: u64,
    data: [u8; 3],
}

impl Packet {
    fn new(plan: &Plan, tick: u64, data: [u8; 3]) -> Self {
        Self {
            tick,
            at: Duration::from_nanos(plan.nanos(tick)),
            frame: plan.frame(tick),
            data,
        }
    }

    pub fn bytes(&self) -> &[u8] {
        if self.data[0] >= 0xf8 {
            &self.data[..1]
        } else {
            &self.data
        }
    }
}

/// Realtime messages only, for a receiver running its own pattern.
pub fn clock_only(plan: &Plan) -> Vec<Packet> {
    let mut packets = Vec::with_capacity((plan.ticks() / CLOCK) as usize + 2);
    packets.push(Packet::new(plan, 0, [0xfa, 0, 0]));
    for tick in (0..plan.ticks()).step_by(CLOCK as usize) {
        packets.push(Packet::new(plan, tick, [0xf8, 0, 0]));
    }
    packets.push(Packet::new(plan, plan.ticks(), [0xfc, 0, 0]));
    packets
}

/// Retain the Phase 1 generic route, including its exact message order.
pub fn sequence(plan: &Plan, channel: u8, clock: bool) -> Result<Vec<Packet>, Error> {
    Ok(Route::new("generic", Some(channel), None, false)?.sequence(plan, clock))
}
