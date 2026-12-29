//! Reuse only a verified prefix after a cold start on the same score downbeat.
//! Sequencing, both envelopes, oscillators, fades and the mix still run live.
use super::{Excitation, Fitted, Ladder, Output, Pair, Settings};

type Direct = Output<Ladder<Pair>, Pair>;
type Measured = Output<Fitted<Pair>, Pair>;
type Raw = [Pair; 4];

// Round the longest pair in the score up to a complete checkpoint.
// If a longer take continues past that boundary both filters are current.
const STRIDE: usize = 128;

#[derive(Clone)]
struct Checkpoint {
    direct: Direct,
    fitted: Measured,
}

#[derive(Clone, Copy)]
struct Input {
    a: Excitation,
    b: Excitation,
    raw: Raw,
}

#[derive(Clone, Copy)]
struct Row {
    controls: [u64; 5],
    out: [f32; 4],
}

#[inline]
pub(super) fn process(
    direct: &mut Direct,
    fitted: &mut Measured,
    a: &Excitation,
    b: &Excitation,
    raw: Raw,
) -> [f32; 4] {
    let a = direct.render(a, raw);
    let b = fitted.render(b, raw);
    [a.0[0] as f32, b.0[0] as f32, a.0[1] as f32, b.0[1] as f32]
}

pub(super) struct LoopCache {
    rows: Box<[Row]>,
    states: Box<[Checkpoint]>,
    recent: Vec<Input>,
    origin: Option<u32>,
    cursor: usize,
    valid: usize,
    pub hits: u64,
}

impl LoopCache {
    pub fn new(direct: &Direct, fitted: &Measured, frames: usize) -> Self {
        let blocks = frames.div_ceil(STRIDE);
        let initial = Checkpoint {
            direct: direct.clone(),
            fitted: fitted.clone(),
        };
        let empty = Row {
            controls: [0; 5],
            out: [0.; 4],
        };
        Self {
            rows: vec![empty; blocks * STRIDE].into_boxed_slice(),
            states: vec![initial; blocks].into_boxed_slice(),
            recent: Vec::with_capacity(STRIDE),
            origin: Some(0),
            cursor: 0,
            valid: 0,
            hits: 0,
        }
    }

    // Each player owns an immutable score. From a reset, equal downbeats
    // and an equal prefix of control values imply identical inputs. An
    // editable grid carries voices over its seam, so it has no such origin.
    pub fn begin(&mut self, origin: Option<u32>) {
        if self.origin != origin {
            self.valid = 0;
            self.origin = origin;
        }
        self.cursor = if origin.is_some() { 0 } else { self.rows.len() };
        self.recent.clear();
    }

    pub fn active(&mut self, two_bars: bool) -> bool {
        if self.cursor == 0 && !two_bars {
            self.cursor = self.rows.len();
        }
        self.cursor < self.rows.len()
    }

    pub fn render(
        &mut self,
        direct: &mut Direct,
        fitted: &mut Measured,
        panel: Settings,
        a: &Excitation,
        b: &Excitation,
        raw: Raw,
    ) -> [f32; 4] {
        let i = self.cursor;
        self.cursor += 1;
        let controls = [
            panel.cutoff,
            panel.resonance,
            panel.env_mod,
            panel.decay,
            panel.accent,
        ]
        .map(f64::to_bits);
        let boundary = self.cursor.is_multiple_of(STRIDE);
        if i < self.valid && self.rows[i].controls == controls {
            self.hits += 1;
            if boundary {
                let state = &self.states[i / STRIDE];
                direct.clone_from(&state.direct);
                fitted.clone_from(&state.fitted);
                self.recent.clear();
            } else {
                self.recent.push(Input { a: *a, b: *b, raw });
            }
            return self.rows[i].out;
        }

        // Recover the exact pre-edit histories before processing the first
        // changed frame. At most STRIDE - 1 deferred frames, with no allocation.
        for x in &self.recent {
            direct.render(&x.a, x.raw);
            fitted.render(&x.b, x.raw);
        }
        self.recent.clear();
        let out = process(direct, fitted, a, b, raw);
        self.rows[i] = Row { controls, out };
        // Everything after a divergence is invalid even if the knobs return.
        self.valid = self.cursor;
        if boundary {
            let state = &mut self.states[i / STRIDE];
            state.direct.clone_from(direct);
            state.fitted.clone_from(fitted);
        }
        out
    }
}
