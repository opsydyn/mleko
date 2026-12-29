//! Recover the last few connected phrases from the active musical branch.
use super::{Cell, Change, History, Result, Step};
use acid_pal::{history::Action, score::proposal::PlanRecipe};
use serde_json::{Value, json};

#[derive(Default)]
pub(super) struct Exchange {
    pub motif: Option<[u8; 2]>,
    pub additions: usize,
    pub returns: usize,
    pub turns: Vec<Value>,
    edits: Vec<Vec<Cell>>,
}

fn relative(first: usize, edits: &[Cell]) -> Vec<Cell> {
    let mut cells = edits.to_vec();
    for cell in &mut cells {
        cell.bar -= first;
    }
    cells.sort_by_key(|c| (c.bar, c.step));
    cells
}

impl Exchange {
    pub fn read(h: &History, mut end: usize, reviewer: Option<&str>) -> Result<Self> {
        let mut version = h.head();
        let mut result = Self::default();
        let mut pairs = vec![];
        while result.turns.len() < 4 {
            let Some(record) = h.source_record(version)? else {
                break;
            };
            let Action::Accept { proposal } = &record.request.action else {
                break;
            };
            if reviewer.is_some_and(|name| name != record.request.actor) {
                break;
            }
            let (_, review) = h.proposal(proposal)?;
            let PlanRecipe::Song(recipe) = review.recipe() else {
                break;
            };
            let Change::Phrase {
                first,
                last,
                edits,
                target,
                ..
            } = &recipe.change
            else {
                break;
            };
            if *last != end || target.iter().any(Option::is_some) || edits.is_empty() {
                break;
            }
            let parent = h.score(&record.request.expected)?;
            let mut delta = 0i32;
            let cells = relative(*first, edits);
            for cell in &cells {
                let row = parent.order()[first + cell.bar - 1];
                let old = parent.patterns()[row - 1].steps[cell.step - 1];
                delta += i32::from(matches!(cell.value, Step::Note { .. }))
                    - i32::from(matches!(old, Step::Note { .. }));
            }
            let pair = cells.windows(2).find_map(|p| {
                if p[0].bar != p[1].bar || p[0].step + 1 != p[1].step {
                    return None;
                }
                match (p[0].value, p[1].value) {
                    (Step::Note { pitch: a, .. }, Step::Note { pitch: b, .. }) if a != b => {
                        Some([a, b])
                    }
                    _ => None,
                }
            });
            if let Some(notes) = pair {
                pairs.push(notes);
            }
            if delta > 0 && result.additions == result.turns.len() {
                result.additions += 1;
            }
            result.turns.push(
                json!({"decision":record.id,"proposal":proposal,"reviewer":record.request.actor,
                "first":first,"last":last,"attack_delta":delta,"pair":pair}),
            );
            result.edits.push(cells);
            end = first - 1;
            version = &record.request.expected;
        }
        result.motif = pairs.last().copied();
        if let Some([a, b]) = result.motif {
            result.returns = pairs
                .iter()
                .filter(|[x, y]| x % 12 == a % 12 && y % 12 == b % 12)
                .count();
        }
        Ok(result)
    }

    pub fn repeats(&self, first: usize, edits: &[Cell]) -> bool {
        !self.edits.is_empty() && self.edits.contains(&relative(first, edits))
    }
}
