//! Each return starts from the performed row. Keep the head of the phrase,
//! then answer it in the active personality's register and articulation.
use super::{Personality, Row, Step};
use Personality::*;

#[derive(Clone, Copy, Default, PartialEq, Eq)]
#[repr(usize)]
pub(super) enum Kind {
    #[default]
    Literal = 0,
    Echo = 1,
    Glide = 2,
    Octave = 3,
}

impl Kind {
    pub(super) fn next(self) -> Self {
        match self {
            Self::Literal => Self::Echo,
            Self::Echo => Self::Glide,
            Self::Glide => Self::Octave,
            Self::Octave => Self::Literal,
        }
    }

    pub(super) fn render(self, mut row: Row, voice: Personality) -> Row {
        if self == Self::Literal {
            return row;
        }
        let mut attacks = [0; 16];
        let mut n = 0;
        for (i, step) in row.iter().enumerate() {
            if matches!(step, Step::Note { .. }) {
                attacks[n] = i;
                n += 1;
            }
        }
        // Memory only accepts figures of at least three attacks.
        let tail = &attacks[2..n];
        match self {
            Self::Echo => echo(&mut row, tail, voice),
            Self::Glide => glide(&mut row, attacks[n - 1], voice),
            Self::Octave => lift(&mut row, tail, voice),
            Self::Literal => unreachable!(),
        }
        row
    }
}

fn octave(pitch: u8, down: bool) -> u8 {
    if pitch > 84 || down && pitch >= 24 {
        pitch - 12
    } else {
        pitch + 12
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

fn echo(row: &mut Row, tail: &[usize], voice: Personality) {
    let (delay, gate, accent) = match voice {
        Hypnotic => (2, 7, false),
        Industrial => (3, 2, true),
        Psychedelic => (2, 10, false),
        PeakTime => (1, 4, true),
    };
    let mut copies = 0;
    for (n, &i) in tail.iter().enumerate() {
        let Step::Note { pitch, .. } = row[i] else {
            continue;
        };
        let end = tail.get(n + 1).copied().unwrap_or(16);
        let gap = (i + 1..end)
            .filter(|&at| row[at] == Step::Rest)
            .min_by_key(|&at| at.abs_diff(i + delay));
        if let Some(at) = gap {
            let repeat = if voice == Psychedelic {
                octave(pitch, false)
            } else {
                pitch
            };
            row[at] = note(repeat, gate, accent, false);
            copies += 1;
            if copies == 2 {
                break;
            }
        }
    }
    // With no gap, repeat the preceding pitch on the final attack instead.
    if copies == 0 {
        let last = tail[tail.len() - 1];
        let previous = row[..last]
            .iter()
            .rposition(|s| matches!(s, Step::Note { .. }))
            .expect("two opening attacks");
        if let Step::Note { pitch, slide, .. } = &mut row[previous] {
            *slide = false; // retrigger the echo, even in a chain of slides
            let repeat = *pitch;
            let strong = !matches!(row[last], Step::Note { accent: true, .. });
            row[last] = note(repeat, gate, strong, false);
        }
    }
}

fn glide(row: &mut Row, last: usize, voice: Personality) {
    let Step::Note { pitch, .. } = row[last] else {
        return;
    };
    let (gate, accent) = match voice {
        Hypnotic => (11, false),
        Industrial => (2, true),
        Psychedelic => (10, true),
        PeakTime => (6, true),
    };
    let approach = octave(pitch, voice == Industrial);
    if matches!(row[last - 1], Step::Rest | Step::Tie) {
        // Let a longer lead-in charge the envelope before the octave fall.
        let width = if matches!(voice, Hypnotic | Psychedelic) && row[last - 2] == Step::Rest {
            2
        } else {
            1
        };
        row[last - width] = note(approach, 11, true, true);
        row[last - width + 1..last].fill(Step::Tie);
        row[last] = note(pitch, gate, accent, false);
    } else if last < 15 {
        // Two adjacent attacks. Let the last one slide out into the gap.
        if let Step::Note { slide, .. } = &mut row[last] {
            *slide = true;
        }
        row[last + 1] = note(approach, gate, accent, false);
    } else {
        // The phrase fills the bar. Never borrow a landing from the next bar.
        if let Step::Note {
            pitch: from, slide, ..
        } = &mut row[last - 1]
        {
            let was_sliding = *slide;
            *slide = true;
            if *from == pitch || was_sliding && *from != approach {
                row[last] = note(approach, gate, accent, false);
            } else if was_sliding {
                // Already an octave glide. Rearticulate its destination.
                let strong = !matches!(row[last], Step::Note { accent: true, .. });
                row[last] = note(pitch, gate, strong, false);
            }
        }
    }
}

fn lift(row: &mut Row, tail: &[usize], voice: Personality) {
    for (n, &i) in tail.iter().enumerate() {
        let Step::Note {
            pitch,
            gate,
            accent,
            ..
        } = &mut row[i]
        else {
            continue;
        };
        let (down, length, strong) = match voice {
            Hypnotic if n + 1 < tail.len() => continue,
            Hypnotic => (false, 10, false),
            Industrial => (true, 2, true),
            Psychedelic => (n % 2 == 1, 11, n % 2 == 1),
            PeakTime => (false, 6, true),
        };
        *pitch = octave(*pitch, down);
        *gate = length;
        *accent = strong;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::score::{Pattern, validate_steps};

    const VOICES: [Personality; 4] = [Hypnotic, Industrial, Psychedelic, PeakTime];
    const KINDS: [Kind; 3] = [Kind::Echo, Kind::Glide, Kind::Octave];

    #[test]
    fn each_personality_answers_the_same_hook_differently() {
        let mut theme = [Step::Rest; 16];
        theme[0] = note(50, 11, true, true);
        theme[1] = note(57, 9, false, false);
        theme[2] = Step::Tie;
        theme[4] = note(53, 7, false, false);
        theme[7] = note(51, 11, true, true);
        theme[8] = note(50, 6, false, false);
        theme[9..=10].fill(Step::Tie);
        theme[13] = note(45, 9, true, false);
        for kind in KINDS {
            let versions = VOICES.map(|voice| kind.render(theme, voice));
            for (i, v) in versions.iter().enumerate() {
                assert_eq!(v[..4], theme[..4]);
                assert!(!versions[..i].contains(v));
            }
        }
        let echo = Kind::Echo.render(theme, Hypnotic);
        assert_eq!(echo[6], note(53, 7, false, false));
        assert_eq!(echo[11], note(50, 7, false, false));
        let glide = Kind::Glide.render(theme, Hypnotic);
        assert_eq!(glide[11], note(57, 11, true, true));
        assert_eq!(glide[12], Step::Tie);
        assert_eq!(glide[13], note(45, 11, false, false));
        let lift = Kind::Octave.render(theme, PeakTime);
        assert_eq!(lift[7], note(63, 6, true, true));
        assert_eq!(lift[8], note(62, 6, true, false));
        assert_eq!(lift[13], note(57, 6, true, false));
    }

    #[test]
    fn every_attack_grid_keeps_the_opening_and_never_borrows_a_slide_landing() {
        for mask in (1..=u16::MAX).filter(|m| m.count_ones() >= 3) {
            let first = mask.trailing_zeros() as usize;
            let mut row = [Step::Rest; 16];
            for i in first..16 {
                if mask & (1 << i) != 0 {
                    let pitch = if i == first { 12 } else { 96 };
                    let next = i < 15 && mask & (2 << i) != 0;
                    row[i] = note(pitch, 11, i % 3 == 0, next);
                } else if i % 2 == 1 && row[i - 1] != Step::Rest {
                    row[i] = Step::Tie;
                }
            }
            for voice in VOICES {
                for kind in KINDS {
                    let steps = kind.render(row, voice);
                    assert_ne!(steps, row);
                    assert_eq!(steps[..=first], row[..=first]);
                    validate_steps(&steps, 0).unwrap();
                    let pattern = Pattern {
                        steps,
                        cutoff_hz: 100,
                    };
                    assert!(pattern.outgoing_slide().is_none());
                }
            }
        }
    }
}
