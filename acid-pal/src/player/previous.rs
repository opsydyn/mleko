//! Pressure A, retained from 29a0370 with its 32 Hz input coupling.
use crate::{
    ladder::{Poles, bias, solve},
    signal::Signal,
};
use std::f64::consts::TAU;

pub(super) struct Previous<S> {
    z: [S; 4],
    g: [f64; 4],
    feedthrough: f64,
    feedback: f64,
    input_dc: S,
    coupling: f64,
    dc: S,
    dc_rate: f64,
}

impl<S: Signal> crate::voice::Filter<S> for Previous<S> {
    const RETURN: f64 = 1.;
    fn new(rate: f64) -> Self {
        Self {
            z: [S::splat(0.); 4],
            g: [0.0; 4],
            feedthrough: 0.0,
            feedback: 0.0,
            input_dc: S::splat(0.),
            coupling: 1.0 - (-TAU * 32.0 / rate).exp(),
            dc: S::splat(0.),
            dc_rate: 1.0 - (-TAU * 18.0 / rate).exp(),
        }
    }

    fn tune(&mut self, poles: Poles, resonance: f64) {
        self.feedback = 16.9 * (1.0 - (1.0 - resonance).max(0.).powf(1.35));
        self.g = poles.g;
        self.feedthrough = poles.direct;
    }

    fn process(&mut self, input: S) -> S {
        self.input_dc = self.input_dc + (input - self.input_dc) * self.coupling;
        let b = bias(&self.g, &self.z);
        let open = input - self.input_dc - (b - self.dc) * self.feedback;
        let y = solve(&self.g, &mut self.z, open, self.feedback * self.feedthrough);
        self.dc = self.dc + (y - self.dc) * self.dc_rate;
        // Partial bass compensation as resonance increases.
        y * (1.0 + 0.36 * self.feedback)
    }
}
