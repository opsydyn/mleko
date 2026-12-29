//! Four unequal ladder poles, AC coupling on both inputs and in the return.
//! The linearisation and gain calibration are in docs/adr/0006-filter.md.
use crate::signal::Signal;
use std::f64::consts::{PI, SQRT_2};

// Pole magnitudes of 8x^4 + 32x^3 + 40x^2 + 16x + 1, slowest first.
const POLES: [f64; 4] = [0.0761204675, 0.6173165676, 1.3826834324, 1.9238795325];
const MAX_FEEDBACK: f64 = 15.5;

/// All running filters use the same oversampled pole locations for a frame.
#[derive(Clone, Copy)]
pub(crate) struct Poles {
    pub g: [f64; 4],
    pub direct: f64,
}

impl Poles {
    pub fn new(hz: f64, rate: f64) -> Self {
        let scale = SQRT_2 * (PI * hz / rate).tan();
        let g = POLES.map(|p| scale * p / (1.0 + scale * p));
        Self {
            g,
            direct: g.iter().product(),
        }
    }
}

/// Cascade of (s + zero) / (s + pole) factors, in rad/s. For each section
/// split the trapezoidal integrator into a direct term and a history term.
/// The whole path is then direct * input + offset() at the current instant.
#[derive(Clone)]
struct Coupling<const N: usize, S> {
    g: [f64; N],
    mix: [f64; N],
    history_gain: [f64; N],
    state: [S; N],
    direct: f64,
}

impl<const N: usize, S: Signal> Coupling<N, S> {
    fn new(rate: f64, factors: [(f64, f64); N]) -> Self {
        let g = factors.map(|(_, pole)| pole / (2. * rate + pole));
        let mix = factors.map(|(zero, pole)| zero / pole - 1.);
        let mut history_gain = [0.; N];
        let mut direct = 1.;
        for i in (0..N).rev() {
            history_gain[i] = direct * mix[i] * (1. - g[i]);
            direct *= 1. + mix[i] * g[i];
        }
        Self {
            g,
            mix,
            history_gain,
            state: [S::splat(0.); N],
            direct,
        }
    }

    fn offset(&self) -> S {
        self.state
            .iter()
            .zip(self.history_gain)
            .fold(S::splat(-0.), |sum, (z, k)| sum + *z * k)
    }

    fn advance(&mut self, mut x: S) -> S {
        for i in 0..N {
            let v = (x - self.state[i]) * self.g[i];
            let low = self.state[i] + v;
            self.state[i] = low + v;
            x = x + low * self.mix[i];
        }
        x
    }
}

#[derive(Clone)]
pub(crate) struct Ladder<S = f64> {
    z: [S; 4],
    g: [f64; 4],
    input: Coupling<3, S>,
    output: Coupling<2, S>,
    return_path: Coupling<4, S>,
    loop_gain: f64,
    feedback: f64,
}

pub(crate) fn saturate<S: Signal>(x: S) -> S {
    x / (S::splat(1.) + x * x).map(f64::sqrt)
}

// Both filter revisions have the same four-pole core. The surrounding
// coupling networks determine the bias and feedback presented to it.
pub(crate) fn bias<S: Signal>(g: &[f64; 4], z: &[S; 4]) -> S {
    let mut b = S::splat(0.);
    for (g, z) in g.iter().zip(z) {
        b = *z + (b - *z) * *g;
    }
    b
}

pub(crate) fn solve<S: Signal>(g: &[f64; 4], z: &mut [S; 4], open: S, loop_gain: f64) -> S {
    // Solve u = soft(open - loop_gain * u) inside the feedback loop.
    // Preserve the two bounded iterations and the 4x clock.
    let soft = |x: S| saturate(x / 3.) * 3.;
    let mut y = soft(open);
    for _ in 0..2 {
        y = soft(open - y * loop_gain);
    }
    for (g, z) in g.iter().zip(z) {
        let v = (y - *z) * *g;
        y = *z + v;
        *z = y + v;
    }
    y
}

impl<S: Signal> Ladder<S> {
    pub(crate) fn set_feedback(&mut self, poles: Poles, feedback: f64) {
        self.feedback = feedback;
        self.g = poles.g;
        self.loop_gain =
            self.feedback * poles.direct * self.output.direct * self.return_path.direct;
    }
}

impl<S: Signal> crate::voice::Filter<S> for Ladder<S> {
    const RETURN: f64 = 5.5;
    fn new(rate: f64) -> Self {
        Self {
            z: [S::splat(0.); 4],
            g: [0.; 4],
            input: Coupling::new(rate, [(0., 4.45), (109.9, 97.5), (34., 38.5)]),
            output: Coupling::new(rate, [(0., 578.1), (0., 20.)]),
            return_path: Coupling::new(rate, [(0., 7.41), (0., 4.45), (46.5, 38.5), (4.40, 97.5)]),
            loop_gain: 0.,
            feedback: 0.,
        }
    }

    fn tune(&mut self, poles: Poles, resonance: f64) {
        self.set_feedback(poles, MAX_FEEDBACK * resonance.clamp(0., 1.));
    }

    fn process(&mut self, input: S) -> S {
        let b = bias(&self.g, &self.z);
        let out_bias = b * self.output.direct + self.output.offset();
        let return_bias = out_bias * self.return_path.direct + self.return_path.offset();
        let open = self.input.advance(input) - return_bias * self.feedback;
        let y = solve(&self.g, &mut self.z, open, self.loop_gain);
        let out = self.output.advance(y);
        self.return_path.advance(out);
        out * 1.06
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::voice::Filter;
    use std::f64::consts::TAU;

    // Measure the filter itself before return trim, VCA and decimation.
    fn impulse_db<const N: usize>(
        hz: f64,
        resonance: f64,
        rate: usize,
        bins: [f64; N],
    ) -> [f64; N] {
        let mut filter = Ladder::<f64>::new(rate as f64);
        filter.tune(Poles::new(hz, rate as f64), resonance);
        let mut sum = [(0., 0.); N];
        for i in 0..rate * 2 {
            let out = filter.process(if i == 0 { 1e-6 } else { 0. }) * 1e6;
            for ((real, imag), f) in sum.iter_mut().zip(bins) {
                let (s, c) = (TAU * f * i as f64 / rate as f64).sin_cos();
                *real += c * out;
                *imag -= s * out;
            }
        }
        sum.map(|(a, b)| 20. * a.hypot(b).log10())
    }

    #[test]
    fn matches_coupled_small_signal_response() {
        // Independent continuous-time evaluation of the equation in ADR 0006.
        // Over this band the bilinear warp at 4x contributes < 0.01 dB.
        let crossing = 820. * 2_f64.powf(0.25);
        let bins = [8., 10., 73., 250., 970., 2000.];
        for (resonance, target) in [
            (0., [-20.967, -18.812, -5.344, -8.756, -24.055, -38.432]),
            (0.5, [-17.940, -14.746, -18.952, -18.639, -18.828, -37.999]),
            (1., [-13.574, -11.716, -24.070, -23.894, -7.132, -37.599]),
        ] {
            let actual = impulse_db(crossing, resonance, 192000, bins);
            for (db, expected) in actual.into_iter().zip(target) {
                assert!((db - expected).abs() < 0.015, "{db} vs {expected}");
            }
        }
    }

    #[test]
    fn peak_sharpens_as_cutoff_rises_across_sample_rates() {
        for rate in [44100, 96000] {
            let [bass, low_peak] = impulse_db(200., 1., 4 * rate, [73., 211.]);
            let [mid, peak, top] = impulse_db(1000., 1., 4 * rate, [73., 992., 8000.]);
            assert!((6.6..6.9).contains(&(low_peak - bass)));
            assert!((16.9..17.2).contains(&(peak - mid)));
            assert!(top < peak - 68.);
        }
    }

    #[test]
    fn driving_the_input_compresses_the_peak_and_ringing_dies_away() {
        let gain = |level| {
            let mut filter = Ladder::<f64>::new(192000.);
            filter.tune(Poles::new(4000., 192000.), 1.);
            let mut energy = 0.;
            for i in 0..19200 {
                let y = filter.process(level * (TAU * 3900. * i as f64 / 192000.).sin());
                if i >= 9600 {
                    energy += y * y;
                }
            }
            let mut tail: f64 = 0.;
            for _ in 0..192000 {
                tail = filter.process(0.);
            }
            assert!(tail.abs() < 1e-6);
            (energy / 4800.).sqrt() / level
        };
        assert!(gain(0.2) < 0.7 * gain(0.001));
    }

    #[test]
    fn maximum_control_values_keep_the_implicit_loop_contractive() {
        let mut filter = Ladder::<f64>::new(4. * 44100.);
        filter.tune(Poles::new(10000., 4. * 44100.), 1.);
        // Every direct gain is nonnegative and increases with the tuning
        // coefficient. The derivative of soft() is at most one.
        assert!((0.0..0.01).contains(&filter.loop_gain));
        for i in 0..100000 {
            let pitch = if i % 317 < 35 { 40. } else { 10000. };
            filter.tune(Poles::new(pitch, 4. * 44100.), 1.);
            let y = filter.process(if i % 2 == 0 { 0.9 } else { -0.9 });
            assert!(y.is_finite() && y.abs() < 3.);
        }
    }
}
