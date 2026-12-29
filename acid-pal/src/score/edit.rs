//! The same typed, revision-checked edits drive Chain Studio and song history.
use super::{Curve, Error, Phrase, Score, Step, Transform, Wave, proposal::Review};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
pub enum Edit {
    Approve {
        review: String,
    },
    Section {
        first: usize,
        last: usize,
        name: Option<String>,
    },
    Move {
        first: usize,
        later: bool,
    },
    Duplicate {
        first: usize,
    },
    Splice {
        bar: usize,
        insert: Option<usize>,
    },
    Paste {
        first: usize,
        last: usize,
        phrase: String,
    },
    Automate {
        first: usize,
        last: usize,
        target: [Option<f64>; 5],
        #[serde(default)]
        curve: Curve,
    },
    Order {
        order: Vec<usize>,
    },
    Copy {
        pattern: usize,
    },
    Write {
        pattern: usize,
        step: usize,
        value: Step,
    },
    Vary {
        pattern: usize,
        seed: u32,
    },
    Setup {
        bpm: u16,
        swing: u8,
        wave: Wave,
    },
}

impl Edit {
    pub fn apply(self, s: &Score, rev: u64) -> Result<Score, Error> {
        match self {
            Edit::Approve { review } => Review::parse(&review)?.preview(s, rev),
            Edit::Section { first, last, name } => s.label(rev, first, last, name.as_deref()),
            Edit::Move { first, later } => s.move_section(rev, first, later),
            Edit::Duplicate { first } => s.duplicate_section(rev, first),
            Edit::Splice { bar, insert } => s.splice_bar(rev, bar, insert),
            Edit::Paste {
                first,
                last,
                phrase,
            } => s.paste(rev, first, last, &Phrase::parse(&phrase)?),
            Edit::Automate {
                first,
                last,
                target,
                curve,
            } => s.curve(rev, first, last, target, curve),
            Edit::Order { order } => s.arrange(rev, &order),
            Edit::Copy { pattern } => s.copy_pattern(rev, pattern),
            Edit::Write {
                pattern,
                step,
                value,
            } => s.write_cell(rev, pattern, step, value),
            Edit::Vary { pattern, seed } => s.transform(
                rev,
                Some(pattern),
                Transform::Vary {
                    seed: seed.into(),
                    octave: 21,
                    accent: 28,
                    slide: 16,
                    gate: 36,
                },
            ),
            Edit::Setup { bpm, swing, wave } => s.setup(rev, bpm, swing, wave),
        }
    }
}
