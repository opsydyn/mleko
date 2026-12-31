//! Develop the current score into note-only replies outside the audio thread.
mod exchange;
#[cfg(feature = "arrangement")]
mod recall;

use super::{Cell, Change, Curve, History, Result, SongRecipe};
use acid_pal::score::Step;
use serde_json::{Value, json};

struct Recall {
    report: Value,
    edits: Vec<Cell>,
    note: String,
    relieved: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Motion {
    Neutral,
    Rise,
    Ease,
}

#[cfg(feature = "arrangement")]
fn read_motion(
    h: &History,
    call: usize,
    source: &[Step; 16],
    span: Option<(usize, usize)>,
) -> Result<(Motion, Value, Option<Recall>)> {
    let (session, take) = h.performance(h.head())?;
    let bars = take.complete_gestures()?;
    let end = bars
        .get(call - 1)
        .ok_or("respond_to requires a complete recorded call bar")?;
    let played = take.score();
    if played.patterns()[played.order()[call - 1] - 1].steps != *source {
        return Err("promote the recorded call before developing its notes".into());
    }
    let first = call.saturating_sub(2);
    let start = &bars[first];
    let mut votes = [0i8; 5];
    let mut released = [false; 5];
    // Compare endpoints only within a continuous hold. A release followed
    // by a new hold must never be interpreted as one continuous sweep.
    for i in 0..5 {
        released[i] = bars[first..call].iter().any(|b| b.releases[i] != 0);
        if released[i] {
            continue;
        }
        let (Some(a), Some(b)) = (start.held[i], end.exit[i]) else {
            continue;
        };
        let delta = match i {
            0 | 3 => (b / a).log2(),
            _ => b - a,
        };
        let threshold = [0.5, 0.08, 0.12, 0.5, 0.12][i];
        if delta.abs() >= threshold {
            votes[i] = if delta > 0. { 1 } else { -1 };
        }
    }
    let pressure = 3 * votes[0] + votes[1] + votes[2] + votes[3] + votes[4];
    let (motion, label) = if pressure >= 2 {
        (Motion::Rise, "rise")
    } else if pressure <= -2 {
        (Motion::Ease, "ease")
    } else {
        (Motion::Neutral, "neutral")
    };
    let evidence = json!({"session":session,"first":first+1,"last":call,
        "lanes":["cutoff_hz","resonance","env_mod","decay_ms","accent"],
        "start":start.held,"exit":end.exit,"released":released,"votes":votes,
        "pressure":pressure,"contour":label,
        "basis":"Recorded targets through the call, including any guidance. A release or missing endpoint casts no vote."});
    // Compare the last two complete phrases ending at the call. Never
    // include a later downbeat, even if the take has already ended.
    let mut evidence = evidence;
    if call >= 8 {
        let order = played.order();
        let activity = |first: usize| {
            order[first..first + 4]
                .iter()
                .map(|&slot| acid_pal::studio::chain::activity(&played.patterns()[slot - 1].steps))
                .sum::<usize>()
        };
        evidence["phrase_activity"] = json!([activity(call - 8), activity(call - 4)]);
    }
    let recall = span.map(|(first, last)| recall::read(played, h.current(), call, first, last));
    Ok((motion, evidence, recall))
}

fn attacks(bar: &[Step; 16]) -> usize {
    bar.iter()
        .filter(|s| matches!(s, Step::Note { .. }))
        .count()
}

fn note(pitch: u8, gate: u8, accent: bool, slide: bool) -> Step {
    Step::Note {
        pitch,
        gate,
        accent,
        slide,
    }
}

// Only remove a whole gesture. Ties belong to their attack, and a slide
// joins its destination to the same gesture, even across intervening ties.
fn tail(bar: &[Step; 16]) -> Option<std::ops::Range<usize>> {
    let mut start = None;
    let mut slide = false;
    let mut last = None;
    for (i, step) in bar.iter().enumerate() {
        if *step == Step::Tie {
            continue;
        }
        if !slide
            && let Some(from) = start.take()
            && from > 0
            && i - from <= 6
        {
            last = Some(from..i);
        }
        if let Step::Note { slide: onward, .. } = step {
            start.get_or_insert(i);
            slide = *onward;
        } else {
            slide = false;
        }
    }
    // Leave any gesture touching step 16 intact, including outgoing slides.
    last
}

pub(super) fn draft(
    h: &History,
    actor: &str,
    first: usize,
    last: usize,
    call: usize,
    performance: bool,
    memory: Option<Option<&str>>,
) -> Result<Value> {
    let base = h.current();
    if base.locked() || call == 0 || call >= first {
        return Err("respond_to needs an earlier bar on an unlocked current score".into());
    }
    let order = base.order();
    let steps = |bar: usize| &base.patterns()[order[bar - 1] - 1].steps;
    let source = steps(call);
    let (motion, evidence, recall): (Motion, Value, Option<Recall>) = if performance {
        #[cfg(feature = "arrangement")]
        {
            read_motion(h, call, source, memory.map(|_| (first, last)))?
        }
        #[cfg(not(feature = "arrangement"))]
        return Err("build with --features arrangement to inspect recordings".into());
    } else {
        (Motion::Neutral, Value::Null, None)
    };
    let rising = motion == Motion::Rise;
    let easing = motion == Motion::Ease;
    let pitches: Vec<_> = source
        .iter()
        .filter_map(|s| match s {
            Step::Note { pitch, .. } => Some(*pitch),
            _ => None,
        })
        .collect();
    let landing = *pitches.last().ok_or("choose a call bar with an attack")?;
    let pickup = pitches
        .iter()
        .rev()
        .copied()
        .find(|p| *p != landing)
        .unwrap_or(landing);
    let accents = source
        .iter()
        .filter(|s| matches!(s, Step::Note { accent: true, .. }))
        .count();
    let slides = source
        .iter()
        .filter(|s| matches!(s, Step::Note { slide: true, .. }))
        .count();
    let busy = pitches.len() >= 8 || accents + slides >= 5;
    let exchange = match memory {
        Some(reviewer) if call + 1 == first => exchange::Exchange::read(h, call, reviewer)?,
        _ => exchange::Exchange::default(),
    };
    let closing = [pickup, landing];
    let [pickup, landing] = exchange.motif.unwrap_or(closing);
    let developing = !exchange.turns.is_empty();
    let lift = exchange.returns % 2 == 1 && landing <= 84;
    let before: Vec<_> = (first..=last).map(|bar| attacks(steps(bar))).collect();
    let mut replies = vec![];
    let mut skipped = vec![];
    for (role, description) in [
        (
            "Echo",
            "Answer the call in a gap with a short pickup and accented landing.",
        ),
        (
            "Build",
            "Add approach slides and double the pickup where space opens in the second half.",
        ),
        (
            "Release",
            "Lift a complete late gesture out of the rhythm and let the opening breathe.",
        ),
    ]
    .into_iter()
    .chain(
        recall
            .as_ref()
            .filter(|r| r.relieved && !easing && !r.edits.is_empty() && exchange.additions < 2)
            .map(|r| ("Callback", r.note.as_str())),
    ) {
        let description = match (motion, role) {
            (Motion::Ease, "Echo") => "Answer the falling gesture with two short, unaccented taps.",
            (Motion::Ease, "Build") => {
                "Keep the pickup short and detached after the falling gesture."
            }
            (Motion::Ease, "Release") => {
                "Let the filter fall. Clear extra space in the late gestures and keep the opening."
            }
            (Motion::Rise, "Echo") => {
                "Carry the rise into a longer accented answer. Lift the final landing by an octave where possible."
            }
            (Motion::Rise, "Build") => {
                "Follow the rise with accented approaches, doubling into open space."
            }
            (Motion::Rise, "Release") => "Let alternate bars breathe between the rising gestures.",
            _ => description,
        };
        let description = match role {
            "Echo" if lift => "Recall the approved pair with an octave lift on the final answer.",
            "Echo" if exchange.motif.is_some() => {
                "Bring back the approved pair with the accent on the pickup."
            }
            "Build" if exchange.motif.is_some() => {
                "Develop the approved pair into accented approaches before the existing line."
            }
            _ => description,
        };
        let mut edits = match (&recall, role) {
            (Some(r), "Callback") => r.edits.clone(),
            _ => vec![],
        };
        for bar in first..=last {
            let row = steps(bar);
            let mut put = |i: usize, value| {
                edits.push(Cell {
                    bar,
                    step: i + 1,
                    value,
                })
            };
            match role {
                "Echo" if (last - bar).is_multiple_of(2) => {
                    // Place the answer late, alternating with an untouched bar.
                    if let Some(i) = (1..14).rev().find(|&i| row[i..i + 2] == [Step::Rest; 2]) {
                        let finish = if (rising || lift) && bar == last && landing <= 84 {
                            landing + 12
                        } else {
                            landing
                        };
                        put(
                            i,
                            note(
                                pickup,
                                if easing { 2 } else { 4 },
                                exchange.motif.is_some() && !lift,
                                !easing && pickup != finish,
                            ),
                        );
                        put(
                            i + 1,
                            note(
                                finish,
                                match motion {
                                    Motion::Ease => 3,
                                    Motion::Rise => 10,
                                    Motion::Neutral => 7,
                                },
                                !easing && (exchange.motif.is_none() || lift),
                                false,
                            ),
                        );
                    }
                }
                "Build" => {
                    if let Some(i) = (2..16)
                        .rev()
                        .find(|&i| row[i - 1] == Step::Rest && matches!(row[i], Step::Note { .. }))
                    {
                        let Step::Note { pitch, .. } = row[i] else {
                            unreachable!()
                        };
                        let approach = if pitch == pickup { landing } else { pickup };
                        put(
                            i - 1,
                            note(
                                approach,
                                if easing { 2 } else { 5 },
                                rising || exchange.motif.is_some(),
                                !easing && approach != pitch,
                            ),
                        );
                        if !easing
                            && (rising || 2 * (bar - first) >= last - first)
                            && i >= 3
                            && row[i - 2] == Step::Rest
                        {
                            put(i - 2, note(landing, 3, true, false));
                        }
                    }
                }
                "Release" if attacks(row) > 1 && (!rising || (last - bar).is_multiple_of(2)) => {
                    let mut rest = *row;
                    for _ in 0..if easing { 2 } else { 1 } {
                        let Some(range) = tail(&rest) else { break };
                        if edits.len() + range.len() > 16
                            || !rest[..range.start]
                                .iter()
                                .any(|s| matches!(s, Step::Note { .. }))
                        {
                            break;
                        }
                        for i in range {
                            rest[i] = Step::Rest;
                            edits.push(Cell {
                                bar,
                                step: i + 1,
                                value: Step::Rest,
                            });
                        }
                    }
                }
                _ => {}
            }
        }
        if edits.is_empty() {
            skipped.push(json!({"role":role,"reason":"no suitable space or removable gesture"}));
            continue;
        }
        if exchange.repeats(first, &edits) {
            skipped.push(
                json!({"role":role,"reason":"same relative edits as a recent approved phrase"}),
            );
            continue;
        }
        let slots = edits
            .iter()
            .map(|e| e.bar)
            .collect::<std::collections::BTreeSet<_>>()
            .len();
        if slots + base.patterns().len() > 64 {
            skipped.push(json!({"role":role,"reason":"insufficient pattern slots","needed":slots}));
            continue;
        }
        let tag = if developing {
            "-jam"
        } else if performance {
            "-take"
        } else {
            ""
        };
        let operation_id = format!("{role}{tag}-{call}-{first}-{last}-{}", &h.tip()[..8]);
        let target = [None; 5];
        let plan = json!({"operation_id":operation_id,"note":description,"edits":edits,"target":target,"curve":"smooth"});
        let review = base.propose_song(
            actor,
            SongRecipe {
                expected: base.revision(),
                operation_id,
                note: description.into(),
                change: Change::Phrase {
                    first,
                    last,
                    edits,
                    target,
                    curve: Curve::Smooth,
                },
            },
        )?;
        let candidate = review.preview(base, base.revision())?;
        let next = candidate.order();
        let after: Vec<_> = (first..=last)
            .map(|bar| attacks(&candidate.patterns()[next[bar - 1] - 1].steps))
            .collect();
        replies.push(json!({"role":role,"plan":plan,"attacks":after,"slots":slots}));
    }
    let (preferred, reason) = if exchange.additions >= 2 {
        (
            "Release",
            "Two consecutive answers added attacks. Make room for the motif to return.",
        )
    } else if exchange.additions == 1 {
        (
            "Build",
            "Develop the last increase in density with a pickup into the next phrase.",
        )
    } else if developing {
        (
            "Echo",
            "Return to the motif after the line opened up or held steady.",
        )
    } else if easing {
        (
            "Release",
            "Falling recorded pressure. Leave room for the opening gesture.",
        )
    } else if rising && busy {
        (
            "Echo",
            "The call already carries tension. Answer its rise without filling every bar.",
        )
    } else if rising {
        (
            "Build",
            "Rising recorded pressure with room for more pickups.",
        )
    } else if performance && busy {
        (
            "Release",
            "Dense or strongly articulated call. Leave space for its tail.",
        )
    } else if pitches.len() >= 8 {
        ("Release", "Dense call. Leave space for its tail.")
    } else if pitches.len() <= 3 {
        (
            "Build",
            "Sparse call. Add movement before existing attacks.",
        )
    } else {
        ("Echo", "Repeat the closing pitches in the gaps.")
    };
    let (preferred, reason) = if developing && !replies.iter().any(|r| r["role"] == preferred) {
        let alternative = replies
            .iter()
            .find(|r| r["role"] == "Echo")
            .or(replies.first());
        (
            alternative
                .and_then(|r| r["role"].as_str())
                .unwrap_or(preferred),
            "The preferred answer would repeat or does not fit. Try a different gesture.",
        )
    } else {
        (preferred, reason)
    };
    let recommendation = replies
        .iter()
        .find(|r| r["role"] == preferred)
        .map(|_| preferred);
    let mut result = json!({"first":first,"last":last,"call_bar":call,"call_attacks":pitches.len(),
        "closing_pitches":closing,"original_attacks":before,
        "recommended":recommendation,"reason":recommendation.map(|_| reason),
        "suggestions":replies,"skipped":skipped});
    if memory.is_some() {
        result["exchange"] = json!({"newest_first":exchange.turns,"motif":exchange.motif,
            "motif_occurrences":exchange.returns,"consecutive_additions":exchange.additions});
    }
    if performance {
        let activity = evidence["phrase_activity"].as_array();
        let busy_pair = activity.is_some_and(|a| a.iter().all(|x| x.as_u64().unwrap_or(0) >= 88));
        let callback = replies.iter().find(|x| x["role"] == "Callback");
        if let Some(r) = recall {
            result["jam_memory"] = r.report;
            result["jam_memory"]["offered"] = json!(callback.is_some());
        }
        let (role, why) = if easing {
            ("Release", "Follow the closing gesture and leave space.")
        } else if busy_pair || exchange.additions >= 2 {
            (
                "Release",
                "Resolve sustained activity before adding another pickup.",
            )
        } else if callback.is_some() {
            (
                "Callback",
                "The last four bars opened up after a dense phrase. Bring back an earlier figure once.",
            )
        } else if rising && !busy {
            ("Build", "Carry the rising gesture into the next phrase.")
        } else {
            (preferred, reason)
        };
        let choice = replies.iter().find(|x| x["role"] == role);
        result["live_direction"] = json!({"role":role,"reason":why,
            "plan":choice.map(|x|&x["plan"]),"wait":choice.is_none()});
        result["motion"] = evidence;
        result["call_accents"] = json!(accents);
        result["call_slides"] = json!(slides);
    }
    Ok(result)
}
