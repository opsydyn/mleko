//! Named spans and portable downbeat automation. All edits happen offline.
use super::{Bar, Error, Score};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Section {
    pub name: String,
    pub first: usize,
    pub last: usize,
}

type Point = [Option<f64>; 5];

/// Chronological points in the same units and order as the five voice knobs.
/// A missing lane is left untouched for the entire phrase.
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Phrase {
    format: String,
    points: Vec<Point>,
}

impl Phrase {
    const FORMAT: &'static str = "acid-pal/automation-phrase/1";

    pub fn parse(json: &str) -> Result<Self, Error> {
        if json.len() > 128 * 1024 {
            return Err(Error::Range("phrase size (128 KiB maximum)"));
        }
        let phrase: Self = serde_json::from_str(json)?;
        phrase.validate()?;
        Ok(phrase)
    }

    fn validate(&self) -> Result<(), Error> {
        if self.format != Self::FORMAT || !(1..=256).contains(&self.points.len()) {
            return Err(Error::Range("phrase format or length (1–256 bars)"));
        }
        let mask = self.points[0].map(|v| v.is_some());
        if !mask.contains(&true) {
            return Err(Error::Range("empty phrase"));
        }
        for point in &self.points {
            if point.map(|v| v.is_some()) != mask {
                return Err(Error::Range("inconsistent phrase lanes"));
            }
            for (lane, &value) in point.iter().enumerate() {
                crate::control::validated(lane, value, 48000)?;
                if matches!(lane, 0 | 3) && value.is_some_and(|v| v.fract() != 0.) {
                    return Err(Error::Range("phrase cutoff and decay must use whole units"));
                }
            }
        }
        Ok(())
    }

    pub fn json(&self) -> Result<String, Error> {
        self.validate()?;
        Ok(serde_json::to_string_pretty(self)?)
    }
}

impl Bar {
    pub(super) fn overlay(&mut self, values: &Point, default_decay: u16) {
        if let Some(hz) = values[0] {
            self.cutoff_hz = hz.round() as u16;
        }
        if let Some(ms) = values[3] {
            let ms = ms.round() as u16;
            self.decay_ms = (ms != default_decay).then_some(ms);
        }
        self.resonance = values[1].unwrap_or(self.resonance);
        self.env_mod = values[2].unwrap_or(self.env_mod);
        self.accent = values[4].unwrap_or(self.accent);
    }
}

impl Score {
    pub fn sections(&self) -> &[Section] {
        &self.0.sections
    }

    pub(super) fn validate_sections(&self) -> Result<(), Error> {
        let mut end = 0;
        for s in self.sections() {
            if s.first <= end || s.last < s.first || s.last > self.bars() {
                return Err(Error::Range("section bounds, overlap or order"));
            }
            if s.name.is_empty()
                || s.name.trim() != s.name
                || s.name.chars().count() > 24
                || !s
                    .name
                    .chars()
                    .all(|c| c.is_alphanumeric() || " -_".contains(c))
            {
                return Err(Error::Range(
                    "section name (1–24 letters, numbers, spaces, - or _)",
                ));
            }
            end = s.last;
        }
        Ok(())
    }

    pub(super) fn sections_in(
        &self,
        first: usize,
        last: usize,
        offset: usize,
    ) -> impl Iterator<Item = Section> {
        self.sections()
            .iter()
            .filter(move |s| s.last >= first && s.first <= last)
            .map(move |s| Section {
                first: s.first.max(first) - first + 1 + offset,
                last: s.last.min(last) - first + 1 + offset,
                name: s.name.clone(),
            })
    }

    pub(super) fn timeline(&self) -> Vec<Bar> {
        (0..self.bars())
            .map(|i| self.point(i, self.pattern_index(i) + 1))
            .collect()
    }

    /// Create or rename an exact selection. None removes the label only.
    pub fn label(
        &self,
        expected: u64,
        first: usize,
        last: usize,
        name: Option<&str>,
    ) -> Result<Self, Error> {
        self.revise_document(expected, |d| {
            let index = d.sections.partition_point(|s| s.first < first);
            let exact = d
                .sections
                .get(index)
                .is_some_and(|s| s.first == first && s.last == last);
            if exact {
                d.sections.remove(index);
            } else if name.is_none() {
                return Err(Error::Range("select a section to unmark"));
            }
            if let Some(name) = name {
                d.sections.insert(
                    index,
                    Section {
                        first,
                        last,
                        name: name.into(),
                    },
                );
            }
            Ok(())
        })
    }

    /// Exchange consecutive labels and their complete bar records. Unlabelled
    /// material between them stays in between, retaining its original order.
    pub fn move_section(&self, expected: u64, first: usize, later: bool) -> Result<Self, Error> {
        self.revise_document(expected, |d| {
            let at = d
                .sections
                .iter()
                .position(|s| s.first == first)
                .ok_or(Error::Range("select a section"))?;
            let left = at
                .checked_sub(usize::from(!later))
                .filter(|&i| i + 1 < d.sections.len())
                .ok_or(Error::Range("section has no neighbour in that direction"))?;
            let a = &d.sections[left];
            let b = &d.sections[left + 1];
            let mut bars = self.timeline();
            let from = a.first - 1;
            let gap = b.first - a.last - 1;
            // [left, gap, right] -> [right, left, gap] -> [right, gap, left].
            let right_len = b.last - b.first + 1;
            bars[from..b.last].rotate_right(right_len);
            bars[from + right_len..b.last].rotate_right(gap);
            let earlier = Section {
                name: b.name.clone(),
                first: a.first,
                last: from + right_len,
            };
            let later = Section {
                name: a.name.clone(),
                first: earlier.last + gap + 1,
                last: b.last,
            };
            d.sections[left] = earlier;
            d.sections[left + 1] = later;
            d.performance = Some(bars);
            Ok(())
        })
    }

    /// Copy the complete section immediately after itself, retaining the bank.
    pub fn duplicate_section(&self, expected: u64, first: usize) -> Result<Self, Error> {
        self.revise_document(expected, |d| {
            let index = d
                .sections
                .iter()
                .position(|s| s.first == first)
                .ok_or(Error::Range("select a section to duplicate"))?;
            let mut copy = d.sections[index].clone();
            let n = copy.last - first + 1;
            if self.bars() + n > 256 {
                return Err(Error::Range("chain length (1–256)"));
            }
            let mut bars = self.timeline();
            let insert = bars[first - 1..copy.last].to_vec();
            bars.splice(copy.last..copy.last, insert);
            for s in d.sections[index + 1..].iter_mut().chain([&mut copy]) {
                s.first += n;
                s.last += n;
            }
            d.sections.insert(index + 1, copy);
            d.performance = Some(bars);
            Ok(())
        })
    }

    /// Some inserts a pattern after the selected bar with its panel settings.
    /// None removes that bar. Later automation and boundaries follow their bars.
    pub fn splice_bar(
        &self,
        expected: u64,
        bar: usize,
        insert: Option<usize>,
    ) -> Result<Self, Error> {
        self.revise_document(expected, |d| {
            if !(1..=self.bars()).contains(&bar) {
                return Err(Error::Range("bar number"));
            }
            let mut bars = self.timeline();
            if let Some(pattern) = insert {
                bars.insert(bar, self.point(bar - 1, pattern));
                for s in &mut d.sections {
                    s.first += usize::from(s.first > bar);
                    s.last += usize::from(s.last >= bar);
                }
            } else {
                bars.remove(bar - 1);
                d.sections.retain(|s| s.first != bar || s.last != bar);
                for s in &mut d.sections {
                    s.first -= usize::from(s.first > bar);
                    s.last -= usize::from(s.last >= bar);
                }
            }
            d.performance = Some(bars);
            Ok(())
        })
    }

    /// Capture one zero-based lane or all five. No pattern or revision data travels.
    pub fn phrase(&self, first: usize, last: usize, lane: Option<usize>) -> Result<Phrase, Error> {
        if first == 0 || last < first || last > self.bars() || lane.is_some_and(|i| i >= 5) {
            return Err(Error::Range("phrase bars or lane"));
        }
        let points = (first - 1..last)
            .map(|i| {
                let p = self.panel(i);
                let values = [
                    p.cutoff_hz.into(),
                    p.resonance,
                    p.env_mod,
                    p.decay_ms.into(),
                    p.accent,
                ];
                std::array::from_fn(|j| lane.is_none_or(|k| k == j).then_some(values[j]))
            })
            .collect();
        Ok(Phrase {
            format: Phrase::FORMAT.into(),
            points,
        })
    }

    /// Repeat from the first point and truncate only at the destination boundary.
    pub fn paste(
        &self,
        expected: u64,
        first: usize,
        last: usize,
        phrase: &Phrase,
    ) -> Result<Self, Error> {
        self.revise_document(expected, |d| {
            if first == 0 || last < first || last > self.bars() {
                return Err(Error::Range("phrase destination"));
            }
            phrase.validate()?;
            let mut bars = self.timeline();
            for (bar, point) in bars[first - 1..last]
                .iter_mut()
                .zip(phrase.points.iter().cycle())
            {
                bar.overlay(point, d.patch.decay_ms);
            }
            d.performance = Some(bars);
            Ok(())
        })
    }
}
