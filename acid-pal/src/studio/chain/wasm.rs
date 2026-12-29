//! Each instance serves one role: editor, live worklet or offline export.
//! Text and MIDI operations run only outside the audio rendering loop.
use super::{
    Chain, Error, Holds, Score, Take,
    bridge::{self, stat},
};
use crate::{
    clock::{BAR, Plan},
    midi::Route,
    score::{Edit, Phrase, proposal::Review},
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
    run(|c| bridge::cue(c, mode, pattern))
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
pub extern "C" fn chain_process(n: usize, dirty: u32) -> bool {
    HOST.with_borrow_mut(|h| {
        let c = h.run.as_mut().expect("start a pass first");
        bridge::controls(c, &mut h.held, &h.targets, dirty);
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
        bridge::snapshot(c, &mut h.snapshot);
        h.snapshot.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_stat(key: usize) -> f64 {
    run(|c| stat(c, key))
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_answer_buffer() -> *mut u16 {
    HOST.with_borrow_mut(|h| h.answer.as_mut_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_remember(source_bar: usize) -> bool {
    HOST.with_borrow_mut(|h| {
        h.run
            .as_mut()
            .is_some_and(|c| bridge::remember(c, &h.answer, 1, source_bar))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_remember_set(len: usize) -> bool {
    len >= 2
        && HOST.with_borrow_mut(|h| {
            h.run
                .as_mut()
                .is_some_and(|c| bridge::remember(c, &h.answer, len, 0))
        })
}

#[unsafe(no_mangle)]
pub extern "C" fn chain_answer(slot: u8, len: usize) -> bool {
    HOST.with_borrow_mut(|h| {
        h.run
            .as_mut()
            .is_some_and(|c| bridge::answer(c, slot, &h.answer, len))
    })
}
