//! Each instance serves one role: editor, live worklet or offline export.
//! Text and MIDI operations run only outside the audio rendering loop.
use super::{Chain, Cue, Error, Holds, Score, Take};
use crate::{
    clock::{BAR, Plan},
    midi::Route,
    score::{Edit, Phrase, Step, proposal::Review},
    studio::MAX_TAKE_BYTES,
};
use serde_json::json;
use std::cell::RefCell;

const BLOCK: usize = 1024;
struct Host {
    answer: [u16; 128],
    input: Vec<u8>,
    output: Vec<u8>,
    score: Option<Score>,
    take: Option<Take>,
    run: Option<Chain>,
    held: Holds,
    snapshot: [f64; 90],
    targets: [f64; 16],
    samples: [f32; BLOCK],
}

thread_local! {
    static HOST: RefCell<Host> = const { RefCell::new(Host {
        answer:[0;128],input: Vec::new(), output: Vec::new(), score: None, take: None, run: None,
        held: [None; 5], snapshot: [0.; 90], targets: [0.; 16], samples: [0.; BLOCK],
    }) };
}

impl Host {
    fn score(&self) -> Result<&Score, Error> {
        self.score.as_ref().ok_or(Error::Range("missing score"))
    }

    fn load(&mut self, kind: usize) -> Result<(), Error> {
        let raw = std::str::from_utf8(&self.input).map_err(|_| Error::Range("UTF-8"))?;
        let (score, take) = match kind {
            0 if raw.len() <= 1024 * 1024 => (Score::parse(raw)?, None),
            1 => {
                let take = Take::parse(raw)?;
                (take.score().clone(), Some(take))
            }
            2 if self.take.is_none() => {
                let s = self.score()?;
                // The UI carries revision strings losslessly even above 2^53.
                let (revision, edit): (String, Edit) = serde_json::from_str(raw)?;
                let rev = revision.parse().map_err(|_| Error::Range("revision"))?;
                let edited = edit.apply(s, rev)?;
                (edited, None)
            }
            5 if self.take.is_none() => {
                self.score()?.verify_performance(&Score::parse(raw)?)?;
                return Ok(());
            }
            4 if self.take.is_none() => {
                let score = self.score()?;
                self.output = Review::parse(raw)?
                    .preview(score, score.revision())?
                    .json()?
                    .into_bytes();
                return Ok(());
            }
            3 => {
                self.output = Phrase::parse(raw)?.json()?.into_bytes();
                return Ok(());
            }
            _ => return Err(Error::Range("score size or edit while a take is loaded")),
        };
        self.score = Some(score);
        self.take = take;
        self.run = None;
        Ok(())
    }

    fn result(&mut self, result: Result<(), Error>) -> bool {
        if let Err(e) = result {
            self.output = e.to_string().into_bytes();
            return false;
        }
        true
    }

    fn read(&mut self, kind: usize) -> Result<Vec<u8>, Error> {
        if kind == 4 {
            let run = self.run.as_mut().ok_or(Error::Range("missing pass"))?;
            return Ok(run.take()?.json()?.into_bytes());
        }
        let s = self.score()?;
        match kind {
            0 => Ok(s.json()?.into_bytes()),
            1 => {
                let rate = self.take.as_ref().map_or(48000, Take::rate);
                let plan = Plan::new(s, 1, rate)?;
                let starts: Vec<_> = (0..=s.bars()).map(|b| plan.frame(b as u64 * BAR)).collect();
                let targets = self.take.as_ref().map(|t| t.downbeat_holds(&plan));
                let points: Vec<_> = (0..s.bars())
                    .map(|i| {
                        let p = s.panel(i);
                        let held = targets.as_ref().map_or([None; 5], |v| v[i]);
                        [
                            held[0].unwrap_or(p.cutoff_hz.into()),
                            held[1].unwrap_or(p.resonance),
                            held[2].unwrap_or(p.env_mod),
                            held[3].unwrap_or(p.decay_ms.into()),
                            held[4].unwrap_or(p.accent),
                        ]
                    })
                    .collect();
                Ok(serde_json::to_vec(&json!({
                    "revision":s.revision().to_string(), "order":s.order(), "starts":starts, "rate":rate,
                    "values":points[0],
                    "points":points,
                    "sections":s.sections(),
                    "stop":self.take.as_ref().and_then(Take::stop_frame),
                    "frames": self.take.as_ref().map_or(plan.frames(), Take::frames),
                    "moves": self.take.as_ref().map(|t| t.move_count() + t.mix_count()),
                    "monitor": self.take.as_ref().map(Take::monitor_count),
                    "wave": self.take.as_ref().map_or(s.wave(), Take::wave),
                }))?)
            }
            2 => Route::new("generic", Some(1), None, false)?.score_smf(s, 1),
            _ => Err(Error::Range("output kind")),
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_phrase(first: usize, last: usize, lane: usize) -> bool {
    HOST.with_borrow_mut(|h| {
        let result = h
            .score()
            .and_then(|s| s.phrase(first, last, (lane != 5).then_some(lane)))
            .and_then(|p| p.json());
        match result {
            Ok(text) => {
                h.output = text.into_bytes();
                true
            }
            Err(e) => h.result(Err(e)),
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_take_score(first: usize, last: usize) -> bool {
    HOST.with_borrow_mut(|h| {
        let result = h
            .take
            .as_ref()
            .ok_or(Error::Range("missing take"))
            .and_then(|t| t.to_score(t.score().revision(), first, last))
            .and_then(|s| s.json());
        match result {
            Ok(text) => {
                h.output = text.into_bytes();
                true
            }
            Err(e) => h.result(Err(e)),
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_clip(first: usize, last: usize) -> bool {
    HOST.with_borrow_mut(|h| {
        let result = h
            .score()
            .and_then(|s| s.clip(first, last))
            .and_then(|s| s.json());
        match result {
            Ok(text) => {
                h.output = text.into_bytes();
                true
            }
            Err(e) => h.result(Err(e)),
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_input(len: usize) -> *mut u8 {
    if len > MAX_TAKE_BYTES {
        return std::ptr::null_mut();
    }
    HOST.with_borrow_mut(|h| {
        h.input.resize(len, 0);
        h.input.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_load(kind: usize) -> bool {
    HOST.with_borrow_mut(|h| {
        let result = h.load(kind);
        h.result(result)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_read(kind: usize) -> bool {
    HOST.with_borrow_mut(|h| match h.read(kind) {
        Ok(bytes) => {
            h.output = bytes;
            true
        }
        Err(e) => h.result(Err(e)),
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_out() -> *const u8 {
    HOST.with_borrow(|h| h.output.as_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn chain_len() -> usize {
    HOST.with_borrow(|h| h.output.len())
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_punch(rate: u32, first: usize, last: usize, lane: usize) -> *const f32 {
    HOST.with_borrow_mut(|h| {
        let launch = h
            .take
            .as_ref()
            .filter(|t| t.rate() == rate)
            .ok_or(Error::Range("punch requires a take at the playback rate"))
            .and_then(|t| Chain::punch(t, first, last, lane));
        match launch {
            Ok(chain) => {
                h.run = Some(chain);
                h.held.fill(None);
                h.samples.as_ptr()
            }
            Err(e) => {
                h.result(Err(e));
                std::ptr::null()
            }
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_start(rate: u32, recording: bool) -> *const f32 {
    HOST.with_borrow_mut(|h| {
        let launch = if let Some(t) = &h.take {
            Chain::replay(t, rate)
        } else {
            h.score()
                .and_then(|s| Chain::new(s.clone(), s.wave(), rate, recording))
        };
        install(h, launch)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_window(first: usize, last: usize) -> *const f32 {
    HOST.with_borrow_mut(|h| {
        if h.take.is_some() {
            return std::ptr::null();
        }
        let launch = h
            .score()
            .and_then(|s| Chain::audition(s.clone(), first, last));
        install(h, launch)
    })
}
fn install(h: &mut Host, launch: Result<Chain, Error>) -> *const f32 {
    match launch {
        Ok(chain) => {
            h.run = Some(chain);
            h.held.fill(None);
            h.samples.as_ptr()
        }
        Err(e) => {
            h.result(Err(e));
            std::ptr::null()
        }
    }
}
fn run<T>(f: impl FnOnce(&mut Chain) -> T) -> T {
    HOST.with_borrow_mut(|h| f(h.run.as_mut().expect("start a pass first")))
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_control(index: usize, value: f64) -> bool {
    HOST.with_borrow_mut(|h| {
        let mut held = h.held;
        let Some(v) = held.get_mut(index) else {
            return false;
        };
        *v = (value != -1.).then_some(value);
        if let Some(chain) = h.run.as_mut()
            && chain.punch_status().is_some()
        {
            return chain.punch_move(index, *v).is_ok();
        }
        if h.run.as_ref().is_none_or(|c| c.set(held).is_err()) {
            return false;
        }
        h.held = held;
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_mix(index: usize, value: f64) -> bool {
    run(|c| {
        c.mix_control(index, (value != -1.).then_some(value))
            .is_ok()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_midi_mode(mode: u8) -> bool {
    run(|c| c.midi_mode(mode).is_ok())
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_midi(frame: f64, status: u8, pitch: u8, velocity: u8) -> bool {
    frame >= 0.
        && frame.fract() == 0.
        && run(|c| c.midi_event(frame as u64, status, pitch, velocity).is_ok())
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_cue(mode: u8, pattern: usize) -> bool {
    run(|c| match mode {
        0 => {
            c.cancel();
            true
        }
        1 => c.queue(Cue::Fill(pattern)).is_ok(),
        2 => c.queue(Cue::Latch(pattern)).is_ok(),
        3 => c.queue(Cue::Return).is_ok(),
        5 => c.conduct().is_ok(),
        6 => {
            use crate::score::proposal::Personality::*;
            let mut route = [Hypnotic; 3];
            for (entry, digit) in
                route
                    .iter_mut()
                    .zip([pattern / 100, pattern / 10 % 10, pattern % 10])
            {
                *entry = match digit {
                    1 => Hypnotic,
                    2 => Industrial,
                    3 => Psychedelic,
                    4 => PeakTime,
                    _ => return false,
                };
            }
            c.evolve(route).is_ok()
        }
        4 => {
            c.cut_answers();
            true
        }
        _ => false,
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_stop() {
    run(Chain::stop)
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_targets() -> *mut f64 {
    HOST.with_borrow_mut(|h| h.targets.as_mut_ptr())
}

// One bridge crossing per audio quantum, including a burst of knob edits.
// A bit denotes the last target for that lane. MIDI stays in arrival order.
#[unsafe(no_mangle)]
pub extern "C" fn chain_process(n: usize, mut dirty: u32) -> bool {
    HOST.with_borrow_mut(|h| {
        let c = h.run.as_mut().expect("start a pass first");
        if dirty != 0 {
            let mut held = h.held;
            let mut changed = false;
            while dirty != 0 {
                let i = dirty.trailing_zeros() as usize;
                dirty &= dirty - 1;
                let Some(&v) = h.targets.get(i) else { break };
                let value = (v != -1.).then_some(v);
                if i >= 5 {
                    let _ = c.mix_control(i - 5, value);
                } else if c.punch_status().is_some() {
                    let _ = c.punch_move(i, value);
                } else if crate::control::validated(i, value, c.panel.rate).is_ok() {
                    held[i] = value;
                    changed = true;
                }
            }
            if changed && c.set(held).is_ok() {
                h.held = held;
            }
        }
        if n > 0 {
            c.fill(&mut h.samples[..n.min(BLOCK)]);
        }
        c.finished()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_render(n: usize) -> usize {
    HOST.with_borrow_mut(|h| {
        let c = h.run.as_mut().expect("start a pass first");
        c.fill(&mut h.samples[..n.min(BLOCK)]);
        c.position() as usize
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_snapshot() -> *const f64 {
    HOST.with_borrow_mut(|h| {
        let c = h.run.as_mut().expect("start a pass first");
        // One immutable set of panel and learned values per poll. Read the
        // peak once, even if the transfer returns late to the display.
        let out = &mut h.snapshot;
        out[..5].copy_from_slice(&c.values());
        for (i, value) in out.iter_mut().enumerate().take(24).skip(5) {
            *value = stat(c, i);
        }
        out[24..29].copy_from_slice(&c.evolution_status().map(|v| v as f64));
        out[29] = f64::from(c.human_fill);
        if c.evolved.is_some() {
            for (i, value) in out.iter_mut().enumerate().take(48).skip(32) {
                *value = stat(c, i);
            }
        } else {
            out[32..48].fill(0.);
        }
        out[48..56].copy_from_slice(&c.midi_status().map(|v| v as f64));
        out[56] = f64::from(c.direct());
        out[57] = f64::from(c.monitor_key());
        // 58..64 are filled by the Web Audio host.
        out[64..75].copy_from_slice(&c.mix_values());
        out[75] = f64::from(c.space());
        out[76] = c.space_saved() as f64;
        out[77..82].copy_from_slice(&c.motif_status().map(|v| v as f64));
        out[82..85].copy_from_slice(&c.development_status().map(|v| v as f64));
        out[85] = f64::from(c.imported_status());
        out[86..90].copy_from_slice(&c.repertoire_status().map(|v| v as f64));
        out.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_stat(key: usize) -> f64 {
    run(|c| stat(c, key))
}

fn stat(c: &mut Chain, key: usize) -> f64 {
    match key {
        0..=4 => c.values()[key],
        5 => c.bar() as f64,
        6 => c.step() as f64,
        7 => c.pattern() as f64,
        8 => c.latched().unwrap_or(0) as f64,
        9 => match c.pending() {
            None => 0.,
            Some(Cue::Return) => -1.,
            Some(Cue::Fill(p)) => p as f64,
            Some(Cue::Latch(p)) => (p + 64) as f64,
        },
        10 => c.moves() as f64,
        11 => f64::from(c.finished()),
        12 => c.frames() as f64,
        13 => c.position() as f64,
        14 => f64::from(c.output.meter.overflow),
        15 => f64::from(c.take_peak()),
        18 => c.answering().map_or(0., |(slot, _)| slot as f64),
        19 => c.answering().map_or(0., |(_, offset)| offset as f64),
        20 => c.next_answer().map_or(0., |(slot, _)| slot as f64),
        21 => c.next_answer().map_or(0., |(_, bar)| bar as f64),
        22 => c.answer_count() as f64,
        23 => c.conductor_phase() as f64,
        24..=28 => c.evolution_status()[key - 24] as f64,
        29 => f64::from(c.human_fill),
        56 => f64::from(c.direct()),
        57 => f64::from(c.monitor_key()),
        75 => f64::from(c.space()),
        76 => c.space_saved() as f64,
        77..=81 => c.motif_status()[key - 77] as f64,
        82..=84 => c.development_status()[key - 82] as f64,
        85 => f64::from(c.imported_status()),
        86..=89 => c.repertoire_status()[key - 86] as f64,
        48..=55 => c.midi_status()[key - 48] as f64,
        32..=47 => {
            let cell = c.evolved.as_ref().map_or(Step::Rest, |row| row[key - 32]);
            match cell {
                Step::Rest => 0.,
                Step::Tie => 1.,
                Step::Note {
                    pitch,
                    gate,
                    accent,
                    slide,
                } => f64::from(
                    u16::from(pitch)
                        | u16::from(gate) << 8
                        | u16::from(accent) << 12
                        | u16::from(slide) << 13,
                ),
            }
        }
        16 => c.punch_status().map_or(0., |(moves, _)| moves as f64),
        17 => f64::from(c.punch_status().is_some_and(|(_, complete)| complete)),
        _ => 0.,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_answer_buffer() -> *mut u16 {
    HOST.with_borrow_mut(|h| h.answer.as_mut_ptr())
}

fn decode_row(input: &[u16; 16]) -> Option<[Step; 16]> {
    let mut row = [Step::Rest; 16];
    for (step, &v) in row.iter_mut().zip(input) {
        *step = match v {
            0 => Step::Rest,
            1 => Step::Tie,
            2..=16383 => Step::Note {
                pitch: v as u8,
                gate: ((v >> 8) & 15) as u8,
                accent: v & 4096 != 0,
                slide: v & 8192 != 0,
            },
            _ => return None,
        }
    }
    Some(row)
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_remember(source_bar: usize) -> bool {
    HOST.with_borrow_mut(|h| {
        let Some(row) = decode_row(&h.answer.as_chunks::<16>().0[0]) else {
            return false;
        };
        h.run
            .as_mut()
            .is_some_and(|c| c.remember(source_bar, row).is_ok())
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_remember_set(len: usize) -> bool {
    if !(2..=4).contains(&len) {
        return false;
    }
    HOST.with_borrow_mut(|h| {
        let mut figures = [(0, [Step::Rest; 16]); 4];
        let rows = h.answer.as_chunks::<16>().0;
        for (i, input) in rows[..len].iter().enumerate() {
            let Some(row) = decode_row(input) else {
                return false;
            };
            figures[i] = (usize::from(h.answer[16 * len + i]), row);
        }
        h.run
            .as_mut()
            .is_some_and(|c| c.remember_set(&figures[..len]).is_ok())
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_answer(slot: u8, len: usize) -> bool {
    if !(1..=8).contains(&len) {
        return false;
    }
    HOST.with_borrow_mut(|h| {
        let mut bars = [[Step::Rest; 16]; 8];
        for (row, input) in bars[..len].iter_mut().zip(h.answer.as_chunks::<16>().0) {
            let Some(decoded) = decode_row(input) else {
                return false;
            };
            *row = decoded;
        }
        h.run
            .as_mut()
            .is_some_and(|c| c.answer(slot, &bars[..len]).is_ok())
    })
}
