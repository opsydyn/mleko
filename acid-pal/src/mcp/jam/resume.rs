//! Read the producer's local brief. Music, locks and decisions come from the journal.
use super::{Action, History, Result};
use acid_pal::history::personality::{Evolution, Personality};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{fs, path::Path};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Brief {
    project: String,
    head: String,
    tip: String,
    intention: String,
    role: String,
    personality: Option<Personality>,
    evolution: Option<Evolution>,
    first: usize,
    last: usize,
}

pub(super) fn read(h: &History, root: &Path, actor: &str) -> Result<Value> {
    let path = root.join("session.json");
    let mut report = json!({});
    match path.symlink_metadata() {
        Ok(meta) if meta.is_file() && meta.len() <= 4096 => {
            let b: Brief = serde_json::from_slice(&fs::read(path)?)?;
            if b.project != h.project()
                || b.intention.chars().count() > 320
                || (b.personality.is_some() && b.evolution.is_some())
                || !matches!(
                    b.role.as_str(),
                    "partner" | "programmer" | "performer" | "arranger" | "producer"
                )
            {
                return Err("invalid or unrelated session brief".into());
            }
            report["brief"] = json!({"role":b.role,"intention":b.intention,"first":b.first,"last":b.last,
                "same_head":b.head==h.head(),"same_tip":b.tip==h.tip()});
            if let Some(style) = b.personality {
                report["brief"]["personality"] = json!(style);
            }
            if let Some(evolution) = b.evolution {
                // Validate only against the same musical parent. A locked song
                // still supports inspection, while drafting always checks the lock.
                if b.head == h.head() && !h.current().locked() {
                    evolution.validate(h.current(), b.first, b.last)?;
                }
                report["brief"]["evolution"] = json!(evolution);
            }
            if b.head == h.head() {
                report["phrase"] = super::context::phrase(h.current(), b.first, b.last)?;
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        _ => return Err("expected a local session brief under 4 KiB".into()),
    }
    let pending: Vec<_> = h
        .records()
        .iter()
        .rev()
        .filter_map(|r| {
            if let Action::Stage { review } = &r.request.action
                && r.request.expected == h.head()
                && h.decision(&r.id).is_none()
            {
                Some(json!({"id":r.id,"name":review.operation_id(),"note":review.note()}))
            } else {
                None
            }
        })
        .collect();
    report["pending_count"] = json!(pending.len());
    report["pending"] = json!(&pending[..pending.len().min(12)]);
    // Submitted files are siblings, not votes or part of the active journal.
    let dir = root.join("agent-output");
    let mut exports = vec![];
    if dir.symlink_metadata().is_ok_and(|m| m.is_dir()) {
        for entry in dir.read_dir()? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if entry.file_type()?.is_file()
                && name.starts_with(&format!("jam.{actor}."))
                && name.ends_with(".history.json")
            {
                exports.push(name);
            }
        }
    }
    exports.sort();
    report["export_count"] = json!(exports.len());
    exports.truncate(16);
    report["unverified_export_names"] = json!(exports);
    Ok(report)
}
