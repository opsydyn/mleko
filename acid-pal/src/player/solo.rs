//! One oscillator, one ladder and one amplifier for hands-on playback.
//! The score, controls and synthesis path are shared with native rendering.
use super::{Error, Plan, RATE, Score, control};
use crate::{Transport, score::Wave};

pub struct Solo {
    transport: Transport,
    controls: control::Controls,
}

impl Solo {
    pub fn evolution(wave: Wave, loops: usize) -> Result<Self, Error> {
        let score = Score::parse(include_str!(
            "../../compositions/ap-001/pressure-evolution.json"
        ))?;
        let plan = Plan::new(&score, loops, RATE)?
            .with_wave(wave)
            .with_evolution_voice();
        Ok(Self::from_plan(plan))
    }

    pub(crate) fn from_plan(plan: Plan) -> Self {
        let mut transport = Transport::new(plan);
        // Show the first panel values even before the very first sample.
        transport.voice.apply(transport.plan.events()[0].action);
        Self {
            transport,
            controls: control::Controls::default(),
        }
    }

    pub fn position(&self) -> u64 {
        self.transport.position()
    }

    pub fn frames(&self) -> u64 {
        self.transport.plan.frames()
    }

    pub fn control(&mut self, index: usize, target: Option<f64>) -> Result<(), Error> {
        let rate = self.transport.plan.rate();
        let value = control::validated(index, target, rate)?;
        self.controls.live[index].set(
            index,
            self.controls.base(self.transport.voice.settings()),
            value,
            target,
            rate / 200,
        );
        Ok(())
    }

    pub fn panel(&self) -> [f64; 5] {
        let p = control::display(
            &self.controls.live,
            self.controls.base(self.transport.voice.settings()),
        );
        let mut values = [p.cutoff, p.resonance, p.env_mod, p.decay, p.accent];
        // Inverting the per-sample coefficient can put a valid endpoint a
        // few billionths of a millisecond out of range. AUTO can feed this
        // readout straight back to the host as a new manual target.
        values[3] =
            (-1000. / (f64::from(self.transport.plan.rate()) * values[3].ln())).clamp(60., 1500.);
        values
    }

    pub fn fill(&mut self, samples: &mut [f32]) {
        self.fill_channels(samples, 1)
    }

    pub(crate) fn fill_channels(&mut self, samples: &mut [f32], channels: usize) {
        self.transport
            .fill_controlled(samples, channels, Some(&mut self.controls));
    }

    #[cfg(feature = "arrangement")]
    pub(crate) fn begin_at(&mut self, bar: usize) -> Result<(), Error> {
        self.transport.begin_at(bar)
    }

    #[cfg(feature = "arrangement")]
    pub(crate) fn downbeat(
        &mut self,
        score: &Score,
        bar: usize,
        pattern: &crate::score::Pattern,
        legato: bool,
    ) {
        self.transport.plan.live_bar(score, bar, pattern, legato);
        self.transport.event = 0;
    }

    /// Validated on the control thread, before the stream is opened.
    #[cfg(feature = "session")]
    pub(crate) fn recorded(&mut self, index: usize, target: Option<f64>, coefficient: Option<f64>) {
        let lanes = self.controls.recorded.get_or_insert_with(Default::default);
        lanes[index].set(
            index,
            self.transport.voice.settings(),
            coefficient,
            target,
            self.transport.plan.rate() / 200,
        );
    }

    #[cfg(feature = "session")]
    pub(crate) fn stop(&mut self) {
        self.transport.stop();
    }

    #[cfg(feature = "session")]
    pub(crate) fn finished(&self) -> bool {
        self.transport.finished()
    }
}
