//! Optional single-note calibration of the coupled ladder and envelopes. See docs/research/dinsync.md for the measurements.
use crate::{
    ladder::{Ladder, Poles},
    signal::Signal,
    voice::Filter,
};
use std::f64::consts::PI;

// Continuous between the five physical dial positions. Clamp the endpoints
// because performance interpolation can overshoot by a few ulps.
fn taper(knob: f64, values: [f64; 5]) -> f64 {
    let x = knob.clamp(0., 1.) * 4.;
    let i = (x as usize).min(3);
    values[i] + (x - i as f64) * (values[i + 1] - values[i])
}

pub(crate) fn octaves(amount: f64, envelope: f64, sweep: f64) -> f64 {
    // On SET-D3 the initial excursion grows as the resting cutoff falls.
    let excursion = taper(amount, [0.84, 0.95, 1.56, 3.8, 5.38]);
    let rest = taper(amount, [0., -0.05, -0.25, -1., -1.5]);
    rest + excursion * envelope + 9.5 * sweep
}

fn sweep_send(level: f64, envelope: f64) -> f64 {
    let send = taper(level, [0.0, 0.0, 0.04, 0.84, 1.13]);
    (send * envelope - 0.18).max(0.)
}

pub(crate) fn accent(level: f64, envelope: f64) -> (f64, f64) {
    // The amplifier responds earlier in the knob travel than the sweep.
    // A faster initial VCA kick and less sustained boost than a single
    // linear envelope. The capacitor still sees its own diode threshold.
    let current = taper(level, [0.0, 0.0, 1.0, 2.04, 2.66]);
    (
        (current * envelope * (0.59 + 0.66 * envelope) - 0.12).max(0.),
        sweep_send(level, envelope),
    )
}

/// The coupled version shares the sweep send. Rebalance the direct
/// current so a long accent tail isn't counted twice at high settings.
pub(crate) fn coupled_accent(level: f64, envelope: f64) -> (f64, f64) {
    let direct = taper(level, [0., 0., 0.91, 1.96, 2.82]);
    let shape = taper(level, [0., 0., 0.61, 0.76, 0.635]);
    let threshold = taper(level, [0.12, 0.12, 0.12, 0.177, 0.195]);
    let current = direct * envelope * (shape + (1.25 - shape) * envelope);
    ((current - threshold).max(0.), sweep_send(level, envelope))
}

/// Empirical crossing and output compensation from the resonance sweeps.
/// Keep gain outside the feedback loop. Dark notes lost too much level
/// around mid resonance, while open notes gained too much.
pub(crate) fn response(resonance: f64, hz: f64) -> (f64, f64) {
    let resonance = resonance.clamp(0., 1.);
    let low = 330. * 330. / (330. * 330. + hz * hz);
    let hz = hz * (1. - 0.085 * low * resonance);
    let mix = taper(resonance, [0., 0., 1., 1., 0.76]);
    // Leave headroom for the accent transient at the bottom of the dial.
    let headroom = 1. - 0.25 * (1. - 4. * resonance).max(0.);
    let gain = headroom + 0.115 * mix * (600. - hz) / (600. + hz);
    (hz, gain)
}

#[derive(Clone)]
pub(crate) struct Fitted<S> {
    core: Ladder<S>,
    low: S,
    coefficient: f64,
    lift: f64,
}

impl<S: Signal> Filter<S> for Fitted<S> {
    const RETURN: f64 = 1.8;

    fn new(rate: f64) -> Self {
        let g = (PI * 120.0 / rate).tan();
        Self {
            core: Ladder::new(rate),
            low: S::splat(0.),
            coefficient: g / (1. + g),
            lift: 0.,
        }
    }

    fn tune(&mut self, poles: Poles, resonance: f64) {
        let feedback = taper(resonance, [0.0, 1.6, 6.8, 12.15, 16.35]);
        self.core.set_feedback(poles, feedback);
        self.lift = taper(resonance, [0.0, 0.31, 1.21, 2.04, 2.68]);
    }

    fn process(&mut self, x: S) -> S {
        let y = self.core.process(x);
        // A broad shelf outside the loop. This cannot add to the loop gain.
        let delta = (y - self.low) * self.coefficient;
        let low = self.low + delta;
        self.low = low + delta;
        y + (y - low) * self.lift
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_two_envelope_endpoints_move_in_opposite_directions() {
        let mut last = (0., 0.);
        for i in 0..=1000 {
            let knob = i as f64 / 1000.;
            let rest = octaves(knob, 0., 0.);
            let peak = octaves(knob, 1., 0.);
            assert!(rest <= last.0 && peak > last.1);
            last = (rest, peak);
        }
        assert_eq!(taper(1. + 1e-12, [0., 1., 2., 3., 4.]), 4.);
    }

    #[test]
    fn accent_current_precedes_the_filter_sweep() {
        assert_eq!(accent(0.25, 1.0), (0., 0.));
        let (current, send) = accent(0.5, 1.);
        assert!(current > 0. && send == 0.);
        let (hard, sweep) = accent(1., 1.);
        assert!(hard > current && sweep > accent(0.75, 1.).1);
        assert!((sweep - 0.95).abs() < 1e-12);
        // Onset has more than twice the drive of the half-height tail.
        assert!(hard > 2. * accent(1., 0.5).0);
        assert_eq!(accent(1., 0.03), (0., 0.));
    }

    #[test]
    fn return_compensation_is_bounded_and_cutoff_stays_monotone() {
        for i in 0..=100 {
            let q = i as f64 / 100.;
            let mut previous = 0.;
            for n in 0..=500 {
                let cutoff = 14. * (15500.0_f64 / 14.).powf(n as f64 / 500.);
                let (hz, gain) = response(q, cutoff);
                assert!(hz > previous && hz <= cutoff);
                assert!((0.75..=1.115).contains(&gain));
                previous = hz;
            }
        }
        assert!(response(0.75, 200.).1 > 1.);
        assert!(response(0.75, 2000.).1 < 1.);
    }

    #[test]
    fn full_feedback_decays_after_extreme_retuning() {
        for rate in [44100, 48000, 96000] {
            let rate = rate * 4;
            let mut filter = Fitted::<f64>::new(rate as f64);
            let high = Poles::new(15500., rate as f64);
            let low = Poles::new(40. * (-1.5_f64).exp2(), rate as f64);
            // Conservative bound before multiplying the coupling direct gains.
            assert!(16.5 * high.direct < 0.016);
            for i in 0..rate {
                filter.tune(if i % 29 < 22 { high } else { low }, 1.);
                let y = filter.process(if i % 53 < 12 { 0.75 } else { -0.25 });
                assert!(y.is_finite() && y.abs() < 15.);
            }
            filter.tune(high, 1.);
            for _ in 0..rate {
                filter.process(0.);
            }
            assert!(filter.process(0.).abs() < 1e-6);
        }
    }
}
