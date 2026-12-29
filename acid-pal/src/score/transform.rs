//! Pure pattern edits on the stored score, before compiling any events.
use super::{Error, Score, Step};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Transform {
    Vary {
        seed: u64,
        octave: u8,
        accent: u8,
        slide: u8,
        gate: u8,
    },
    Rotate {
        steps: i32,
    },
    Reverse {},
    Invert {
        pivot: u8,
    },
    Transpose {
        semitones: i8,
    },
    Mutate {
        seed: u64,
        amount: u8,
    },
    Accents {
        pulses: u8,
        offset: i32,
    },
}

impl Score {
    /// One-based stored pattern number. None visits the whole bank once in storage order.
    pub fn transform(
        &self,
        expected: u64,
        pattern: Option<usize>,
        change: Transform,
    ) -> Result<Self, Error> {
        self.revise(expected, |patterns| {
            let selected = match pattern {
                None => patterns,
                Some(n) if (1..=patterns.len()).contains(&n) => &mut patterns[n - 1..n],
                Some(_) => return Err(Error::Range("pattern number (one-based)")),
            };
            let mut change = change;
            for pattern in selected {
                change.apply(&mut pattern.steps)?;
            }
            Ok(())
        })
    }

    pub fn transpose(&self, expected: u64, semitones: i8) -> Result<Self, Error> {
        self.transform(expected, None, Transform::Transpose { semitones })
    }

    pub fn mutate(&self, expected: u64, seed: u64, amount: u8) -> Result<Self, Error> {
        self.transform(expected, None, Transform::Mutate { seed, amount })
    }
}

impl Transform {
    // Only the local copy of a seeded edit advances between patterns.
    pub(super) fn apply(&mut self, cells: &mut [Step; 16]) -> Result<(), Error> {
        match self {
            Self::Vary {
                seed,
                octave,
                accent,
                slide,
                gate,
            } => vary(cells, seed, [*octave, *accent, *slide, *gate])?,
            Self::Rotate { steps } => cells.rotate_right(steps.rem_euclid(16) as usize),
            Self::Reverse {} => reverse(cells)?,
            Self::Accents { pulses, offset } => distribute_accents(cells, *pulses, *offset)?,
            Self::Transpose { semitones } => {
                for cell in cells {
                    if let Step::Note { pitch, .. } = cell {
                        *pitch = pitch.saturating_add_signed(*semitones);
                    }
                }
            }
            Self::Invert { pivot } => {
                if !(12..=96).contains(pivot) {
                    return Err(Error::Range("inversion pivot (MIDI 12–96)"));
                }
                for cell in cells {
                    if let Step::Note { pitch, .. } = cell {
                        // The common score validator rejects any out-of-range result.
                        *pitch = (2 * *pivot).saturating_sub(*pitch);
                    }
                }
            }
            Self::Mutate { seed, amount } => {
                if *amount > 100 {
                    return Err(Error::Range("amount (0–100)"));
                }
                for cell in cells {
                    if let Step::Note {
                        pitch,
                        accent,
                        gate,
                        slide,
                    } = cell
                    {
                        let r = splitmix64(seed);
                        if r % 100 < u64::from(*amount) {
                            match (r >> 32) % 3 {
                                0 => *accent = !*accent,
                                1 if !*slide => *gate = if *gate >= 7 { 4 } else { 9 },
                                _ => {
                                    *pitch = if *pitch > 84 || (*pitch >= 24 && r >> 63 == 1) {
                                        *pitch - 12
                                    } else {
                                        *pitch + 12
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        Ok(())
    }
}

/// Reverse note spans, keeping ties after their attack. A slide is an edge:
/// A -> B becomes B -> A. The final outgoing edge stays at the bar boundary.
fn reverse(cells: &mut [Step; 16]) -> Result<(), Error> {
    let original = *cells;
    let last = original.iter().rfind(|s| !matches!(s, Step::Tie));
    let mut incoming = matches!(last, Some(Step::Note { slide: true, .. }));
    let mut end = cells.len();
    for span in original.chunk_by(|_, next| matches!(next, Step::Tie)) {
        let start = end - span.len();
        cells[start..end].copy_from_slice(span);
        match &mut cells[start] {
            Step::Note { slide, .. } => std::mem::swap(slide, &mut incoming),
            Step::Rest if incoming => {
                return Err(Error::Range(
                    "reverse would put an outgoing slide on a rest",
                ));
            }
            _ => {}
        }
        end = start;
    }
    Ok(())
}

/// Space pulses across note onsets only. A positive offset delays the first pulse.
fn distribute_accents(cells: &mut [Step; 16], pulses: u8, offset: i32) -> Result<(), Error> {
    let count = cells
        .iter()
        .filter(|s| matches!(s, Step::Note { .. }))
        .count() as i32;
    let pulses = i32::from(pulses);
    if pulses > count {
        return Err(Error::Range("more accent pulses than notes"));
    }
    if count == 0 {
        return Ok(());
    }
    let mut index = -offset.rem_euclid(count);
    for cell in cells {
        if let Step::Note { accent, .. } = cell {
            *accent = (index * pulses).rem_euclid(count) < pulses;
            index += 1;
        }
    }
    Ok(())
}

/// Rank eligible edits independently for each lane. Draw for every cell so
/// turning a different control cannot reshuffle the choices at this seed.
fn vary(cells: &mut [Step; 16], seed: &mut u64, amounts: [u8; 4]) -> Result<(), Error> {
    if amounts.iter().any(|&amount| amount > 100) {
        return Err(Error::Range("variation amounts (0–100)"));
    }
    let original = *cells;
    let first = original.iter().position(|s| matches!(s, Step::Note { .. }));
    let mut rank = || std::array::from_fn::<_, 16, _>(|_| splitmix64(seed));
    let octaves = rank();
    let accents = rank();
    let slides = rank();
    let gates = rank();

    // Protect the first attack and nominate at most one octave shift per beat.
    let mut pitches = Vec::new();
    let mut attacks = Vec::new();
    let mut links = Vec::new();
    for beat in 0..4 {
        let mut group = Vec::new();
        for i in beat * 4..beat * 4 + 4 {
            let Step::Note { pitch, .. } = original[i] else {
                continue;
            };
            attacks.push(i);
            if first != Some(i) && (12..=84).contains(&pitch) {
                group.push(i);
            }
            // Keep the relationship to the following bar intact. A tie
            // extends this note, so inspect the next non-tie cell.
            let next = original[i + 1..].iter().find(|s| !matches!(s, Step::Tie));
            if matches!(next, Some(Step::Note { .. })) {
                links.push(i);
            }
        }
        if let Some(index) = group.into_iter().min_by_key(|&i| octaves[i]) {
            pitches.push(index);
        }
    }

    fn choose(mut indices: Vec<usize>, rank: &[u64; 16], percent: u8) -> Vec<usize> {
        indices.sort_unstable_by_key(|&i| rank[i]);
        let count = (indices.len() * usize::from(percent) + 50) / 100;
        indices.truncate(if percent == 0 { 0 } else { count.max(1) });
        indices
    }
    for i in choose(pitches, &octaves, amounts[0]) {
        if let Step::Note { pitch, .. } = &mut cells[i] {
            *pitch = if *pitch > 60 || (*pitch >= 36 && octaves[i] & 1 == 1) {
                *pitch - 12
            } else {
                *pitch + 12
            };
        }
    }
    for i in choose(links, &slides, amounts[2]) {
        if let Step::Note { slide, .. } = &mut cells[i] {
            *slide = !*slide;
        }
    }
    // Only an actually closing gate can change duration.
    let releases = attacks
        .iter()
        .copied()
        .filter(|&i| matches!(cells[i], Step::Note { slide: false, .. }))
        .collect();
    for i in choose(releases, &gates, amounts[3]) {
        if let Step::Note { gate, .. } = &mut cells[i] {
            *gate = if *gate < 7 { 9 } else { 4 };
        }
    }
    for i in choose(attacks, &accents, amounts[1]) {
        if let Step::Note { accent, .. } = &mut cells[i] {
            *accent = !*accent;
        }
    }
    Ok(())
}

// Fixed SplitMix64 stream, one draw per note, independent of OS or crate versions.
fn splitmix64(state: &mut u64) -> u64 {
    *state = state.wrapping_add(0x9e3779b97f4a7c15);
    let mut x = *state;
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d049bb133111eb);
    x ^ (x >> 31)
}
