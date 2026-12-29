//! Evidence from played notes only. No votes, unrelated takes or future bars.
use super::{Cell, Recall, Step};
use acid_pal::{score::Score, studio::chain::activity};
use serde_json::json;
use std::collections::BTreeMap;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Hook {
    pitches: [u8; 3],
    offsets: [usize; 3],
}

struct Trace {
    bars: Vec<usize>,
    start: usize,
    notes: [Step; 3],
}

pub(super) fn read(played: &Score, base: &Score, call: usize, first: usize, last: usize) -> Recall {
    let order = played.order();
    let row = |i: usize| &played.patterns()[order[i] - 1].steps;
    let start = call.saturating_sub(64);
    let mut hooks = BTreeMap::<Hook, Trace>::new();
    for i in start..call {
        let steps = row(i);
        let attacks = steps
            .iter()
            .enumerate()
            .filter_map(|(j, s)| match s {
                Step::Note { pitch, .. } => Some((j, *pitch)),
                _ => None,
            })
            .collect::<Vec<_>>();
        for triple in attacks.windows(3) {
            let [(a, x), (b, y), (c, z)] = triple else {
                continue;
            };
            if c - a > 4 || (x == y && y == z) {
                continue;
            }
            let hook = Hook {
                pitches: [*x, *y, *z],
                offsets: [0, b - a, c - a],
            };
            // Remember articulation from the first occurrence. Copy only
            // attacks, detaching the landing from any continuation.
            let trace = hooks.entry(hook).or_insert_with(|| Trace {
                bars: vec![],
                start: a + 1,
                notes: [steps[*a], steps[*b], steps[*c]],
            });
            if trace.bars.last() != Some(&(i + 1)) {
                trace.bars.push(i + 1)
            }
        }
    }
    let mut history = vec![];
    for i in (call % 4..call).step_by(4).filter(|i| *i >= start) {
        let weight = (i..i + 4).map(|j| activity(row(j))).sum::<usize>();
        history.push((i + 1, weight));
    }
    let relieved = history.len() >= 2
        && history[history.len() - 2].1 >= 88
        && history[history.len() - 1].1 < 88;
    let mut report = json!({"first":start+1,"through":call,"tension":history,
        "units":"[first bar, twice attacks plus accents and slides over four bars]",
        "space_after_peak":relieved});
    let mut edits = vec![];
    let mut note = String::new();
    let mut ranked = hooks
        .into_iter()
        .filter(|(_, t)| t.bars.len() >= 2 && t.bars.last().unwrap() + 4 <= call)
        .collect::<Vec<_>>();
    ranked.sort_by_key(|(_, t)| (std::cmp::Reverse(t.bars.len()), t.bars[0], t.start));
    let destination = base.order();
    report["eligible_figures"] = json!(ranked.len());
    // Keep the strongest leads inspectable even if the answer has no room.
    report["figures"] = json!(
        ranked
            .iter()
            .take(3)
            .map(|(hook, trace)| json!({
                "pitches":hook.pitches,"offsets":hook.offsets,"heard_in":trace.bars,
                "source_step":trace.start
            }))
            .collect::<Vec<_>>()
    );
    for (hook, trace) in ranked {
        let width = hook.offsets[2] + 1;
        let Some((bar, index)) = (first..=last).rev().find_map(|bar| {
            let steps = &base.patterns()[destination[bar - 1] - 1].steps;
            (1..=16 - width)
                .rev()
                .find(|&i| steps[i..i + width].iter().all(|s| *s == Step::Rest))
                .map(|i| (bar, i))
        }) else {
            continue;
        };
        for (j, mut value) in trace.notes.into_iter().enumerate() {
            if let Step::Note { slide, .. } = &mut value
                && (j == 2 || hook.offsets[j + 1] != hook.offsets[j] + 1)
            {
                *slide = false;
            }
            edits.push(Cell {
                bar,
                step: index + 1 + hook.offsets[j],
                value,
            });
        }
        note = format!(
            "Recall bar {} at bar {bar} after the break. Keep the original three attacks.",
            trace.bars[0]
        );
        report["callback"] = json!({"heard_in":trace.bars,"source_step":trace.start,
            "pitches":hook.pitches,"offsets":hook.offsets,"bar":bar,"step":index+1});
        break;
    }
    Recall {
        report,
        edits,
        note,
        relieved,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn score(order: &[usize]) -> Score {
        let base = Score::parse(include_str!(
            "../../../../compositions/ap-001/pressure-evolution.json"
        ))
        .unwrap();
        base.arrange(base.revision(), order).unwrap()
    }

    #[test]
    fn a_callback_needs_a_rest_and_uses_only_earlier_played_bars() {
        let mut order = vec![3; 8];
        order.extend([12; 8]);
        let a = score(&order);
        let r = read(&a, &a, 12, 13, 16);
        assert!(r.relieved);
        assert_eq!(r.edits.len(), 3);
        assert!(matches!(r.edits[2].value, Step::Note { slide: false, .. }));
        for cell in &r.edits {
            assert_eq!(a.patterns()[11].steps[cell.step - 1], Step::Rest);
        }
        order[12..].fill(3);
        let b = score(&order);
        assert_eq!(r.report, read(&b, &a, 12, 13, 16).report);
        assert!(read(&a, &b, 12, 13, 16).edits.is_empty());
        assert!(read(&a, &a, 8, 13, 16).edits.is_empty());
    }

    #[test]
    fn forget_old_bars_and_count_distinct_appearances() {
        let mut order = vec![12; 72];
        order[0..4].fill(3);
        order[10] = 3;
        let score = score(&order);
        let r = read(&score, &score, 68, 69, 72);
        assert_eq!(r.report["first"], 5);
        assert_eq!(r.report["tension"].as_array().unwrap().len(), 16);
        assert_eq!(r.report["eligible_figures"], 0);
    }
}
