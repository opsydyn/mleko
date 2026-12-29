//! Re-state an immutable source motif at selected positions on the song clock.
use crate::score::{Curve, Error, Score, Step};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Breakdown,
    Build,
    Drop,
    Return,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scene {
    pub first: usize,
    pub last: usize,
    pub role: Role,
    pub target: [Option<f64>; 5],
    pub curve: Curve,
    // Keep a continuous sweep when an evolved scene is picked for a splice.
    // Omit absent entrances to preserve historical packet identities.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub entrance: Option<crate::score::Panel>,
}

fn develop(cells: &mut [Step; 16], role: Role, landing: Option<u8>) {
    match role {
        Role::Breakdown => {
            // Keep the first attack and its complete chain of ties and slides.
            let mut keep = true;
            let mut tail = false;
            for cell in cells {
                if !keep {
                    if tail && matches!(cell, Step::Tie) {
                        continue;
                    }
                    tail = false;
                    *cell = Step::Rest;
                    continue;
                }
                if let Step::Note { slide, accent, .. } = cell {
                    *accent = false;
                    if !*slide {
                        keep = false;
                        tail = true
                    }
                }
            }
        }
        Role::Build => {
            if let Some(Step::Note { accent, .. }) = cells
                .iter_mut()
                .rev()
                .find(|c| matches!(c, Step::Note { .. }))
            {
                *accent = true;
            }
            // The final sixteenth anticipates the next downbeat.
            if let Some(destination) = landing {
                let pitch = cells[..15]
                    .iter()
                    .rev()
                    .find_map(|step| match step {
                        Step::Note { pitch, .. } if *pitch != destination => Some(*pitch),
                        _ => None,
                    })
                    .unwrap_or_else(|| {
                        if destination <= 84 {
                            destination + 12
                        } else {
                            destination - 12
                        }
                    });
                cells[15] = Step::Note {
                    pitch,
                    gate: 5,
                    accent: false,
                    slide: true,
                };
            }
        }
        Role::Drop => {
            if let Step::Note { accent, .. } = &mut cells[0] {
                *accent = true;
            }
        }
        Role::Return => {}
    }
}

pub(super) fn arrange(
    base: &Score,
    revision: u64,
    focus: (usize, usize),
    motif: usize,
    length: usize,
    scenes: &[Scene],
) -> Result<Score, Error> {
    if scenes.iter().any(|scene| scene.entrance.is_some()) {
        return Err(Error::Range("only evolved scenes supply a linked entrance"));
    }
    if !(1..=8).contains(&length)
        || motif == 0
        || motif > base.bars()
        || motif - 1 + length > base.bars()
    {
        return Err(Error::Range("use a 1–8 bar motif within the song"));
    }
    place(base, revision, focus, scenes, |s, offset| {
        let source = base.pattern(motif - 1 + offset % length);
        let mut pattern = source.clone();
        if matches!(s.role, Role::Build | Role::Drop)
            && !matches!(pattern.steps[0], Step::Note { .. })
        {
            return Err(Error::Range(
                "build and drop motifs need a sounding downbeat",
            ));
        }
        let landing = if s.role == Role::Build && s.first + offset == s.last {
            let next = s.last % base.bars();
            let at = if scenes.iter().any(|entry| entry.first == next + 1) {
                motif - 1
            } else {
                next
            };
            let Step::Note { pitch, .. } = base.pattern(at).steps[0] else {
                return Err(Error::Range("build needs a note on the following downbeat"));
            };
            Some(pitch)
        } else {
            None
        };
        develop(&mut pattern.steps, s.role, landing);
        Ok(pattern)
    })
}

pub(super) fn place(
    base: &Score,
    revision: u64,
    focus: (usize, usize),
    scenes: &[Scene],
    mut pattern_for: impl FnMut(&Scene, usize) -> Result<super::super::Pattern, Error>,
) -> Result<Score, Error> {
    if !(2..=8).contains(&scenes.len()) || !scenes.iter().any(|s| (s.first, s.last) == focus) {
        return Err(Error::Range(
            "use a 1–8 bar motif and 2–8 scenes including the exact review range",
        ));
    }
    let mut previous = 0;
    for s in scenes {
        if s.first <= previous || s.last < s.first || s.last > base.bars() || s.last - s.first >= 8
        {
            return Err(Error::Range("ordered, separate scenes of 1–8 bars"));
        }
        previous = s.last;
    }
    base.revise_document(revision, |doc| {
        let mut bars = base.timeline();
        for s in scenes {
            if s.target.iter().any(Option::is_some) {
                let curve = base.curve_from(s.first, s.last, s.target, s.curve, s.entrance)?;
                bars[s.first - 1..s.last].clone_from_slice(&curve[s.first - 1..s.last]);
            }
            for (offset, bar) in bars[s.first - 1..s.last].iter_mut().enumerate() {
                let pattern = pattern_for(s, offset)?;
                if pattern.steps == base.pattern(s.first - 1 + offset).steps {
                    continue;
                }
                bar.pattern =
                    if let Some(i) = doc.patterns.iter().position(|p| p.steps == pattern.steps) {
                        i + 1
                    } else {
                        if doc.patterns.len() >= 64 {
                            return Err(Error::Range("not enough motif slots"));
                        }
                        doc.patterns.push(pattern);
                        doc.patterns.len()
                    };
            }
        }
        doc.performance = Some(bars);
        Ok(())
    })
    .and_then(|candidate| {
        for s in scenes {
            if (s.first - 1..s.last).all(|i| {
                base.pattern(i).steps == candidate.pattern(i).steps
                    && base.panel(i) == candidate.panel(i)
            }) {
                return Err(Error::Range("arrangement scene changes nothing"));
            }
        }
        Ok(candidate)
    })
}
