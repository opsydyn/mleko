//! Shared phrasing and articulation for individual phrases and long arrangements.
use crate::score::{Curve, Step};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Personality {
    Hypnotic,
    Industrial,
    Psychedelic,
    PeakTime,
}

#[derive(Serialize)]
pub(crate) struct Profile {
    pub(crate) name: &'static str,
    pub(crate) phrasing: &'static str,
    pub(crate) articulation: &'static str,
    pub(crate) tension: &'static str,
    pub(crate) curve: Curve,
    pub(crate) target: [f64; 5],
}

impl Personality {
    pub(crate) fn profile(self) -> Profile {
        use Personality::*;
        match self {
            Hypnotic => Profile {
                name: "Hypnotic",
                phrasing: "Repeat a two-bar figure and leave space around its pulse.",
                articulation: "Soften secondary attacks and stretch the gates.",
                tension: "Settle gradually into a low, resonant filter.",
                curve: Curve::Linear,
                target: [142., 0.78, 0.31, 367., 0.45],
            },
            Industrial => Profile {
                name: "Industrial",
                phrasing: "Displace the pulse in groups of three, three and two.",
                articulation: "Stamp out short, accented low notes.",
                tension: "Hit hard early and tighten the decay.",
                curve: Curve::EaseOut,
                target: [710., 0.72, 0.83, 86., 0.99],
            },
            Psychedelic => Profile {
                name: "Psychedelic",
                phrasing: "Move a rising and falling pickup across the bar.",
                articulation: "Slide between registers and sustain the landing.",
                tension: "Sweep through a long resonant bloom.",
                curve: Curve::Smooth,
                target: [1150., 0.965, 0.69, 518., 0.66],
            },
            PeakTime => Profile {
                name: "PeakTime",
                phrasing: "Stack offbeat doubles toward the final bars.",
                articulation: "Lift the octave and accent the answer.",
                tension: "Save the steepest filter climb for the end.",
                curve: Curve::EaseIn,
                target: [2470., 0.91, 0.90, 152., 0.97],
            },
        }
    }

    pub(crate) fn gestures(
        self,
        row: &[Step; 16],
        root: u8,
        bar: usize,
        count: usize,
        mut emit: impl FnMut((usize, Step)),
    ) {
        let high = octave(root);
        let low = if root >= 48 { root - 12 } else { root };
        match self {
            Self::Hypnotic => {
                // Silence only independent hits. Tied notes and the two
                // ends of a slide must survive as a unit.
                let can_thin = row.iter().filter(|s| pitch(**s).is_some()).count() > 1;
                for i in [
                    if bar.is_multiple_of(2) { 4 } else { 9 },
                    10,
                    5,
                    14,
                    1,
                    7,
                    3,
                    12,
                ] {
                    let incoming = row[..i].iter().rev().find(|s| **s != Step::Tie);
                    if can_thin
                        && matches!(
                            row[i],
                            Step::Note {
                                slide: false,
                                accent: false,
                                ..
                            }
                        )
                        && !matches!(incoming, Some(Step::Note { slide: true, .. }))
                        && row[i + 1] != Step::Tie
                    {
                        emit((i, Step::Rest));
                        break;
                    }
                }
                for i in [6, 8, 12, 4, 10, 2] {
                    if let Some(pitch) = pitch(row[i]) {
                        emit((
                            i,
                            note(
                                pitch,
                                10,
                                false,
                                matches!(row[i], Step::Note { slide: true, .. }),
                            ),
                        ));
                    }
                }
            }
            Self::Industrial => {
                let stamps = if bar.is_multiple_of(2) {
                    [3, 6, 11, 14]
                } else {
                    [11, 14, 3, 6]
                };
                for i in stamps {
                    if row[i] != Step::Tie && row[i + 1] != Step::Tie {
                        emit((i, note(low, 2, true, false)));
                    }
                }
            }
            Self::Psychedelic => {
                // A moving pickup leads into a real attack, never a rest.
                let start = (bar * 3 + 4) % 14;
                let mut paired = false;
                for j in 0..14 {
                    let i = 1 + (start + j) % 14;
                    if row[i] == Step::Tie {
                        continue;
                    }
                    if let Some(dest) = pitch(row[i + 1]) {
                        paired = true;
                        let from = if bar.is_multiple_of(2) && dest != high {
                            high
                        } else if dest == low {
                            octave(dest)
                        } else {
                            low
                        };
                        emit((i, note(from, 9, false, true)));
                        emit((
                            i + 1,
                            note(
                                dest,
                                11,
                                true,
                                matches!(row[i + 1], Step::Note { slide: true, .. }),
                            ),
                        ));
                    }
                }
                // A sparse motif may have no pair. A safe two-rest gap
                // can take a complete glide when two edits are available.
                if !paired && let Some(i) = (1..15).find(|&i| row[i..i + 2] == [Step::Rest; 2]) {
                    emit((i, note(high, 9, false, true)));
                    emit((i + 1, note(low, 11, true, false)));
                }
            }
            Self::PeakTime => {
                let late = bar * 2 >= count;
                let fill = if late {
                    [13, 11, 5, 8, 1, 3]
                } else {
                    [5, 11, 1, 8, 13, 3]
                };
                for i in fill {
                    if row[i] == Step::Rest {
                        emit((
                            i,
                            note(
                                if late || bar % 2 == 1 { high } else { low },
                                4,
                                true,
                                false,
                            ),
                        ));
                    }
                }
                for i in [14, 10, 6, 2, 8] {
                    if let Step::Note { pitch, slide, .. } = row[i] {
                        emit((i, note(octave(pitch), 6, true, slide)));
                    }
                }
            }
        }
    }
}

pub(crate) fn pitch(s: Step) -> Option<u8> {
    if let Step::Note { pitch, .. } = s {
        Some(pitch)
    } else {
        None
    }
}
fn note(pitch: u8, gate: u8, accent: bool, slide: bool) -> Step {
    Step::Note {
        pitch,
        gate,
        accent,
        slide,
    }
}
fn octave(pitch: u8) -> u8 {
    if pitch <= 84 { pitch + 12 } else { pitch - 12 }
}
