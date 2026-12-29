//! One bar-local phrase and its knob contour form a single musical decision.
use super::{Error, Score};
use crate::score::{Curve, Step};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::ops::RangeInclusive;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Cell {
    pub bar: usize,
    pub step: usize,
    pub value: Step,
}

#[derive(Debug, Clone, Serialize)]
pub struct BarChanges {
    pub bar: usize,
    pub from: usize,
    pub to: usize,
    pub steps: Vec<usize>,
}

impl BarChanges {
    pub(super) fn between(a: &Score, b: &Score, bar: usize) -> Self {
        let i = bar - 1;
        let steps = a
            .pattern(i)
            .steps
            .iter()
            .zip(b.pattern(i).steps.iter())
            .enumerate()
            .filter_map(|(j, (x, y))| (x != y).then_some(j + 1))
            .collect();
        Self {
            bar,
            from: a.pattern_index(i) + 1,
            to: b.pattern_index(i) + 1,
            steps,
        }
    }
}

pub(super) fn apply_phrase(
    base: &Score,
    revision: u64,
    bars: RangeInclusive<usize>,
    edits: &[Cell],
    target: [Option<f64>; 5],
    curve: Curve,
) -> Result<Score, Error> {
    let (&first, &last) = (bars.start(), bars.end());
    if last - first >= 8 || !(1..=16).contains(&edits.len()) {
        return Err(Error::Range(
            "phrase requires 1–8 bars and 1–16 step changes",
        ));
    }
    let mut copies = BTreeMap::new();
    for cell in edits {
        if !bars.contains(&cell.bar) || !(1..=16).contains(&cell.step) {
            return Err(Error::Range("step outside phrase"));
        }
        let source = base.pattern(cell.bar - 1);
        let copy = copies.entry(cell.bar).or_insert_with(|| source.clone());
        let index = cell.step - 1;
        if copy.steps[index] != source.steps[index] {
            return Err(Error::Range("duplicate step in phrase"));
        }
        if cell.value == source.steps[index] {
            return Err(Error::Range("unchanged step in phrase"));
        }
        copy.steps[index] = cell.value;
    }
    if base.patterns().len() + copies.len() > 64 {
        return Err(Error::Range("not enough free slots for phrase"));
    }
    // Apply all edits before checking ties, slide destinations and the loop seam.
    // Sorted bar order makes slot assignment independent of edit order.
    base.revise_document(revision, |doc| {
        let mut points = if target.iter().any(Option::is_some) {
            base.curve_points(first, last, target, curve)?
        } else {
            base.timeline()
        };
        for (bar, pattern) in copies {
            doc.patterns.push(pattern);
            points[bar - 1].pattern = doc.patterns.len();
        }
        doc.performance = Some(points);
        Ok(())
    })
}
