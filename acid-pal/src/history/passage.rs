//! Read-only comparison on A's bar clock. Resolve both sides from the verified journal.
use super::{Error, History, Result};
use crate::{
    audition::Window,
    score::{Score, Step},
};
use serde_json::{Value, json};

fn step(s: Step) -> String {
    match s {
        Step::Rest => "rest".into(),
        Step::Tie => "tie".into(),
        Step::Note {
            pitch,
            gate,
            accent,
            slide,
        } => format!(
            "{}{} {gate}/12{}{}",
            [
                "C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"
            ][usize::from(pitch % 12)],
            i16::from(pitch / 12) - 1,
            if accent { " acc" } else { "" },
            if slide { " slide" } else { "" }
        ),
    }
}
fn section(s: &Score, bar: usize) -> &str {
    s.sections()
        .iter()
        .find(|r| r.first <= bar && bar <= r.last)
        .map_or("—", |r| &r.name)
}
impl History {
    fn side(&self, id: &str) -> Result<Score> {
        if self.proposal(id).is_ok() {
            self.candidate(id)
        } else {
            Ok(self.score(id)?.clone())
        }
    }

    /// Freeze the source cells and dial values so the packet can also play standalone.
    pub fn pick(
        &self,
        first: usize,
        last: usize,
        notes: &str,
        automation: &str,
        lanes: [bool; 5],
    ) -> Result<crate::score::proposal::Change> {
        let a = self.side(notes)?;
        let b = self.side(automation)?;
        if first == 0
            || last < first
            || last - first >= 8
            || last > self.current().bars().min(a.bars()).min(b.bars())
        {
            return Err(Error::Invalid("pick 1–8 bars shared by all three scores"));
        }
        let order = a.order();
        Ok(crate::score::proposal::Change::Pick {
            first,
            last,
            notes: notes.into(),
            automation: automation.into(),
            lanes,
            steps: (first - 1..last)
                .map(|i| a.patterns()[order[i] - 1].steps)
                .collect(),
            points: (first - 1..last).map(|i| b.panel(i)).collect(),
        })
    }

    /// None selects a short window around the first changed bar.
    pub fn passage(&self, left: &str, right: &str, range: Option<(usize, usize)>) -> Result<Value> {
        if left == right {
            return Err(Error::Invalid("Choose two different entries"));
        }
        let a = self.side(left)?;
        let b = self.side(right)?;
        let common = a.bars().min(b.bars());
        let (ao, bo) = (a.order(), b.order());
        let mut global = vec![];
        if a.bpm() != b.bpm() {
            global.push(format!(
                "{} → {} BPM (playing at {})",
                a.bpm(),
                b.bpm(),
                a.bpm()
            ))
        }
        if a.wave() != b.wave() {
            global.push(format!("{:?} → {:?}", a.wave(), b.wave()))
        }
        if a.swing() != b.swing() {
            global.push(format!("Swing {} → {}%", a.swing(), b.swing()))
        }
        if a.bars() != b.bars() {
            global.push(format!("{} → {} bars", a.bars(), b.bars()))
        }
        if a.patch().drive != b.patch().drive {
            global.push(format!("Drive {} → {}", a.patch().drive, b.patch().drive))
        }
        let mut changes = vec![];
        for i in 0..common {
            let bar = i + 1;
            let mut detail = vec![];
            let (x, y) = (section(&a, bar), section(&b, bar));
            if x != y {
                detail.push(format!("{x} → {y}"))
            }
            if ao[i] != bo[i] {
                detail.push(format!("Pattern {} → {}", ao[i], bo[i]))
            }
            for (j, (&s, &t)) in a.patterns()[ao[i] - 1]
                .steps
                .iter()
                .zip(&b.patterns()[bo[i] - 1].steps)
                .enumerate()
            {
                if s != t {
                    detail.push(format!("Step {} {} → {}", j + 1, step(s), step(t)))
                }
            }
            let (x, y) = (a.panel(i), b.panel(i));
            if x.cutoff_hz != y.cutoff_hz {
                detail.push(format!("Cutoff Hz {} → {}", x.cutoff_hz, y.cutoff_hz));
            }
            if x.decay_ms != y.decay_ms {
                detail.push(format!("Decay ms {} → {}", x.decay_ms, y.decay_ms));
            }
            for (name, from, to) in [
                ("Resonance", x.resonance, y.resonance),
                ("Env mod", x.env_mod, y.env_mod),
                ("Accent", x.accent, y.accent),
            ] {
                if from != to {
                    let (a, b) = (format!("{:.1}%", from * 100.), format!("{:.1}%", to * 100.));
                    detail.push(if a == b {
                        format!("{name} {a} (change under 0.1 percentage points)")
                    } else {
                        format!("{name} {a} → {b}")
                    });
                }
            }
            if !detail.is_empty() {
                changes.push(json!({"bar":bar,"detail":detail}))
            }
        }
        let anchor = changes.first().and_then(|v| v["bar"].as_u64()).unwrap_or(1) as usize;
        let (first, last) =
            range.unwrap_or((anchor.saturating_sub(1).max(1), (anchor + 1).min(common)));
        if last > common {
            return Err(Error::Invalid("Select bars present in both versions"));
        }
        Window::new(&a, first, last)?;
        let candidate = b.on_clock(a.bpm());
        Window::new(&candidate, first, last)?;
        Ok(
            json!({"base":a.json()?,"candidate":candidate.json()?,"first":first,"last":last,
          "common":common,"changes":changes,"global":global}),
        )
    }
}
