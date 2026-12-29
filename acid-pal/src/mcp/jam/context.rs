//! A compact score excerpt and a page of real events, never the whole project or a take.
use crate::Result;
use acid_pal::{
    history::{Action, History},
    score::{Score, Step},
};
use serde_json::{Value, json};

fn symbol(step: Step) -> String {
    match step {
        Step::Rest => ".".into(),
        Step::Tie => "~".into(),
        Step::Note {
            pitch,
            gate,
            accent,
            slide,
        } => format!(
            "{pitch}/{gate}{}{}",
            if accent { "!" } else { "" },
            if slide { ">" } else { "" }
        ),
    }
}

pub(super) fn span(score: &Score, first: usize, last: usize) -> Result<()> {
    if first == 0 || first > last || last > score.bars() || last - first >= 8 {
        return Err(
            "select 1–8 consecutive bars within the song, starting at bar 1 or later".into(),
        );
    }
    Ok(())
}

pub(super) fn phrase(score: &Score, first: usize, last: usize) -> Result<Value> {
    span(score, first, last)?;
    let order = score.order();
    let steps = |i: usize| score.patterns()[order[i] - 1].steps;
    let points = serde_json::to_value(score.phrase(first, last, None)?)?;
    let bars = (first..=last)
        .map(|bar| {
            let i = bar - 1;
            let section = score
                .sections()
                .iter()
                .find(|s| s.first <= bar && s.last >= bar);
            json!({"bar":bar,"pattern":order[i],"section":section.map(|s| &s.name),
            "steps":steps(i).map(symbol).join(" "),"dials":points["points"][bar-first]})
        })
        .collect::<Vec<_>>();
    let prev = if first == 1 {
        score.bars() - 1
    } else {
        first - 2
    };
    let next = last % score.bars();
    Ok(json!({
        "bpm":score.bpm(),"swing":score.swing(),"wave":score.wave(),"song_bars":score.bars(),
        "revision":score.revision().to_string(),"free_slots":64-score.patterns().len(),
        "notation":"16 steps per bar. MIDI pitch/gate in twelfths, ! accent, > slide, ~ tie, . rest. Indices start at 1.",
        "dials":["cutoff_hz","resonance","env_mod","decay_ms","accent"],
        "previous":{"bar":prev+1,"steps":steps(prev).map(symbol).join(" ")},
        "bars":bars,"next":{"bar":next+1,"step_1":symbol(steps(next)[0])}
    }))
}

pub(super) fn excerpt(h: &History, first: usize, last: usize, at: Option<String>) -> Result<Value> {
    let name = at.as_deref().unwrap_or(h.head());
    let id = h.checkpoints().get(name).map_or(name, String::as_str);
    let (source, score) = if let Ok(s) = h.score(id) {
        (
            if id == h.head() { "current" } else { "version" },
            s.clone(),
        )
    } else {
        ("proposal", h.candidate(id)?)
    };
    Ok(
        json!({"view":source,"id":id,"sections":score.sections(),"order":score.order(),"phrase":phrase(&score,first,last)?}),
    )
}

/// Check both edges, including unselected gaps and the song wrap.
pub(super) fn transitions(
    score: &Score,
    scenes: &[acid_pal::score::proposal::Scene],
) -> Result<Value> {
    let mut joins = vec![];
    let order = score.order();
    let edges = scenes
        .iter()
        .flat_map(|s| [s.first - 1, s.last % score.bars()])
        .collect::<std::collections::BTreeSet<_>>();
    for next in edges {
        let prev = (next + score.bars() - 1) % score.bars();
        let from = score.patterns()[order[prev] - 1].steps[15];
        let to = score.patterns()[order[next] - 1].steps[0];
        let point = |i: usize| -> Result<Value> {
            Ok(serde_json::to_value(score.phrase(i + 1, i + 1, None)?)?["points"][0].clone())
        };
        joins.push(
            json!({"from":prev+1,"to":next+1,"last_step":symbol(from),"downbeat":symbol(to),
            "outgoing_dials":point(prev)?,"incoming_dials":point(next)?}),
        );
    }
    Ok(json!(joins))
}

fn plan(h: &History, id: &str) -> Result<Value> {
    let (stage, review) = h.proposal(id)?;
    let state = match h.decision(id).map(|r| &r.request.action) {
        Some(Action::Accept { .. }) => "accepted",
        Some(_) => "rejected",
        None if h.head() == stage.request.expected => "pending",
        None => "stale",
    };
    let mut info = json!({"id":id,"operation_id":review.operation_id(),"agent":review.actor(),"state":state,
        "base":stage.request.expected,"note":review.note(),"audition_recorded":h.render_for(id).is_some()});
    use acid_pal::score::proposal::{Change, PlanRecipe};
    if let PlanRecipe::Song(recipe) = review.recipe() {
        if let Change::Arrange { scenes, .. } | Change::Splice { scenes, .. } = &recipe.change {
            info["scenes"] = json!(
                scenes
                    .iter()
                    .map(|s| json!({"first":s.first,"last":s.last,"role":s.role}))
                    .collect::<Vec<_>>()
            );
        }
        if let Change::Splice { sources, .. } = &recipe.change {
            info["sources"] = json!(sources);
        }
    }
    Ok(info)
}

pub(super) fn journal(h: &History, before: Option<usize>) -> Result<Value> {
    let n = h.records().len();
    let end = before
        .unwrap_or(n + 1)
        .checked_sub(1)
        .filter(|i| *i <= n)
        .ok_or("invalid history cursor")?;
    let start = end.saturating_sub(8);
    let mut entries = vec![];
    for i in (start..end).rev() {
        let r = &h.records()[i];
        let event = match &r.request.action {
            Action::Checkpoint { name } => json!({"kind":"checkpoint","name":name}),
            Action::Restore { target } => json!({"kind":"restore","target":target}),
            Action::Promote { first, last } => json!({"kind":"promote","first":first,"last":last}),
            Action::Capture { .. } => json!({"kind":"capture"}),
            Action::Moment { first, last, .. } => {
                json!({"kind":"moment","first":first,"last":last})
            }
            Action::Preference {
                a, b, preferred, ..
            } => json!({"kind":"preference","a":a,"b":b,"preferred":preferred}),
            Action::Edit { edit } => {
                json!({"kind":"edit","edit":serde_json::to_value(edit)?["op"]})
            }
            Action::Stage { .. } => json!({"kind":"proposal","plan":plan(h,&r.id)?}),
            Action::Accept { proposal } => json!({"kind":"accept","plan":plan(h,proposal)?}),
            Action::Reject { proposal } => json!({"kind":"reject","plan":plan(h,proposal)?}),
            Action::Audition { proposal, .. } => json!({"kind":"audition","proposal":proposal}),
        };
        entries.push(json!({"number":i+1,"id":r.id,"actor":r.request.actor,"parent":r.request.expected,"event":event}));
    }
    Ok(
        json!({"initial":h.initial(),"total":n,"entries":entries,"next_before":(start>0).then_some(start+1)}),
    )
}

/// Inspect the written music without claiming a listening verdict.
pub(super) fn evaluate(score: &Score) -> Result<Value> {
    let order = score.order();
    let mut previous = None;
    let (mut run, mut longest, mut end) = (0, 0, 0);
    let (mut attacks, mut accents, mut slides, mut offbeat) = (0, 0, 0, 0);
    let mut density = vec![];
    let mut shapes = Vec::new();
    for (i, slot) in order.iter().enumerate() {
        let steps = &score.patterns()[slot - 1].steps;
        if !shapes.contains(&steps) {
            shapes.push(steps)
        }
        run = if previous == Some(steps) { run + 1 } else { 1 };
        if run > longest {
            longest = run;
            end = i + 1
        }
        previous = Some(steps);
        let before = attacks;
        for (index, step) in steps.iter().enumerate() {
            if let Step::Note { accent, slide, .. } = step {
                attacks += 1;
                accents += usize::from(*accent);
                slides += usize::from(*slide);
                offbeat += usize::from(index % 4 != 0);
            }
        }
        density.push(attacks - before);
    }
    let mut low = f64::INFINITY;
    let mut high = 0.0_f64;
    for bar in 0..order.len() {
        let cutoff = f64::from(score.cutoff_at(bar));
        low = low.min(cutoff);
        high = high.max(cutoff);
    }
    let mut checks = vec![];
    if longest >= 8 {
        checks.push(format!(
            "Check the repeated figure at bars {}–{end} before adding a pickup.",
            end + 1 - longest
        ));
    }
    if offbeat == 0 {
        checks.push("Try an offbeat answer against the pulse.".into())
    }
    if slides == 0 || accents == 0 {
        checks.push("Check a slide into an accented landing.".into())
    }
    if high < low * 1.5 && density.iter().min() == density.iter().max() {
        checks.push("Try a quieter, sparser break.".into())
    }
    if score.sections().len() < 2 && order.len() >= 16 {
        checks.push("Mark the break and return for rehearsal.".into())
    }
    Ok(
        json!({"bars":order.len(),"distinct_figures":shapes.len(),"longest_run":longest,"run_end":end,
        "groove":{"swing":score.swing(),"attacks_off_quarter":offbeat},
        "articulation":{"attacks":attacks,"accented":accents,"slides":slides},
        "written_contrast":{"cutoff_hz":[low,high],"attacks_per_bar":[density.iter().min(),density.iter().max()]},
        "sections":score.sections(),"listening_checks":checks}),
    )
}
