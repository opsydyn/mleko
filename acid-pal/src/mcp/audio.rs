//! Offline synthesis on the stdio request thread. No device or live transport.
use super::{Server, control::Switch};
use crate::{Result, branch::store::Store};
use acid_pal::{
    Transport,
    audition::{RATE, Window},
    score::{Score, studio},
};
use serde_json::{Value, json};
use std::io::Cursor;

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Range {
    first: usize,
    last: usize,
}
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Audition {
    branch: String,
    expected: u64,
    main_revision: u64,
    window: Option<Range>,
}

impl Server {
    pub(super) fn audio(
        &self,
        store: &Store,
        gate: Switch,
        args: Audition,
        write: bool,
    ) -> Result<Value> {
        let Audition {
            branch,
            expected,
            main_revision,
            window,
        } = args;
        let branch = branch.as_str();
        let main = store.project.score("main")?;
        if main.revision() != main_revision || store.project.score(branch)?.revision() != expected {
            return Err("stale audition revisions, inspect main and the source again".into());
        }
        let preview;
        let score = if branch == "main" {
            main
        } else {
            let view = studio::compare(store.archive()?, branch)?;
            if let Some(reason) = view.conflict {
                return Err(reason.into());
            }
            preview = Score::parse(&view.candidate.ok_or("no candidate")?)?;
            &preview
        };
        let rate = RATE;
        let window = window
            .map(|w| Window::new(score, w.first, w.last))
            .transpose()?;
        let (mut player, start, end) = if let Some(w) = window {
            (w.transport(score)?, w.start, w.end)
        } else {
            let plan = studio::audition_plan(score)?;
            let end = plan.frames();
            (Transport::new(plan), 0, end)
        };
        let frames = end - start;
        let mut bytes = Cursor::new(Vec::new());
        let mut wav = if write {
            Some(hound::WavWriter::new(
                &mut bytes,
                hound::WavSpec {
                    channels: 1,
                    sample_rate: rate,
                    bits_per_sample: 24,
                    sample_format: hound::SampleFormat::Int,
                },
            )?)
        } else {
            None
        };
        let Levels { peak, rms } = self.samples(gate, &mut player, start, end, |x| {
            if let Some(w) = &mut wav {
                w.write_sample((x * 8_388_607.).round() as i32)?;
            }
            Ok(())
        })?;
        let mut result = json!({"branch":branch,"revision":expected,"main_revision":main_revision,
            "rate":rate,"frames":frames,"seconds":frames as f64/f64::from(rate),"peak":peak,"rms":rms,
            "voice":"evolution","gain_db":0});
        if let Some(w) = window {
            result["window"] = json!(w)
        }
        gate.check(&self.root)?;
        wav.map(|w| w.finalize()).transpose()?;
        if write {
            let id = store
                .records
                .iter()
                .rev()
                .find(|r| r.target() == branch)
                .map_or(0, |r| r.id);
            let suffix = window
                .map(|w| format!("-{}-{}", w.first, w.last))
                .unwrap_or_default();
            let name = format!("audio-{}-{id}{suffix}.wav", store.records.len());
            result["file"] = gate
                .artifact(&self.root, store.records.len(), &name, bytes.get_ref())?
                .into();
        }
        Ok(result)
    }

    /// Offline only. Check the operator switch while rendering both sides.
    pub(super) fn samples(
        &self,
        gate: Switch,
        player: &mut Transport,
        start: u64,
        end: u64,
        mut sample: impl FnMut(f32) -> Result<()>,
    ) -> Result<Levels> {
        let frames = end - start;
        let mut block = [0.0; 128];
        let mut peak = 0.0_f32;
        let mut energy = 0.;
        let mut next_check = player.position();
        while player.position() < end {
            if player.position() >= next_check {
                next_check += 8192;
                gate.check(&self.root)?;
            }
            let warming = player.position() < start;
            let until = if warming { start } else { end };
            let n = (until - player.position()).min(128) as usize;
            player.fill(&mut block[..n], 1);
            if warming {
                continue;
            }
            for &x in &block[..n] {
                if !x.is_finite() || x.abs() >= 1. {
                    return Err("non-finite or clipped output".into());
                }
                peak = peak.max(x.abs());
                energy += f64::from(x).powi(2);
                sample(x)?;
            }
        }
        let rms = (energy / frames as f64).sqrt();
        gate.check(&self.root)?;
        Ok(Levels { peak, rms })
    }
}

#[derive(serde::Serialize)]
pub(super) struct Levels {
    pub peak: f32,
    pub rms: f64,
}
