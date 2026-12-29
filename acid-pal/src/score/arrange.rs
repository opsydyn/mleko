//! The bank is independent of the order. Panel automation belongs to the
//! bar on the timeline, even when a different pattern is cued there.
use super::{Bar, Error, Pattern, Score, Step, Wave};

#[derive(
    Clone,
    Copy,
    Default,
    Debug,
    PartialEq,
    Eq,
    serde::Serialize,
    serde::Deserialize,
    clap::ValueEnum,
)]
#[serde(rename_all = "snake_case")]
pub enum Curve {
    #[default]
    Linear,
    EaseIn,
    EaseOut,
    Smooth,
}

impl Curve {
    fn position(self, t: f64) -> f64 {
        match self {
            Self::Linear => t,
            Self::EaseIn => t * t,
            Self::EaseOut => t * (2. - t),
            Self::Smooth => t * t * (3. - 2. * t),
        }
    }
}

impl Pattern {
    pub(crate) fn outgoing_slide(&self) -> Option<usize> {
        let i = self.steps.iter().rposition(|s| *s != Step::Tie)?;
        matches!(self.steps[i], Step::Note { slide: true, .. }).then_some(i + 1)
    }
}

impl Score {
    pub(crate) fn check_order(
        &self,
        bars: usize,
        at: impl Fn(usize) -> usize,
    ) -> Result<(), Error> {
        if !(1..=256).contains(&bars) {
            return Err(Error::Range("chain length (1–256)"));
        }
        let lookup = |i| {
            let n = at(i);
            self.patterns()
                .get(n.wrapping_sub(1))
                .ok_or(Error::Range("stored pattern number"))
        };
        let first = lookup(0)?;
        let mut from = first;
        for bar in 1..=bars {
            let to = if bar == bars { first } else { lookup(bar)? };
            if let Some(step) = from.outgoing_slide()
                && !matches!(to.steps[0], Step::Note { .. })
            {
                return Err(Error::Step {
                    bar,
                    step,
                    reason: "slide at bar boundary must lead to a note",
                });
            }
            from = to;
        }
        Ok(())
    }

    pub(super) fn point(&self, bar: usize, pattern: usize) -> Bar {
        let p = self.panel(bar);
        Bar {
            pattern,
            cutoff_hz: p.cutoff_hz,
            resonance: p.resonance,
            env_mod: p.env_mod,
            decay_ms: (p.decay_ms != self.patch().decay_ms).then_some(p.decay_ms),
            accent: p.accent,
        }
    }

    /// One-based, inclusive downbeats. Omitted lanes retain every point.
    /// A one-bar selection writes the target at that bar. A longer ramp
    /// keeps its initial point and reaches the target on its last downbeat.
    pub fn automate(
        &self,
        expected: u64,
        first: usize,
        last: usize,
        target: [Option<f64>; 5],
    ) -> Result<Self, Error> {
        self.curve(expected, first, last, target, Curve::Linear)
    }

    /// Bake the shape into downbeats, retaining the score clock and schema.
    pub fn curve(
        &self,
        expected: u64,
        first: usize,
        last: usize,
        target: [Option<f64>; 5],
        curve: Curve,
    ) -> Result<Self, Error> {
        self.revise_document(expected, |doc| {
            doc.performance = Some(self.curve_points(first, last, target, curve)?);
            Ok(())
        })
    }

    pub(super) fn curve_points(
        &self,
        first: usize,
        last: usize,
        target: [Option<f64>; 5],
        curve: Curve,
    ) -> Result<Vec<Bar>, Error> {
        self.curve_from(first, last, target, curve, None)
    }

    pub(super) fn curve_from(
        &self,
        first: usize,
        last: usize,
        target: [Option<f64>; 5],
        curve: Curve,
        entrance: Option<super::Panel>,
    ) -> Result<Vec<Bar>, Error> {
        if first == 0 || last < first || last > self.bars() {
            return Err(Error::Range("automation range"));
        }
        if target.iter().all(Option::is_none) {
            return Err(Error::Range("automation requires at least one held knob"));
        }
        for (index, &value) in target.iter().enumerate() {
            crate::control::validated(index, value, 48000)?;
        }
        let mut bars = self.timeline();
        let a = entrance.unwrap_or_else(|| self.panel(first - 1));
        for (i, bar) in bars[first - 1..last].iter_mut().enumerate() {
            let interpolate = |from: f64, to: f64, log: bool| {
                if first + i == last {
                    return to;
                }
                let t = curve.position(i as f64 / (last - first) as f64);
                if log {
                    from * (to / from).powf(t)
                } else {
                    from + (to - from) * t
                }
            };
            if let Some(v) = target[0] {
                bar.cutoff_hz = interpolate(a.cutoff_hz.into(), v, true).round() as u16;
            }
            if let Some(v) = target[1] {
                bar.resonance = interpolate(a.resonance, v, false);
            }
            if let Some(v) = target[2] {
                bar.env_mod = interpolate(a.env_mod, v, false);
            }
            if let Some(v) = target[3] {
                let ms = interpolate(a.decay_ms.into(), v, true).round() as u16;
                bar.decay_ms = (ms != self.patch().decay_ms).then_some(ms);
            }
            if let Some(v) = target[4] {
                bar.accent = interpolate(a.accent, v, false);
            }
        }
        Ok(bars)
    }

    #[cfg(feature = "arrangement")]
    pub(crate) fn captured_points(
        &self,
        expected: u64,
        wave: Wave,
        points: &[[Option<f64>; 5]],
    ) -> Result<Self, Error> {
        self.revise_document(expected, |doc| {
            if points.len() != self.bars() {
                return Err(Error::Range("capture length"));
            }
            doc.patch.wave = wave;
            let mut bars = Vec::with_capacity(points.len());
            for (i, values) in points.iter().enumerate() {
                let mut bar = self.point(i, self.pattern_index(i) + 1);
                bar.overlay(values, doc.patch.decay_ms);
                bars.push(bar);
            }
            doc.performance = Some(bars);
            Ok(())
        })
    }

    /// Read-only extraction for a clip. Preserve the bank and the lock.
    /// Retain the selected automation points, including the first offset.
    pub fn clip(&self, first: usize, last: usize) -> Result<Self, Error> {
        if first == 0 || last < first || last > self.bars() {
            return Err(Error::Range("loop range"));
        }
        let mut clip = self.clone();
        clip.0.sections = self.sections_in(first, last, 0).collect();
        clip.0.performance = Some(
            (first - 1..last)
                .map(|i| self.point(i, self.pattern_index(i) + 1))
                .collect(),
        );
        clip.validate()?;
        Ok(clip)
    }

    /// Reuse, repeat or shorten the automation timeline without changing
    /// any stored notes. Pattern numbers and bars are one-based.
    pub fn arrange(&self, expected: u64, order: &[usize]) -> Result<Self, Error> {
        self.revise_document(expected, |doc| {
            if !(1..=256).contains(&order.len()) {
                return Err(Error::Range("chain length (1–256)"));
            }
            doc.sections = (0..order.len())
                .step_by(self.bars())
                .flat_map(|offset| self.sections_in(1, order.len() - offset, offset))
                .collect();
            doc.performance = Some(
                order
                    .iter()
                    .enumerate()
                    .map(|(i, &p)| self.point(i, p))
                    .collect(),
            );
            Ok(())
        })
    }

    #[cfg(feature = "arrangement")]
    pub(crate) fn promote_range(
        &self,
        source: &Score,
        first: usize,
        last: usize,
    ) -> Result<Self, Error> {
        self.revise_document(self.revision(), |doc| {
            let mut bars = self.timeline();
            let played = source.timeline();
            for i in first - 1..last {
                let mut bar = played[i].clone();
                if bar.pattern > self.patterns().len() {
                    let pattern = &source.patterns()[bar.pattern - 1];
                    bar.pattern = if let Some(idx) =
                        doc.patterns.iter().position(|p| p.steps == pattern.steps)
                    {
                        idx + 1
                    } else {
                        doc.patterns.push(pattern.clone());
                        doc.patterns.len()
                    };
                }
                bars[i] = bar;
            }
            doc.performance = Some(bars);
            Ok(())
        })
    }

    #[cfg(feature = "session")]
    pub(crate) fn performance(&self, order: &[usize], added: &[[Step; 16]]) -> Result<Self, Error> {
        if self.bars() != order.len() || self.patterns().len() + added.len() > 64 {
            return Err(Error::Range("performed bank or order"));
        }
        if added.is_empty() {
            return self.arrange(self.revision(), order);
        }
        self.revise_document(self.revision(), |doc| {
            let mut bars = self.timeline();
            for (bar, &pattern) in bars.iter_mut().zip(order) {
                bar.pattern = pattern;
            }
            doc.performance = Some(bars);
            for &steps in added {
                doc.patterns.push(Pattern {
                    steps,
                    cutoff_hz: 100,
                });
            }
            Ok(())
        })
    }

    #[cfg(feature = "session")]
    pub(crate) fn verify_performance(&self, take: &Score) -> Result<(), Error> {
        if self.json()? == take.json()? {
            return Ok(());
        }
        let extra = take
            .patterns()
            .get(self.patterns().len()..)
            .ok_or(Error::Range("take bank"))?;
        let order = take.order();
        let mut added = vec![];
        for &slot in &order {
            if slot <= self.patterns().len() + added.len() {
                continue;
            }
            if slot != self.patterns().len() + added.len() + 1 {
                return Err(Error::Range("take slot order"));
            }
            let steps = extra[added.len()].steps;
            if self.patterns().iter().any(|p| p.steps == steps) || added.contains(&steps) {
                return Err(Error::Range("duplicate take slot"));
            }
            added.push(steps);
        }
        if added.len() != extra.len() || self.performance(&order, &added)?.json()? != take.json()? {
            return Err(Error::Range("take belongs to another score"));
        }
        Ok(())
    }

    /// Copy to a new slot without adding a bar to an implicit playback order.
    pub fn copy_pattern(&self, expected: u64, pattern: usize) -> Result<Self, Error> {
        self.revise_document(expected, |doc| {
            let source = self
                .patterns()
                .get(pattern.wrapping_sub(1))
                .ok_or(Error::Range("stored pattern number"))?;
            if self.patterns().len() == 64 {
                return Err(Error::Range("bank is full (64 patterns)"));
            }
            doc.performance
                .get_or_insert_with(|| (0..self.bars()).map(|i| self.point(i, i + 1)).collect());
            doc.patterns.push(source.clone());
            Ok(())
        })
    }

    /// Edit a bank slot even when it isn't yet in the arrangement.
    pub fn write_cell(
        &self,
        expected: u64,
        pattern: usize,
        step: usize,
        value: Step,
    ) -> Result<Self, Error> {
        self.revise(expected, |bank| {
            let dest = pattern
                .checked_sub(1)
                .and_then(|p| bank.get_mut(p))
                .and_then(|p| p.steps.get_mut(step.wrapping_sub(1)))
                .ok_or(Error::Range("pattern or step"))?;
            *dest = value;
            Ok(())
        })
    }

    /// Rebuild the timing and oscillator together as a single validated edit.
    pub fn setup(&self, expected: u64, bpm: u16, swing: u8, wave: Wave) -> Result<Self, Error> {
        self.revise_document(expected, |doc| {
            doc.bpm = bpm;
            doc.swing = swing;
            doc.patch.wave = wave;
            Ok(())
        })
    }
}
