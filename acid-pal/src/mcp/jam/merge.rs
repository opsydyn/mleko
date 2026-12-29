use super::*;
use acid_pal::score::proposal::{PlanRecipe, Role, SceneRef};
use std::collections::BTreeMap;

pub(super) fn suggest(
    h: &History,
    actor: &str,
    first: usize,
    last: usize,
    ids: &[String],
) -> Result<Value> {
    if !(2..=8).contains(&ids.len()) || ids.iter().collect::<BTreeSet<_>>().len() != ids.len() {
        return Err("choose 2–8 distinct arrangements".into());
    }
    let mut spans = BTreeMap::new();
    for id in ids {
        let (stage, review) = h.proposal(id)?;
        if stage.request.expected != h.head() || h.decision(id).is_some() {
            return Err("pending siblings required".into());
        }
        let PlanRecipe::Song(recipe) = review.recipe() else {
            return Err("song required".into());
        };
        let (Change::Arrange { scenes, .. } | Change::Splice { scenes, .. }) = &recipe.change
        else {
            return Err("scene sources required".into());
        };
        let score = h.candidate(id)?;
        for scene in scenes {
            let steps = (scene.first - 1..scene.last)
                .map(|i| score.patterns()[score.order()[i] - 1].steps)
                .collect::<Vec<_>>();
            spans
                .entry((scene.first, scene.last))
                .or_insert_with(Vec::new)
                .push((id, scene, steps));
        }
    }
    let mut refs = vec![];
    let mut report = vec![];
    let mut end = 0;
    let mut blocked = false;
    for ((start, stop), mut choices) in spans {
        let role = choices[0].1.role;
        let overlap = start <= end;
        end = end.max(stop);
        let mixed = choices.iter().any(|x| x.1.role != role);
        let notes = choices.iter().any(|x| x.2 != choices[0].2);
        let controls = choices.iter().any(|x| x.1 != choices[0].1);
        blocked |= overlap || mixed;
        choices.sort_by(|a, b| {
            a.1.target[0]
                .partial_cmp(&b.1.target[0])
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        let pick = match role {
            Role::Breakdown => 0,
            Role::Return => (choices.len() - 1) / 2,
            _ => choices.len() - 1,
        };
        let id = choices[pick].0;
        refs.push(SceneRef {
            proposal: id.clone(),
            first: start,
        });
        report.push(json!({"first":start,"last":stop,"role":role,"overlap":overlap,"role_conflict":mixed,"notes_differ":notes,"scene_settings_differ":controls,"alternatives":choices.iter().map(|x|json!([x.0,x.1.target[0]])).collect::<Vec<_>>()}));
    }
    let mut result = json!({"scenes":report,"rule":"Sort by cutoff Hz. Choose a low break, median return and bright build or drop. Unspecified cutoff sorts first."});
    if blocked {
        result["blocked"] = json!("Resolve partial overlaps or competing roles by hand");
        return Ok(result);
    }
    let change = match h.splice(first, last, &refs) {
        Ok(c) => c,
        Err(e) => {
            result["blocked"] = json!(e.to_string());
            return Ok(result);
        }
    };
    let operation_id = format!("Blend-{first}-{}", &h.tip()[..8]);
    let note = "Contrast the darkest break with the brightest climb. Check both seams.";
    h.current().propose_song(
        actor,
        SongRecipe {
            expected: h.current().revision(),
            operation_id: operation_id.clone(),
            note: note.into(),
            change,
        },
    )?;
    result["plan"] = json!({"operation_id":operation_id,"note":note,"splice":refs});
    Ok(result)
}
