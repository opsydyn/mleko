//! Shared knob smoothing for the native transport and live player.
use crate::{score::Error, voice::Settings};

#[derive(Clone, Copy, Default)]
pub(crate) struct Ramp {
    pub(crate) value: f64,
    pub(crate) target: f64,
    pub(crate) left: u32,
}

impl Ramp {
    pub(crate) fn set(&mut self, target: f64, frames: u32) {
        self.left = frames;
        self.target = target;
        if frames == 0 {
            self.value = target;
        }
    }

    pub(crate) fn advance(&mut self) -> f64 {
        if self.left != 0 {
            self.value += (self.target - self.value) / self.left as f64;
            self.left -= 1;
        }
        self.value
    }
}

#[derive(Clone, Copy, Default)]
pub(crate) struct Lane {
    pub(crate) ramp: Ramp,
    pub(crate) manual: bool,
    pub(crate) external: Option<f64>,
}

impl Lane {
    // Chase a moving automation destination during the hand-back ramp.
    fn read(&mut self, score: f64) -> f64 {
        if !self.manual {
            if self.ramp.left == 0 {
                self.ramp.value = score;
                return score;
            }
            self.ramp.target = score;
        }
        self.ramp.advance()
    }
}

pub(crate) fn validated(
    index: usize,
    target: Option<f64>,
    rate: u32,
) -> Result<Option<f64>, Error> {
    Ok(match (index, target) {
        (0..5, None) => None,
        (0, Some(v)) if (40.0..=6000.).contains(&v) => Some(v),
        (1 | 2 | 4, Some(v)) if (0.0..=1.).contains(&v) => Some(v),
        (3, Some(v)) if (60.0..=1500.).contains(&v) => Some((-1000. / (v * rate as f64)).exp()),
        _ => return Err(Error::Range("live panel setting")),
    })
}

impl Lane {
    pub(crate) fn set(
        &mut self,
        index: usize,
        p: Settings,
        value: Option<f64>,
        external: Option<f64>,
        frames: u32,
    ) {
        if !self.manual && self.ramp.left == 0 {
            self.ramp.value = [p.cutoff, p.resonance, p.env_mod, p.decay, p.accent][index];
        }
        self.manual = value.is_some();
        self.external = external;
        self.ramp.set(value.unwrap_or(self.ramp.value), frames);
    }
}

pub(crate) fn read(controls: &mut [Lane; 5], mut p: Settings) -> Settings {
    p.cutoff = controls[0].read(p.cutoff);
    p.resonance = controls[1].read(p.resonance);
    p.env_mod = controls[2].read(p.env_mod);
    p.decay = controls[3].read(p.decay);
    p.accent = controls[4].read(p.accent);
    p
}

/// A replay continues underneath the live knobs, including during hand-back.
#[derive(Default)]
pub(crate) struct Controls {
    pub live: [Lane; 5],
    #[cfg(feature = "session")]
    pub recorded: Option<[Lane; 5]>,
}

impl Controls {
    pub fn advance(&mut self, p: Settings) -> Settings {
        #[cfg(feature = "session")]
        let p = self.recorded.as_mut().map_or(p, |lanes| read(lanes, p));
        read(&mut self.live, p)
    }

    #[cfg(feature = "player")]
    pub fn base(&self, p: Settings) -> Settings {
        #[cfg(feature = "session")]
        if let Some(recorded) = &self.recorded {
            return display(recorded, p);
        }
        p
    }
}

#[cfg(feature = "player")]
pub(crate) fn display(lanes: &[Lane; 5], mut p: Settings) -> Settings {
    let values = [
        &mut p.cutoff,
        &mut p.resonance,
        &mut p.env_mod,
        &mut p.decay,
        &mut p.accent,
    ];
    for (value, lane) in values.into_iter().zip(lanes) {
        if lane.manual || lane.ramp.left > 0 {
            *value = lane.ramp.value;
        }
    }
    p
}
