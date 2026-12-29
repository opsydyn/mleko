//! Translate a producer's brief into an ordinary, reviewable arrangement.
use super::{Error, History, Result, repertoire::Repertoire};
use crate::score::{
    Curve, Step,
    proposal::{Change, Role, Scene, SongRecipe},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Direction {
    pub tension: u8,
    pub density: u8,
    pub aggression: u8,
    pub restraint: u8,
    pub motif: Option<usize>,
    pub length: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arc_bars: Option<usize>,
}

impl Direction {
    fn scene(self, first: usize, last: usize, role: Role, curve: Curve) -> Scene {
        let t = f64::from(self.tension) / 100.;
        let d = f64::from(self.density) / 100.;
        let a = f64::from(self.aggression) / 100.;
        let room = 1. - 0.65 * f64::from(self.restraint) / 100.;
        let values = match role {
            Role::Breakdown => [95. + 80. * room, 0.43 + 0.12 * t, 0.2, 540., 0.22],
            Role::Return => [
                140. + 400. * room,
                0.51 + 0.22 * t * room,
                0.32 + 0.28 * a * room,
                430. - 200. * d,
                0.3 + 0.4 * a * room,
            ],
            Role::Build => [
                260. + (380. + 2100. * t) * room,
                0.53 + 0.43 * t * room,
                0.35 + 0.55 * a * room,
                370. - 170. * d,
                0.35 + 0.52 * a * room,
            ],
            Role::Drop => [
                180. + (300. + 720. * a) * room,
                0.49 + 0.3 * t * room,
                0.4 + 0.57 * a * room,
                470. - 270. * d,
                0.42 + 0.56 * a * room,
            ],
        };
        let target = std::array::from_fn(|i| {
            let scale = if i == 0 || i == 3 { 1. } else { 1000. };
            Some((values[i] * scale).round() / scale)
        });
        Scene {
            entrance: None,
            first,
            last,
            role,
            curve,
            target,
        }
    }

    fn scenes(self, first: usize, last: usize) -> Vec<Scene> {
        let width = last - first + 1;
        let d = f64::from(self.density) / 100.;
        let mut scenes = vec![];
        // Split the opening and closing blocks on whole bars. Keep the
        // review window and the downbeat of the drop fixed across briefs.
        let sparse = 1 + ((1. - d) * (2 * width - 2) as f64).round() as usize;
        let intro = sparse.min(width);
        let gap = sparse - intro;
        let mut add = |start: usize, n: usize, role, curve| {
            if n > 0 {
                scenes.push(self.scene(start, start + n - 1, role, curve));
            }
        };
        add(first - width, intro, Role::Breakdown, Curve::EaseOut);
        add(
            first - width + intro,
            width - intro,
            Role::Return,
            Curve::Smooth,
        );
        add(first, width, Role::Build, Curve::EaseIn);
        add(last + 1, width, Role::Drop, Curve::EaseOut);
        add(last + width + 1, gap, Role::Breakdown, Curve::Smooth);
        add(
            last + width + 1 + gap,
            width - gap,
            Role::Return,
            Curve::Smooth,
        );
        scenes
    }

    // Reuse the short form targets. A second peak gets
    // the full brief. The first leaves room in both cutoff and articulation.
    fn long_form(self, start: usize, bars: usize) -> Vec<Scene> {
        let mut opening = self;
        opening.tension = self.tension / 2;
        opening.aggression = self.aggression / 2;
        opening.restraint = 50 + self.restraint / 2;
        use Role::*;
        let mut cursor = start;
        let mut scenes = Vec::with_capacity(8);
        let intro = if self.density < 50 { Breakdown } else { Return };
        for (index, role) in [intro, Build, Drop, Breakdown, Return, Build, Drop, Return]
            .into_iter()
            .enumerate()
        {
            let brief = if index < 3 { opening } else { self };
            let curve = match role {
                Breakdown | Drop => Curve::EaseOut,
                Build => Curve::EaseIn,
                Return => Curve::Smooth,
            };
            let first = cursor;
            cursor += bars / 8 + usize::from(index < bars % 8);
            scenes.push(brief.scene(first, cursor - 1, role, curve));
        }
        scenes
    }

    pub fn draft(
        self,
        h: &History,
        actor: &str,
        first: usize,
        last: usize,
        memory: Option<&Repertoire<'_>>,
    ) -> Result<Value> {
        let base = h.current();
        if base.locked() {
            return Err(crate::score::Error::Locked.into());
        }
        if [self.tension, self.density, self.aggression, self.restraint]
            .iter()
            .any(|&v| v > 100)
        {
            return Err(Error::Invalid("directions use integers from 0 to 100"));
        }
        if first == 0
            || last < first
            || (last == first && self.arc_bars.is_none())
            || last > base.bars()
            || last - first >= 8
        {
            return Err(Error::Invalid("choose a 2–8 bar build"));
        }
        let scenes = if let Some(bars) = self.arc_bars {
            if !(16..=64).contains(&bars) || first + bars - 1 > base.bars() {
                return Err(Error::Invalid(
                    "choose 16–64 bars that fit from first through the end of the arc",
                ));
            }
            self.long_form(first, bars)
        } else {
            let width = last - first + 1;
            if first <= width || last + 2 * width > base.bars() {
                return Err(Error::Invalid(
                    "leave one build length before and two after the selected bars",
                ));
            }
            self.scenes(first, last)
        };
        let start = scenes[0].first;
        let end = scenes.last().unwrap().last;
        let (first, last) = if self.arc_bars.is_some() {
            (scenes[5].first, scenes[5].last)
        } else {
            (first, last)
        };
        let width = last - first + 1;
        let length = self.length.unwrap_or(1);
        if !(1..=self.arc_bars.map_or(width, |n| n / 8)).contains(&length) {
            return Err(Error::Invalid(
                "motif length must fit the build and final return",
            ));
        }
        let playable = |bar: usize| {
            bar > 0
                && bar <= base.bars()
                && bar + length - 1 <= base.bars()
                && (bar - 1..bar - 1 + length)
                    .all(|i| matches!(base.pattern(i).steps[0], Step::Note { .. }))
        };
        let remembered = memory
            .into_iter()
            .flat_map(|m| &m.motifs)
            .filter(|m| m.accepted > m.rejected)
            .find_map(|m| {
                m.current_bars
                    .iter()
                    .copied()
                    .find(|&b| playable(b))
                    .map(|b| (b, m.source.decision))
            });
        let (motif, source) = match (self.motif, remembered) {
            (Some(b), _) if playable(b) => (b, None),
            (Some(_), _) => {
                return Err(Error::Invalid(
                    "every motif bar must start on a note and fit in the song",
                ));
            }
            (None, Some((bar, id))) => (bar, Some(id)),
            _ => (
                (first..=last + 1 - length)
                    .find(|&b| playable(b))
                    .ok_or(Error::Invalid(
                        "choose a motif with notes on every downbeat",
                    ))?,
                None,
            ),
        };

        let change = Change::Arrange {
            route: None,
            first,
            last,
            motif,
            length,
            scenes: scenes.clone(),
        };
        let prefix = match self.arc_bars {
            Some(n) => format!("Arc{n}"),
            None => "Arc".into(),
        };
        let operation_id = format!(
            "{prefix}-{}-{}-{}-{}-{}-{}-{}-{}-{}",
            first,
            last,
            motif,
            length,
            self.tension,
            self.density,
            self.aggression,
            self.restraint,
            &h.tip()[..8]
        );
        let note = format!(
            "Hear bar {motif} build to a slide at {last}, then return after the drop. T{} D{} A{} R{}",
            self.tension, self.density, self.aggression, self.restraint
        );
        let note = if self.arc_bars.is_some() {
            format!(
                "Bars {start}–{end}. Hear the break, slide at {last} and return of bar {motif}."
            )
        } else {
            note
        };
        let mut plan = json!({"operation_id":operation_id,"note":note,"motif":motif,"length":length,"scenes":scenes});
        if let Some(id) = source {
            h.inspiration(id, first, last, &change)?;
            plan["inspired_by"] = json!(id);
        }
        let review = base.propose_song(
            actor,
            SongRecipe {
                expected: base.revision(),
                operation_id,
                note,
                change,
            },
        )?;
        let candidate = review.preview(base, base.revision())?;

        let attacks: Vec<_> = (start - 1..end)
            .map(|i| {
                candidate
                    .pattern(i)
                    .steps
                    .iter()
                    .filter(|s| matches!(s, Step::Note { .. }))
                    .count()
            })
            .collect();
        Ok(
            json!({"brief":self,"span":[start,end],"attacks_per_bar":attacks,"first":first,"last":last,"plan":plan}),
        )
    }
}
