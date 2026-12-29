//! Reduced accent sweep network from Whittle's circuit description.
//! Resistances in kilohms and C13 in microfarads give RC times in ms.
pub(super) struct Sweep {
    cap: f64,
    dt_ms: f64,
}

impl Sweep {
    pub fn new(rate: f64) -> Self {
        Self {
            cap: 0.,
            dt_ms: 1000. / rate,
        }
    }

    pub fn advance(&mut self, hit: f64, resonance: f64) -> f64 {
        // The resonance pot also moves a tap on a 100k track. The tap
        // feeds a 100k summing resistor. C13 is at the clockwise end.
        let source = (hit - 0.065).max(0.); // normalised forward drop
        let top = 47. + 100. * resonance;
        let bottom = 100. * (1. - resonance);
        let load = 100.;
        let open_ratio = load / (load + bottom);
        // Equivalent source seen by C13 changes when the diode cuts off.
        let (target, tau) = if source > self.cap * open_ratio {
            (
                source * load / (top + load),
                bottom + top * load / (top + load),
            )
        } else {
            (0., bottom + load)
        };
        self.cap += (target - self.cap) * -(-self.dt_ms / tau).exp_m1();
        if self.cap < 1e-20 {
            self.cap = 0.;
        }
        // Current in the bottom segment also contributes at the wiper.
        self.cap + bottom * (target - self.cap) / tau
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn clockwise_tap_uses_the_capacitor_and_retains_charge() {
        for rate in [44100, 48000, 96000] {
            let mut network = Sweep::new(rate as f64);
            let direct = Sweep::new(rate as f64).advance(1., 0.);
            let initial = network.advance(1., 1.);
            assert!(direct > 0.4 && initial < 0.001);
            let mut peak = 0.;
            for _ in 1..rate / 10 {
                peak = network.advance(1., 1.);
            }
            // 100 ms rise into 147k || 100k, then 100 ms discharge through 100k.
            let expected = 0.935 * 100. / 247. * (1. - (-247.0_f64 / 147.).exp());
            assert!((peak - expected).abs() < 1e-10);
            for _ in 0..rate / 10 {
                network.advance(0., 1.);
            }
            assert!((network.cap - peak / std::f64::consts::E).abs() < 1e-10);
        }
    }
}
