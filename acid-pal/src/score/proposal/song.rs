//! Proposed changes address a bar on the original timeline. Scope is explicit.
//! A local change also allocates and assigns its slot in the same revision.
use super::phrase::{BarChanges, Cell, apply_phrase};
use super::{Error, Score};
use crate::score::{Curve, Step, Transform};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Scope {
    Shared,
    Local,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SceneRef {
    pub proposal: String,
    pub first: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    Transform {
        bar: usize,
        scope: Scope,
        change: Transform,
    },
    Step {
        bar: usize,
        scope: Scope,
        step: usize,
        value: Step,
    },
    Pattern {
        bar: usize,
        scope: Scope,
        steps: [Step; 16],
    },
    Phrase {
        first: usize,
        last: usize,
        edits: Vec<Cell>,
        target: [Option<f64>; 5],
        curve: Curve,
    },
    Pick {
        first: usize,
        last: usize,
        notes: String,
        automation: String,
        lanes: [bool; 5],
        steps: Vec<[Step; 16]>,
        points: Vec<crate::score::Panel>,
    },
    Splice {
        first: usize,
        last: usize,
        sources: Vec<SceneRef>,
        names: Vec<String>,
        scenes: Vec<super::Scene>,
        steps: Vec<[Step; 16]>,
    },
    Arrange {
        first: usize,
        last: usize,
        motif: usize,
        length: usize,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        route: Option<[super::Personality; 3]>,
        scenes: Vec<super::Scene>,
    },
    Automation {
        first: usize,
        last: usize,
        target: [Option<f64>; 5],
        curve: Curve,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SongRecipe {
    pub expected: u64,
    pub operation_id: String,
    pub note: String,
    pub change: Change,
}

#[derive(Debug, Clone, Serialize)]
pub struct Impact {
    pub first: usize,
    pub last: usize,
    pub affected: Vec<usize>,
    pub uses: Vec<usize>,
    pub pattern: Option<usize>,
    pub destination: Option<usize>,
    pub scope: Option<Scope>,
    pub steps: Vec<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub phrase: Vec<BarChanges>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub scenes: Vec<super::Scene>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub route: Option<[super::Personality; 3]>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub sources: Vec<SceneRef>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub names: Vec<String>,
}

impl Change {
    pub fn seed(&self) -> Option<u64> {
        match self {
            Self::Transform {
                change: Transform::Vary { seed, .. } | Transform::Mutate { seed, .. },
                ..
            } => Some(*seed),
            _ => None,
        }
    }

    fn target(&self) -> (usize, usize, Option<Scope>) {
        match *self {
            Self::Transform { bar, scope, .. }
            | Self::Step { bar, scope, .. }
            | Self::Pattern { bar, scope, .. } => (bar, bar, Some(scope)),
            Self::Splice { first, last, .. }
            | Self::Arrange { first, last, .. }
            | Self::Pick { first, last, .. }
            | Self::Phrase { first, last, .. }
            | Self::Automation { first, last, .. } => (first, last, None),
        }
    }

    pub(super) fn apply(&self, base: &Score, revision: u64) -> Result<Score, Error> {
        let (first, last, scope) = self.target();
        if first == 0 || last < first || last > base.bars() {
            return Err(Error::Range("song proposal bars"));
        }
        let (start, end) = self.range(base);
        crate::audition::Window::new(base, start, end)?;
        if let Self::Splice {
            sources,
            names,
            scenes,
            steps,
            ..
        } = self
        {
            if sources.len() != scenes.len()
                || names.len() != scenes.len()
                || sources
                    .iter()
                    .zip(scenes)
                    .any(|(src, s)| src.first != s.first)
            {
                return Err(Error::Range("scene sources do not match"));
            }
            let mut rows = steps.iter();
            let candidate =
                super::arc::place(base, revision, (first, last), scenes, |scene, offset| {
                    let mut pattern = base.pattern(scene.first - 1 + offset).clone();
                    pattern.steps = *rows.next().ok_or(Error::Range("missing scene notes"))?;
                    Ok(pattern)
                })?;
            for scene in scenes {
                if scene.role == super::Role::Build
                    && !matches!(
                        candidate.pattern(scene.last % base.bars()).steps[0],
                        Step::Note { .. }
                    )
                {
                    return Err(Error::Range("merged build must land on a downbeat note"));
                }
            }
            if rows.next().is_some() {
                return Err(Error::Range("extra scene notes"));
            }
            return Ok(candidate);
        }
        if let Self::Arrange {
            motif,
            length,
            route,
            scenes,
            ..
        } = self
        {
            if let Some([from, via, to]) = *route {
                let brief = super::Evolution {
                    from,
                    via,
                    to,
                    motif: *motif,
                    length: *length,
                };
                return brief.apply(base, revision, first, last, scenes);
            }
            return super::arc::arrange(base, revision, (first, last), *motif, *length, scenes);
        }
        if let Self::Pick {
            steps,
            points,
            lanes,
            ..
        } = self
        {
            let count = last - first + 1;
            if count > 8 || steps.len() != count || points.len() != count {
                return Err(Error::Range("pick needs 1–8 matching bars"));
            }
            return base.revise_document(revision, |doc| {
                let mut bars = base.timeline();
                let mut changed = false;
                for (offset, (&cells, p)) in steps.iter().zip(points).enumerate() {
                    let i = first - 1 + offset;
                    let bar = &mut bars[i];
                    let src = base.pattern(i);
                    if cells != src.steps {
                        if doc.patterns.len() >= 64 {
                            return Err(Error::Range("bank full for local pick"));
                        }
                        let mut copy = src.clone();
                        copy.steps = cells;
                        doc.patterns.push(copy);
                        bar.pattern = doc.patterns.len();
                        changed = true;
                    }
                    let old = base.panel(i);
                    if lanes[0] && p.cutoff_hz != old.cutoff_hz {
                        bar.cutoff_hz = p.cutoff_hz;
                        changed = true;
                    }
                    if lanes[1] && p.resonance != old.resonance {
                        bar.resonance = p.resonance;
                        changed = true;
                    }
                    if lanes[2] && p.env_mod != old.env_mod {
                        bar.env_mod = p.env_mod;
                        changed = true;
                    }
                    if lanes[3] && p.decay_ms != old.decay_ms {
                        bar.decay_ms = Some(p.decay_ms);
                        changed = true;
                    }
                    if lanes[4] && p.accent != old.accent {
                        bar.accent = p.accent;
                        changed = true;
                    }
                }
                if !changed {
                    return Err(Error::Range("pick changes nothing"));
                }
                doc.performance = Some(bars);
                Ok(())
            });
        }
        if let Self::Phrase {
            edits,
            target,
            curve,
            ..
        } = self
        {
            return apply_phrase(base, revision, first..=last, edits, *target, *curve);
        }
        if let Self::Automation { target, curve, .. } = self {
            let result = base.curve(revision, first, last, *target, *curve)?;
            if (first - 1..last).all(|i| base.panel(i) == result.panel(i)) {
                return Err(Error::Range("proposal has no automation changes"));
            }
            return Ok(result);
        }
        if self.seed().is_some_and(|s| s > (1 << 53) - 1) {
            return Err(Error::Range("song seed exceeds safe integer range"));
        }
        let source = base.pattern_index(first - 1);
        let mut next = base.patterns()[source].clone();
        match self {
            Self::Transform { change, .. } => {
                let mut transform = *change;
                transform.apply(&mut next.steps)?
            }
            Self::Step { step, value, .. } => {
                *next
                    .steps
                    .get_mut(step.wrapping_sub(1))
                    .ok_or(Error::Range("step (1–16)"))? = *value
            }
            Self::Pattern { steps, .. } => next.steps = *steps,
            Self::Splice { .. }
            | Self::Arrange { .. }
            | Self::Pick { .. }
            | Self::Phrase { .. }
            | Self::Automation { .. } => unreachable!(),
        }
        if next.steps == base.patterns()[source].steps {
            return Err(Error::Range("proposal has no note changes"));
        }
        base.revise_document(revision, |doc| {
            if scope == Some(Scope::Shared) {
                doc.patterns[source] = next;
            } else {
                if doc.patterns.len() >= 64 {
                    return Err(Error::Range("bank is full (64 patterns)"));
                }
                doc.patterns.push(next);
                let mut bars = base.timeline();
                bars[first - 1].pattern = doc.patterns.len();
                doc.performance = Some(bars);
            }
            Ok(())
        })
    }

    /// The listener hears the entrance and exit on the original song clock.
    /// The edit always applies to the complete score, including other repeats.
    pub(super) fn range(&self, base: &Score) -> (usize, usize) {
        let (first, last, _) = self.target();
        (
            first.saturating_sub(1).max(1),
            last.saturating_add(1).min(base.bars()),
        )
    }

    pub(super) fn impact(&self, base: &Score, candidate: &Score) -> Impact {
        let (first, last, scope) = self.target();
        let mut out = Impact {
            first,
            last,
            scope,
            uses: vec![],
            affected: vec![],
            pattern: None,
            destination: None,
            steps: vec![],
            phrase: vec![],
            scenes: vec![],
            route: None,
            sources: vec![],
            names: vec![],
        };
        if let Self::Arrange { route, .. } = self {
            out.route = *route;
        }
        if let Self::Splice { sources, names, .. } = self {
            out.sources = sources.clone();
            out.names = names.clone();
        }
        if let Self::Arrange { scenes, .. } | Self::Splice { scenes, .. } = self {
            out.scenes = scenes.clone();
            for scene in scenes {
                for bar in scene.first..=scene.last {
                    let i = bar - 1;
                    if base.pattern(i).steps != candidate.pattern(i).steps
                        || base.panel(i) != candidate.panel(i)
                    {
                        out.affected.push(bar);
                    }
                }
            }
            out.phrase = (first..=last)
                .map(|bar| BarChanges::between(base, candidate, bar))
                .collect();
        } else if let Some(scope) = scope {
            let source = base.pattern_index(first - 1);
            let dest = candidate.pattern_index(first - 1);
            out.pattern = Some(source + 1);
            out.destination = Some(dest + 1);
            out.uses = (1..=base.bars())
                .filter(|&b| base.pattern_index(b - 1) == source)
                .collect();
            out.affected = if scope == Scope::Local {
                vec![first]
            } else {
                out.uses.clone()
            };
            out.steps = (0..16)
                .filter(|&i| {
                    base.patterns()[source].steps[i] != candidate.patterns()[dest].steps[i]
                })
                .map(|i| i + 1)
                .collect();
        } else {
            for bar in first..=last {
                let i = bar - 1;
                let local = base.pattern_index(i) != candidate.pattern_index(i);
                if local {
                    out.phrase.push(BarChanges::between(base, candidate, bar));
                }
                if local || base.panel(i) != candidate.panel(i) {
                    out.affected.push(bar);
                }
            }
        }
        out
    }
}
