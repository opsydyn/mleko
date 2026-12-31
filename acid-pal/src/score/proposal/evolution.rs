//! A route is a deterministic interpretation of a source motif, scoped to
//! eight consecutive phrases. The audio thread only sees the resulting score.
use super::{Change, Personality, Role, Scene, arc, personality::pitch};
use crate::score::{Curve, Error, Panel, Score, Step};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Evolution {
    pub from: Personality,
    pub via: Personality,
    pub to: Personality,
    pub motif: usize,
    pub length: usize,
}

impl Evolution {
    pub fn validate(&self, base: &Score, first: usize, last: usize) -> Result<(), Error> {
        if base.locked() {
            return Err(Error::Locked);
        }
        if first == 0
            || first > last
            || last > base.bars()
            || !(3..=7).contains(&(last - first))
            || first - 1 + 8 * (last - first + 1) > base.bars()
        {
            return Err(Error::Range(
                "select 4–8 bars with room for eight scenes from the first bar",
            ));
        }
        if self.from == self.via || self.via == self.to {
            return Err(Error::Range("use different neighbouring personalities"));
        }
        if !(1..=2).contains(&self.length)
            || self.motif == 0
            || self.motif > base.bars()
            || self.motif - 1 + self.length > base.bars()
            || (0..self.length).any(|i| pitch(base.pattern(self.motif - 1 + i).steps[0]).is_none())
        {
            return Err(Error::Range(
                "choose a one or two bar motif with a note on every downbeat",
            ));
        }
        Ok(())
    }

    fn scenes(self, base: &Score, first: usize, last: usize) -> Result<Vec<Scene>, Error> {
        use Curve::{EaseOut, Smooth};
        use Role::*;
        self.validate(base, first, last)?;
        let width = last - first + 1;
        let a = self.from.profile();
        let b = self.via.profile();
        let c = self.to.profile();
        let mut entrance = base.panel(first - 1);
        // The fifth phrase brings back the exact hook in the space opened
        // by the breakdown. Its second half starts the climb to the final voice.
        let arc = [
            (Return, a.curve, a.target),
            (Build, b.curve, b.target),
            (Drop, EaseOut, self.via.release()),
            (Breakdown, EaseOut, [94., 0.56, 0.17, 640., 0.18]),
            (Return, Smooth, self.via.release()),
            (Build, c.curve, c.target),
            (Drop, Smooth, self.to.sustain()),
            (Return, Smooth, self.to.release()),
        ];
        Ok(arc
            .into_iter()
            .enumerate()
            .map(|(i, (role, curve, target))| {
                let scene = Scene {
                    first: first + i * width,
                    last: last + i * width,
                    role,
                    curve,
                    entrance: Some(entrance),
                    target: target.map(Some),
                };
                entrance = Panel {
                    cutoff_hz: target[0] as u16,
                    resonance: target[1],
                    env_mod: target[2],
                    decay_ms: target[3] as u16,
                    accent: target[4],
                };
                scene
            })
            .collect())
    }

    pub fn change(self, base: &Score, first: usize, last: usize) -> Result<Change, Error> {
        Ok(Change::Arrange {
            first,
            last,
            motif: self.motif,
            length: self.length,
            route: Some([self.from, self.via, self.to]),
            scenes: self.scenes(base, first, last)?,
        })
    }

    pub(super) fn apply(
        self,
        base: &Score,
        revision: u64,
        first: usize,
        last: usize,
        scenes: &[Scene],
    ) -> Result<Score, Error> {
        if scenes != self.scenes(base, first, last)? {
            return Err(Error::Range("scene map does not match personality route"));
        }
        let width = last - first + 1;
        arc::place(base, revision, (first, last), scenes, |scene, offset| {
            let index = (scene.first - first) / width;
            let slot = if index == 7 && offset >= width - self.length {
                offset - (width - self.length)
            } else {
                offset % self.length
            };
            let mut pattern = base.pattern(self.motif - 1 + slot).clone();
            let source = pattern.steps;
            let play = |style: Personality| style.voice(source, offset);
            pattern.steps = match index {
                0 | 4 if offset < self.length => source,
                0 => play(self.from),
                1 => handover(play(self.from), play(self.via), offset, width),
                2 | 4 => play(self.via),
                3 => breakdown(
                    play(self.via),
                    offset,
                    width,
                    base.pattern(self.motif - 1).steps[0],
                ),
                5 => handover(play(self.via), play(self.to), offset, width),
                6 => play(self.to),
                7 if offset >= width - self.length => source,
                7 => handover(play(self.to), source, offset, width - self.length + 1),
                _ => unreachable!("validated eight-scene map"),
            };
            Ok(pattern)
        })
    }
}

impl Personality {
    fn release(self) -> [f64; 5] {
        match self {
            Self::Hypnotic => [104., 0.68, 0.25, 478., 0.34],
            Self::Industrial => [280., 0.61, 0.58, 144., 0.71],
            Self::Psychedelic => [460., 0.82, 0.46, 456., 0.49],
            Self::PeakTime => [360., 0.77, 0.54, 239., 0.58],
        }
    }

    pub(crate) fn sustain(self) -> [f64; 5] {
        match self {
            Self::Hypnotic => [257., 0.86, 0.42, 425., 0.52],
            Self::Industrial => [1120., 0.84, 0.76, 108., 0.95],
            Self::Psychedelic => [1820., 0.88, 0.82, 354., 0.81],
            Self::PeakTime => [1210., 0.96, 0.78, 208., 1.],
        }
    }

    pub(crate) fn voice(self, mut row: [Step; 16], offset: usize) -> [Step; 16] {
        let root = pitch(row[0]).expect("validated motif downbeat");
        // The same four-bar gestures run on the live clock. Consume them in
        // place, always reading their pitches and slide destinations from source.
        let source = row;
        let mut left = match self {
            Self::Psychedelic => 2,
            Self::PeakTime if offset % 4 >= 2 => 4,
            _ => 3,
        };
        self.gestures(&source, root, offset % 4, 4, |(i, step)| {
            if left > 0 {
                row[i] = step;
                left -= 1;
            }
        });
        // Even a tightly tied motif with no room for pickups can articulate
        // the handover. Never detach the destination of an incoming slide.
        if let Step::Note { gate, accent, .. } = &mut row[0] {
            (*gate, *accent) = match self {
                Self::Hypnotic => (10, offset.is_multiple_of(4)),
                Self::Industrial => (2, true),
                Self::Psychedelic => (11, offset % 2 == 1),
                Self::PeakTime => (6, true),
            };
        }
        row
    }
}

// Bring the answering voice in from the tail of the bar. Move the dividing
// line toward beat one, cutting only where both phrasings can breathe.
pub(crate) fn handover(
    mut out: [Step; 16],
    incoming: [Step; 16],
    offset: usize,
    width: usize,
) -> [Step; 16] {
    let wanted = 16 - (16 * offset + (width - 1) / 2) / (width - 1);
    let safe = |row: &[Step; 16], i: usize| {
        i == 0
            || i == 16
            || (row[i] != Step::Tie
                && !matches!(
                    row[..i].iter().rev().find(|s| **s != Step::Tie),
                    Some(Step::Note { slide: true, .. })
                ))
    };
    let cut = (0usize..=16)
        .filter(|&i| safe(&out, i) && safe(&incoming, i))
        .min_by_key(|i| i.abs_diff(wanted))
        .unwrap_or(16);
    out[cut..].copy_from_slice(&incoming[cut..]);
    out
}

// Halve the sounding window over the first half. Leave a single echo and
// finally a breath before a short octave pickup slides into the recalled hook.
pub(crate) fn breakdown(
    mut row: [Step; 16],
    offset: usize,
    width: usize,
    return_step: Step,
) -> [Step; 16] {
    if offset + 1 == width {
        let root = pitch(return_step).expect("validated motif downbeat");
        row.fill(Step::Rest);
        row[15] = Step::Note {
            pitch: if root <= 84 { root + 12 } else { root - 12 },
            gate: 6,
            accent: false,
            slide: true,
        };
        return row;
    }
    let end = if offset == 0 {
        8
    } else if offset * 2 < width {
        4
    } else {
        1
    };
    row[end..].fill(Step::Rest);
    let mut tail = true;
    for cell in row[..end].iter_mut().rev() {
        if let Step::Note {
            accent,
            slide,
            gate,
            ..
        } = cell
        {
            *accent = false;
            if tail {
                *slide = false;
                *gate = 9;
                tail = false;
            }
        }
    }
    row
}

#[cfg(test)]
mod tests {
    use super::*;
    use Personality::*;
    const SOURCE: &str = include_str!("../../../compositions/ap-001/the-harmonica.json");

    #[test]
    fn all_routes_and_widths_restore_the_complete_hook_without_touching_neighbours() {
        let base = Score::parse(SOURCE).unwrap();
        let styles = [Hypnotic, Industrial, Psychedelic, PeakTime];
        for from in styles {
            for via in styles {
                for to in styles {
                    let route = Evolution {
                        from,
                        via,
                        to,
                        motif: 50,
                        length: 2,
                    };
                    if from == via || via == to {
                        assert!(route.change(&base, 49, 56).is_err());
                        continue;
                    }
                    for width in 4..=8 {
                        let change = route.change(&base, 49, 48 + width).unwrap();
                        let score = change.apply(&base, base.revision()).unwrap();
                        for i in [48, 48 + 4 * width, 48 + 8 * width - 2] {
                            for j in 0..2 {
                                assert_eq!(score.pattern(i + j).steps, base.pattern(49 + j).steps);
                            }
                        }
                        // The uninterrupted sweep must meet on all seven joins.
                        for i in 1..8 {
                            let start = 48 + i * width;
                            assert_eq!(score.panel(start - 1), score.panel(start));
                        }
                        for i in (0..48).chain(48 + width * 8..base.bars()) {
                            assert_eq!(base.pattern(i).steps, score.pattern(i).steps);
                            assert_eq!(base.panel(i), score.panel(i));
                        }
                        let pickup = score.pattern(47 + 4 * width).steps;
                        assert_eq!(&pickup[..15], &[Step::Rest; 15]);
                        assert!(matches!(pickup[15], Step::Note { slide: true, .. }));
                    }
                }
            }
        }
    }

    #[test]
    fn hybrid_bars_do_not_split_a_slide_or_tie() {
        let note = |pitch, slide| Step::Note {
            pitch,
            slide,
            gate: 7,
            accent: false,
        };
        let mut a = [note(36, false); 16];
        let mut b = [note(48, false); 16];
        a[7] = note(36, true);
        a[8] = Step::Tie;
        b[6] = Step::Tie;
        b[11] = note(48, true);
        let mut previous = 0;
        for offset in 0..8 {
            let row = handover(a, b, offset, 8);
            crate::score::validate_steps(&row, 0).unwrap();
            let incoming = row.iter().filter(|cell| pitch(**cell) == Some(48)).count();
            assert!(incoming >= previous);
            previous = incoming;
            if offset == 0 {
                assert_eq!(row, a)
            } else if offset == 7 {
                assert_eq!(row, b)
            } else {
                assert!(incoming > 0 && incoming < 15)
            }
        }
    }

    #[test]
    fn invalid_sources_and_modified_scene_maps_fail_before_application() {
        let base = Score::parse(SOURCE).unwrap();
        let mut brief = Evolution {
            from: PeakTime,
            via: Hypnotic,
            to: PeakTime,
            motif: 50,
            length: 1,
        };
        for (first, last) in [(0, 4), (2, 1), (1, 3), (1, 9), (130, 137), (usize::MAX, 0)] {
            assert!(brief.change(&base, first, last).is_err());
        }
        let mut change = brief.change(&base, 161, 164).unwrap();
        change.apply(&base, base.revision()).unwrap();
        let Change::Arrange { scenes, .. } = &mut change else {
            panic!()
        };
        scenes[3].role = Role::Drop;
        assert!(change.apply(&base, base.revision()).is_err());
        for (motif, length) in [(0, 1), (192, 2), (1, 3), (1, 0), (usize::MAX, 2)] {
            brief.motif = motif;
            brief.length = length;
            assert!(brief.change(&base, 1, 8).is_err());
        }
    }
}
