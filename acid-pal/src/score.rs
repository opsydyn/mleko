//! JSON is an interchange format. Only validated scores can enter the scheduler.
use serde::{Deserialize, Serialize};
use thiserror::Error;

mod arrange;
mod edit;
pub use arrange::Curve;
pub use edit::Edit;
pub mod proposal;
mod sections;
pub use sections::{Phrase, Section};
pub mod branches;
pub mod studio;
mod transform;
pub use transform::Transform;

#[derive(Debug, Error)]
pub enum Error {
    #[error("invalid score JSON: {0}")]
    Json(#[from] serde_json::Error),
    #[error("invalid {0}")]
    Range(&'static str),
    #[error("bar {bar}, step {step}: {reason}")]
    Step {
        bar: usize,
        step: usize,
        reason: &'static str,
    },
    #[error("track is locked")]
    Locked,
    #[error("expected revision {expected}, found {actual}")]
    Conflict { expected: u64, actual: u64 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Wave {
    Saw,
    Square,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Patch {
    pub wave: Wave,
    pub resonance: f64,
    pub env_mod: f64,
    pub decay_ms: u16,
    pub accent: f64,
    pub drive: f64,
}

fn default_gate() -> u8 {
    7
}

#[derive(Debug, Clone, Copy, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase", deny_unknown_fields)]
pub enum Step {
    Rest,
    Tie,
    Note {
        pitch: u8,
        #[serde(default)]
        accent: bool,
        #[serde(default)]
        slide: bool,
        #[serde(default = "default_gate")]
        gate: u8,
    },
}

// Compare every attack position and signed interval. Small differences in
// duration, slides and accents do not split a transposed restatement.
pub(crate) fn same_motif(original: &[Step; 16], call: &[Step; 16]) -> bool {
    let mut shift = None;
    original.iter().zip(call).all(|(a, b)| match (a, b) {
        (Step::Note { pitch: p, .. }, Step::Note { pitch: q, .. }) => {
            let delta = i16::from(*q) - i16::from(*p);
            *shift.get_or_insert(delta) == delta
        }
        (Step::Note { .. }, _) | (_, Step::Note { .. }) => false,
        _ => true,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pattern {
    pub cutoff_hz: u16,
    pub steps: [Step; 16],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Bar {
    pattern: usize,
    cutoff_hz: u16,
    resonance: f64,
    env_mod: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    decay_ms: Option<u16>,
    accent: f64,
}

/// Panel settings at a downbeat. Voices interpolate between consecutive points.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Panel {
    pub cutoff_hz: u16,
    pub resonance: f64,
    pub env_mod: f64,
    pub decay_ms: u16,
    pub accent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Document {
    version: u8,
    revision: u64,
    locked: bool,
    bpm: u16,
    swing: u8,
    patch: Patch,
    patterns: Vec<Pattern>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    performance: Option<Vec<Bar>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    sections: Vec<Section>,
}

#[derive(Debug, Clone)]
#[cfg_attr(feature = "session", derive(Serialize))]
pub struct Score(Document);

#[cfg(feature = "session")]
impl<'de> Deserialize<'de> for Score {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let score = Self(Document::deserialize(d)?);
        score.validate().map_err(serde::de::Error::custom)?;
        Ok(score)
    }
}

impl Score {
    pub(crate) fn on_clock(mut self, bpm: u16) -> Self {
        self.0.bpm = bpm;
        self
    }
    pub fn parse(json: &str) -> Result<Self, Error> {
        let score = Self(serde_json::from_str(json)?);
        score.validate()?;
        Ok(score)
    }

    pub fn json(&self) -> Result<String, Error> {
        Ok(serde_json::to_string_pretty(&self.0)?)
    }

    /// Stored patterns are immutable until an edit passes full score validation.
    pub fn patterns(&self) -> &[Pattern] {
        &self.0.patterns
    }

    /// One-based pattern numbers in playback order, including repetitions.
    pub fn order(&self) -> Vec<usize> {
        (0..self.bars())
            .map(|bar| self.pattern_index(bar) + 1)
            .collect()
    }

    pub fn locked(&self) -> bool {
        self.0.locked
    }
    pub fn wave(&self) -> Wave {
        self.0.patch.wave
    }

    pub fn bpm(&self) -> u16 {
        self.0.bpm
    }
    pub fn swing(&self) -> u8 {
        self.0.swing
    }
    pub fn revision(&self) -> u64 {
        self.0.revision
    }
    pub fn bars(&self) -> usize {
        self.0
            .performance
            .as_ref()
            .map_or(self.0.patterns.len(), Vec::len)
    }
    pub(crate) fn patch(&self) -> Patch {
        self.0.patch
    }
    pub(crate) fn pattern(&self, bar: usize) -> &Pattern {
        &self.0.patterns[self.pattern_index(bar)]
    }
    fn pattern_index(&self, bar: usize) -> usize {
        let i = bar % self.bars();
        self.0
            .performance
            .as_ref()
            .map_or(i, |bars| bars[i].pattern - 1)
    }

    /// Written cutoff before interpolation, indexed from zero like pattern().
    pub fn cutoff_at(&self, bar: usize) -> u16 {
        self.panel(bar).cutoff_hz
    }

    pub(crate) fn panel(&self, bar: usize) -> Panel {
        if let Some(bars) = &self.0.performance {
            let b = &bars[bar % bars.len()];
            Panel {
                cutoff_hz: b.cutoff_hz,
                resonance: b.resonance,
                env_mod: b.env_mod,
                decay_ms: b.decay_ms.unwrap_or(self.patch().decay_ms),
                accent: b.accent,
            }
        } else {
            let p = self.patch();
            Panel {
                cutoff_hz: self.pattern(bar).cutoff_hz,
                resonance: p.resonance,
                env_mod: p.env_mod,
                decay_ms: p.decay_ms,
                accent: p.accent,
            }
        }
    }

    fn validate(&self) -> Result<(), Error> {
        let d = &self.0;
        let p = d.patch;
        if d.version != 1 {
            return Err(Error::Range("version (expected 1)"));
        }
        if !(40..=300).contains(&d.bpm) {
            return Err(Error::Range("bpm (40–300)"));
        }
        if !(50..=75).contains(&d.swing) {
            return Err(Error::Range("swing (50–75)"));
        }
        if !(1..=64).contains(&d.patterns.len()) {
            return Err(Error::Range("pattern count (1–64)"));
        }
        if !(60..=1500).contains(&p.decay_ms) {
            return Err(Error::Range("decay_ms (60–1500)"));
        }
        for (name, value) in [
            ("resonance", p.resonance),
            ("env_mod", p.env_mod),
            ("accent", p.accent),
            ("drive", p.drive),
        ] {
            if !(0.0..=1.0).contains(&value) {
                return Err(Error::Range(name));
            }
        }
        if let Some(bars) = &d.performance {
            if !(1..=256).contains(&bars.len()) {
                return Err(Error::Range("performance length (1–256 bars)"));
            }
            for b in bars {
                if !(1..=d.patterns.len()).contains(&b.pattern) {
                    return Err(Error::Range("performance pattern number"));
                }
                if !(40..=6000).contains(&b.cutoff_hz) {
                    return Err(Error::Range("performance cutoff_hz"));
                }
                if b.decay_ms.is_some_and(|ms| !(60..=1500).contains(&ms)) {
                    return Err(Error::Range("performance decay_ms"));
                }
                if [b.resonance, b.accent, b.env_mod]
                    .iter()
                    .any(|v| !(0.0..=1.0).contains(v))
                {
                    return Err(Error::Range("performance control (0–1)"));
                }
            }
        }
        for (bar, pattern) in d.patterns.iter().enumerate() {
            if !(40..=6000).contains(&pattern.cutoff_hz) {
                return Err(Error::Range("cutoff_hz (40–6000)"));
            }
            validate_steps(&pattern.steps, bar)?;
        }
        self.validate_sections()?;
        // A reused pattern may resolve its outgoing slide differently each time.
        self.check_order(self.bars(), |bar| self.pattern_index(bar) + 1)
    }

    /// Replace one step of the stored pattern used by this bar. Bar and
    /// step are one-based. Validation includes every repeat and the loop seam.
    #[cfg(feature = "session")]
    pub fn replace_step(
        &self,
        expected: u64,
        bar: usize,
        step: usize,
        value: Step,
    ) -> Result<Self, Error> {
        if !(1..=self.bars()).contains(&bar) || !(1..=16).contains(&step) {
            return Err(Error::Range("bar or step"));
        }
        self.write_cell(expected, self.pattern_index(bar - 1) + 1, step, value)
    }

    fn check_edit(&self, expected: u64) -> Result<(), Error> {
        if self.0.locked {
            return Err(Error::Locked);
        }
        if expected != self.revision() {
            return Err(Error::Conflict {
                expected,
                actual: self.revision(),
            });
        }
        Ok(())
    }

    /// Build a candidate in isolation and check every occurrence, including the loop seam.
    fn revise(
        &self,
        expected: u64,
        edit: impl FnOnce(&mut [Pattern]) -> Result<(), Error>,
    ) -> Result<Self, Error> {
        self.revise_document(expected, |doc| edit(&mut doc.patterns))
    }

    fn revise_document(
        &self,
        expected: u64,
        edit: impl FnOnce(&mut Document) -> Result<(), Error>,
    ) -> Result<Self, Error> {
        self.check_edit(expected)?;
        let mut copy = self.clone();
        copy.0.revision = expected
            .checked_add(1)
            .ok_or(Error::Range("revision overflow"))?;
        edit(&mut copy.0)?;
        copy.validate()?;
        Ok(copy)
    }
}

pub(crate) fn validate_steps(steps: &[Step; 16], bar: usize) -> Result<(), Error> {
    for (i, step) in steps.iter().enumerate() {
        let fail = |reason| Error::Step {
            bar: bar + 1,
            step: i + 1,
            reason,
        };
        match step {
            Step::Tie if i == 0 || matches!(steps[i - 1], Step::Rest) => {
                return Err(fail("tie needs a preceding note in this bar"));
            }
            Step::Note {
                pitch, gate, slide, ..
            } => {
                if !(12..=96).contains(pitch) {
                    return Err(fail("pitch outside 12–96"));
                }
                if !(1..=11).contains(gate) {
                    return Err(fail("gate outside 1–11"));
                }
                let next = steps[i + 1..].iter().find(|s| !matches!(s, Step::Tie));
                if *slide && matches!(next, Some(Step::Rest)) {
                    return Err(fail("slide must lead to a note"));
                }
            }
            _ => {}
        }
    }
    Ok(())
}
