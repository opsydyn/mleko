mod accent;
pub mod audition;
pub mod clock;
mod control;
mod fit;
pub mod history;
mod ladder;
pub mod midi;
mod motion;
#[cfg(feature = "player")]
pub mod player;
pub mod score;
mod signal;
#[cfg(feature = "session")]
pub mod studio;
mod voice;

use clock::Plan;
use voice::Voice;

/// Owns the precomputed event list. All heap storage is acquired before playback.
pub struct Transport {
    plan: Plan,
    voice: Voice,
    frame: u64,
    event: usize,
    end: u64,
    fade: u64,
}

impl Transport {
    pub fn new(plan: Plan) -> Self {
        let end = plan.frames();
        let fade = u64::from(plan.rate()) / 200;
        let voice = Voice::new(plan.rate(), plan.patch, plan.voicing);
        Self {
            plan,
            voice,
            frame: 0,
            event: 0,
            end,
            fade,
        }
    }

    pub fn position(&self) -> u64 {
        self.frame
    }
    pub fn finished(&self) -> bool {
        self.frame == self.end
    }

    /// Cancel pending events and ramp to zero within 5 ms, even during a slide.
    pub fn stop(&mut self) {
        self.event = self.plan.events().len();
        self.end = self.end.min(self.frame + self.fade);
    }

    /// Render mono to each interleaved channel. Zero-fill beyond the finite transport.
    pub fn fill(&mut self, buffer: &mut [f32], channels: usize) {
        self.fill_controlled(buffer, channels, None);
    }

    fn fill_controlled(
        &mut self,
        buffer: &mut [f32],
        channels: usize,
        mut lanes: Option<&mut control::Controls>,
    ) {
        if channels == 0 {
            buffer.fill(0.0);
            return;
        }
        for frame in buffer.chunks_mut(channels) {
            if self.finished() {
                frame.fill(0.0);
                continue;
            }
            while let Some(e) = self.plan.events().get(self.event) {
                if e.frame != self.frame {
                    break;
                }
                self.voice.apply(e.action);
                self.event += 1;
            }
            let mut sample =
                self.voice
                    .sample(self.plan.motion.as_mut(), self.frame, lanes.as_deref_mut());
            let remaining = self.end - self.frame;
            if remaining <= self.fade {
                sample *= (remaining - 1) as f32 / self.fade as f32;
            }
            frame.fill(sample);
            self.frame += 1;
        }
    }
}

#[cfg(feature = "live")]
pub mod playback;

#[cfg(feature = "live")]
pub mod performance;
