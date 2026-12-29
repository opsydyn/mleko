//! Independent square-wave Evolution voice. Its only clock is the mixer's
//! sample cursor. The input stack is large enough for every channel and key.
use crate::{
    clock::Action,
    control::{self, Controls, Ramp},
    score::{Panel, Patch, Wave},
    voice::{Voice, Voicing},
};

const HUMAN: f32 = 0.54;
const NOTES: usize = 16 * (96 - 12 + 1);

#[derive(Clone, Copy, Default)]
struct Held {
    channel: u8,
    pitch: u8,
    accent: bool,
}

pub(super) struct Monitor {
    voice: Voice,
    controls: Controls,
    gains: [Ramp; 3],
    keys: [Held; NOTES],
    count: usize,
    rate: u32,
    level: f32,
    hold: u32,
    release_step: f32,
}

// Keep the input in a distinct register of the filter. Moderate resonance
// leaves room for the sequencer's more pronounced sweeps.
fn square(rate: u32) -> Voice {
    let panel = Panel {
        cutoff_hz: 520,
        resonance: 0.74,
        env_mod: 0.58,
        decay_ms: 215,
        accent: 0.78,
    };
    let patch = Patch {
        wave: Wave::Square,
        resonance: panel.resonance,
        env_mod: panel.env_mod,
        decay_ms: panel.decay_ms,
        accent: panel.accent,
        drive: 0.36,
    };
    let mut voice = Voice::new(rate, patch, Voicing::Evolution);
    voice.apply(Action::Sweep {
        from: panel,
        to: panel,
        frames: 1,
    });
    voice
}

impl Monitor {
    pub(super) fn new(rate: u32) -> Self {
        Self {
            voice: square(rate),
            controls: Controls::default(),
            gains: [1., f64::from(HUMAN), f64::from(HUMAN)].map(|value| Ramp {
                value,
                target: value,
                left: 0,
            }),
            keys: [Held::default(); NOTES],
            count: 0,
            rate,
            level: 0.,
            hold: 0,
            release_step: 0.,
        }
    }

    #[cfg(any(feature = "arrangement", test))]
    pub(super) fn key(&self) -> u8 {
        self.keys[..self.count].last().map_or(0, |k| k.pitch)
    }

    pub(super) fn idle(&self) -> bool {
        self.count == 0 && self.hold == 0 && self.level == 0.
    }

    pub(super) fn bypass(&self) -> bool {
        self.idle() && self.gains.iter().all(|g| g.left == 0) && self.gains[0].value == 1.
    }

    pub(super) fn control(&mut self, index: usize, value: f64) {
        let coefficient =
            control::validated(index, Some(value), self.rate).expect("validated patch");
        let frames = if self.level == 0. { 0 } else { self.rate / 200 };
        self.controls.live[index].set(
            index,
            self.voice.settings(),
            coefficient,
            Some(value),
            frames,
        );
    }

    // Interpolate the entire mix matrix so simultaneous Solo swaps cannot
    // clip. An isolated voice retains its own trim and full dynamic range.
    pub(super) fn route(&mut self, astra: f64, player: f64, frame: u64) {
        let frames = if frame == 0 { 0 } else { self.rate / 200 };
        let share = f64::from(HUMAN);
        let duck = astra * player * share;
        let wet = if astra == 0. { player } else { player * share };
        for (gain, target) in self.gains.iter_mut().zip([astra, duck, wet]) {
            if gain.target != target {
                gain.set(target, frames);
            }
        }
    }

    pub(super) fn event(&mut self, status: u8, pitch: u8, velocity: u8) {
        if status == 0 {
            self.count = 0;
            self.voice.apply(Action::Release);
            self.hold = 0;
            self.release_step = 200. / self.rate as f32; // 5 ms on disconnect
            return;
        }
        if !matches!(status >> 4, 8 | 9) || !(12..=96).contains(&pitch) || velocity > 127 {
            return;
        }

        let channel = status & 15;
        let on = status >> 4 == 9 && velocity != 0;
        let mut legato = self.count > 0;
        let held = &mut self.keys[..self.count];
        if let Some(i) = held
            .iter()
            .position(|k| (k.channel, k.pitch) == (channel, pitch))
        {
            // A repeated key re-articulates without stacking duplicate gates.
            let top = i + 1 == self.count;
            held.copy_within(i + 1.., i);
            self.count -= 1;
            if !on && !top {
                return;
            }
            if on && top {
                legato = false;
            }
        } else if !on {
            return;
        }

        if on {
            self.keys[self.count] = Held {
                channel,
                pitch,
                accent: velocity >= 96,
            };
            self.count += 1;
        }
        if let Some(key) = self.keys[..self.count].last() {
            self.voice.apply(Action::Note {
                pitch: key.pitch,
                accent: key.accent,
                legato,
            });
            self.hold = 0;
        } else {
            self.voice.apply(Action::Release);
            // Keep the synth's delayed attack, 8 ms gate hold and release
            // intact even when Note On and Off arrive in the same quantum.
            self.hold = self.rate * 16 / 1000;
            self.release_step = 25. / self.rate as f32;
        }
    }

    pub(super) fn solo(&mut self, fade: f32) -> f32 {
        if self.idle() {
            return 0.;
        }
        if self.count > 0 || self.hold > 0 {
            self.hold = self.hold.saturating_sub(1);
            self.level = (self.level + 250. / self.rate as f32).min(1.);
        } else {
            self.level = (self.level - self.release_step).max(0.);
            if self.level == 0. {
                // A paused filter must not leak an old accent into the next
                // phrase. Reset once at silence, then skip the entire DSP.
                self.voice = square(self.rate);
                return 0.;
            }
        }
        self.voice.sample(None, 0, Some(&mut self.controls)) * self.level * fade
    }

    pub(super) fn mix(&mut self, dry: f32, fade: f32) -> f32 {
        let [dry_gain, duck, wet_gain] = self.gains.each_mut().map(|r| r.advance() as f32);
        if self.idle() {
            return dry * dry_gain;
        }
        let wet = self.solo(fade);
        dry * (dry_gain - duck * self.level) + wet_gain * wet
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn last_key_wins_and_release_returns_to_the_correct_channel() {
        let mut m = Monitor::new(48000);
        for (status, key, vel, expected) in [
            (0x90, 36, 78, 36),
            (0x90, 41, 78, 41),
            (0x81, 41, 0, 41),
            (0x91, 36, 116, 36),
            (0x90, 36, 0, 36),
            (0x91, 36, 95, 36),
            (0x81, 36, 12, 41),
            (0x90, 41, 0, 0),
        ] {
            m.event(status, key, vel);
            assert_eq!(m.key(), expected);
        }
        for channel in 0..16 {
            for pitch in 12..=96 {
                m.event(0x90 | channel, pitch, 90);
            }
        }
        m.event(0x90, 12, 96);
        assert_eq!(m.key(), 12);
        m.event(0x80, 12, 0);
        assert_eq!(m.key(), 96);
        m.event(0, 0, 0);
        assert_eq!(m.key(), 0);
    }

    #[test]
    fn same_quantum_taps_sound_and_then_leave_the_backing_bit_exact() {
        for rate in [44100, 48000, 96000] {
            let mut m = Monitor::new(rate);
            for (s, k, v) in [
                (0x90, 11, 127),
                (0x91, 97, 90),
                (0x90, 12, 128),
                (0xb0, 74, 90),
            ] {
                m.event(s, k, v);
            }
            assert!(m.idle());
            assert_eq!(m.mix(-0., 1.).to_bits(), (-0f32).to_bits());
            m.event(0x90, 40, 80);
            m.event(0x80, 40, 0);
            assert!(!m.idle());
            let mut peak = 0f32;
            for _ in 0..rate / 100 {
                peak = peak.max(m.mix(0., 1.).abs());
            }
            assert!(peak > 0.01);
            for _ in 0..rate / 20 {
                m.mix(0., 1.);
            }
            assert!(m.idle());
            assert_eq!(m.mix(-0.751, 0.25), -0.751);
        }
    }

    #[test]
    fn independent_voice_uses_the_same_timing_for_solo_and_mix() {
        let mut solo = Monitor::new(48000);
        let mut mixed = Monitor::new(48000);
        for (s, k, v) in [(0x90, 38, 96), (0x90, 50, 78), (0x80, 50, 0), (0, 0, 0)] {
            solo.event(s, k, v);
            mixed.event(s, k, v);
            for i in 0..512 {
                let fade = (511 - i) as f32 / 511.;
                let dry = 0.95 * fade;
                let wet = solo.solo(fade);
                let bus = mixed.mix(dry, fade);
                assert_eq!(bus, dry * (1. - HUMAN * solo.level) + HUMAN * wet);
                assert!(bus.abs() < 1.);
                if i == 511 {
                    assert_eq!(bus, 0.);
                }
            }
        }
        assert!(mixed.idle() && solo.idle());
    }
}
