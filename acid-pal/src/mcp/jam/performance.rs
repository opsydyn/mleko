//! Offline, bounded evidence for a musician. Never infer a vote from a gesture.
use super::{Change, History, Result, SongRecipe, context};
use acid_pal::score::{
    Curve, Score, Step,
    proposal::{Cell, Role, Scene},
};
use serde_json::{Value, json};
use std::cmp::Reverse;

fn line(s: &Score) -> Vec<&[Step; 16]> {
    s.order()
        .into_iter()
        .map(|n| &s.patterns()[n - 1].steps)
        .collect()
}

// Use the same score validator as rehearsal. Discard invalid seams, no-ops
// and over-capacity drafts before offering anything to the client.
fn drafts(base: &Score, actor: &str, first: usize, last: usize, key: &str) -> Result<Vec<Value>> {
    let mut plans = vec![];
    let mut offer = |label: &str, note: &str, change: Change| -> Result<bool> {
        let operation_id = format!("{label}-{key}-{first}-{last}");
        let recipe = SongRecipe {
            expected: base.revision(),
            operation_id: operation_id.clone(),
            note: note.into(),
            change,
        };
        if base.propose_song(actor, recipe.clone()).is_ok() {
            let mut plan = serde_json::to_value(recipe.change)?;
            let obj = plan.as_object_mut().ok_or("invalid draft")?;
            for k in ["kind", "first", "last"] {
                obj.remove(k);
            }
            plan["operation_id"] = json!(operation_id);
            plan["note"] = json!(note);
            plans.push(json!({"first":first,"last":last,"plan":plan}));
            return Ok(true);
        }
        Ok(false)
    };
    let notes = line(base);
    // Keep pitch, gates and slides. Prefer a weak subdivision near the exit.
    let attacks = (first..=last).rev().flat_map(|bar| {
        notes[bar - 1]
            .iter()
            .enumerate()
            .rev()
            .filter_map(move |(i, &s)| match s {
                Step::Note {
                    pitch,
                    gate,
                    slide,
                    accent,
                } => Some(Cell {
                    bar,
                    step: i + 1,
                    value: Step::Note {
                        pitch,
                        gate,
                        slide,
                        accent: !accent,
                    },
                }),
                _ => None,
            })
    });
    if let Some(cell) = attacks
        .clone()
        .find(|c| (c.step - 1) % 4 != 0)
        .or_else(|| attacks.into_iter().next())
    {
        offer(
            "Pulse",
            &format!(
                "Flip the accent at bar {}, step {}. Keep the pitches and slide timing.",
                cell.bar, cell.step
            ),
            Change::Phrase {
                first,
                last,
                edits: vec![cell],
                target: [None; 5],
                curve: Curve::Smooth,
            },
        )?;
    }
    let length = last - first + 1;
    // Restate the exact motif after a stripped-back call. Keep written automation.
    if last + length <= base.bars() {
        let scene = |bar, role| Scene {
            entrance: None,
            first: bar,
            last: bar + length - 1,
            role,
            target: [None; 5],
            curve: Curve::Smooth,
        };
        let scenes = vec![scene(first, Role::Breakdown), scene(last + 1, Role::Return)];
        let mut arranged = false;
        if last + 3 * length <= base.bars()
            && notes[first - 1..last]
                .iter()
                .all(|s| matches!(s[0], Step::Note { .. }))
        {
            let mut four = vec![
                scenes[0].clone(),
                scene(last + 1, Role::Build),
                scene(last + 1 + length, Role::Drop),
                scene(last + 1 + 2 * length, Role::Return),
            ];
            four[1].target[0] = Some(1550.);
            four[2].target[4] = Some(0.88);
            arranged = offer(
                "Rise",
                "Thin the call, open the filter into a slide, punch the drop and return to the recorded notes.",
                Change::Arrange {
                    route: None,
                    first,
                    last,
                    motif: first,
                    length,
                    scenes: four,
                },
            )?;
        }
        if !arranged {
            offer(
                "Echo",
                "Strip the call to its opening attack and bring back the recorded motif in the next phrase.",
                Change::Arrange {
                    route: None,
                    first,
                    last,
                    motif: first,
                    length,
                    scenes,
                },
            )?;
        }
    }
    Ok(plans)
}

pub(super) fn inspect(
    h: &History,
    id: &str,
    first: usize,
    last: usize,
    actor: &str,
) -> Result<Value> {
    let (session, take) = h.performance(id)?;
    let gestures = take.complete_gestures()?;
    let played = line(take.score());
    let original = line(h.score(&session)?);
    let current = line(h.current());
    let width = last - first + 1;
    let mut windows = vec![];
    for (i, bars) in gestures.windows(width).enumerate() {
        let end = i + width;
        let mut attacks = 0;
        let mut accents = 0;
        let mut slides = 0;
        let mut changed = 0;
        let mut lanes = [false; 5];
        for j in i..end {
            for (step, old) in played[j].iter().zip(original[j]) {
                changed += usize::from(step != old);
                if let Step::Note { accent, slide, .. } = step {
                    attacks += 1;
                    accents += usize::from(*accent);
                    slides += usize::from(*slide);
                }
            }
        }
        if attacks == 0 {
            continue;
        }
        for bar in bars {
            for (lane, count) in lanes.iter_mut().zip(bar.moves) {
                *lane |= count > 0;
            }
        }
        let active = lanes.iter().filter(|x| **x).count();
        let rank = changed.min(4 * width) + accents.min(2 * width) + slides.min(2 * width) + active;
        windows.push((Reverse(rank),i,json!({"first":i+1,"last":end,"attacks":attacks,"accents":accents,"slides":slides,"changed_steps":changed,"active_lanes":lanes,"score":rank})));
    }
    windows.sort_by_key(|w| (w.0, w.1));
    let mut selected: Vec<usize> = vec![];
    let mut highlights = vec![];
    for (_, i, mut evidence) in windows {
        if selected.iter().any(|j| j.abs_diff(i) < width) {
            continue;
        }
        let end = i + width;
        let aligned = current.get(i..end) == Some(&played[i..end]);
        evidence["matches_current_notes"] = json!(aligned);
        if aligned && !h.current().locked() {
            evidence["suggestions"] =
                json!(drafts(h.current(), actor, i + 1, end, &h.tip()[..10])?);
        }
        selected.push(i);
        highlights.push(evidence);
        if selected.len() == 3 {
            break;
        }
    }
    let mut view = json!({"session":session,"rate":take.rate(),"wave":take.wave(),"complete_bars":gestures.len(),
        "ranking":"Changed steps (cap 4 per bar), accents and slides (cap 2 each per bar), plus distinct moved lanes. Caps apply across each window. Earliest wins ties. No listening judgement.",
        "highlights":highlights,"requested_complete":last<=gestures.len()});
    if last <= gestures.len() {
        let mut phrase = context::phrase(take.score(), first, last)?;
        // Neighbours outside the recorded interval might never have sounded.
        phrase.as_object_mut().unwrap().remove("previous");
        phrase.as_object_mut().unwrap().remove("next");
        phrase["wave"] = json!(take.wave());
        view["written_dials_and_played_notes"] = phrase;
        view["gestures"] = json!(&gestures[first - 1..last]);
    }
    Ok(view)
}
