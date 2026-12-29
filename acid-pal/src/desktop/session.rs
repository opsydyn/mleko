//! Control-thread state. Only the owning window can select a local file.
use super::export::{self, Export};
use acid_pal::{
    score::{self, Score, Step, Wave},
    studio::{self, Holds, Panel, Take},
};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs::File,
    io::Read,
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering::Relaxed},
    },
    time::{Duration, Instant},
};

#[derive(Debug, thiserror::Error)]
pub(super) enum Error {
    #[error(transparent)]
    Score(#[from] score::Error),
    #[error("File error. {0}")]
    File(#[from] std::io::Error),
    #[error("WAV error. {0}")]
    Wav(#[from] hound::Error),
    #[error("Output error. {0}")]
    Device(#[from] cpal::Error),
    #[error("{0}")]
    Input(&'static str),
}

pub(super) enum Picker {
    Open,
    Save,
    Score,
    Wav,
}

#[derive(Clone, Copy, PartialEq, Default, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Mode {
    #[default]
    Live,
    Record,
    Replay,
}

pub(super) fn read_file(path: &Path) -> Result<String, Error> {
    if !path.is_file()
        || !path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    {
        return Err(Error::Input("Choose a local ACID PAL score or take JSON."));
    }
    let mut text = String::new();
    File::open(path)?
        .take(studio::MAX_TAKE_BYTES as u64 + 1)
        .read_to_string(&mut text)?;
    if text.len() > studio::MAX_TAKE_BYTES {
        return Err(Error::Input("Choose a take up to 8 MiB."));
    }
    Ok(text)
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum Request {
    Poll {},
    Open {},
    Demo {},
    Save {},
    Wav {},
    Discard {
        confirmed: bool,
    },
    Play {
        #[serde(default)]
        mode: Mode,
    },
    Oscillator {
        wave: Wave,
    },
    Period {
        frames: u32,
    },
    Bar {
        bar: usize,
    },
    WriteStep {
        epoch: u64,
        revision: String,
        bar: usize,
        step: usize,
        value: Step,
    },
    Undo {
        epoch: u64,
        revision: String,
    },
    SaveScore {},
    Edit {
        epoch: u64,
        index: usize,
        // Missing a value is a malformed edit. Only an explicit null releases a lane.
        #[serde(deserialize_with = "Deserialize::deserialize")]
        value: Option<f64>,
    },
    Reset {
        epoch: u64,
    },
    Stop {},
}

/// A new epoch invalidates gestures on a different score or replay layer.
/// Within an epoch the control thread merges single-lane edits in arrival order.
#[derive(Clone, Copy, Default, Serialize, PartialEq, Debug)]
pub(super) struct Controls {
    pub epoch: u64,
    pub version: u64,
    pub held: Holds,
}

/// Both windows display the latest requested value for a hold and the same
/// sampled value for an automatic lane. Only snapshot() drains the meters.
#[cfg(any(target_os = "macos", test))]
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Dials {
    pub controls: Controls,
    pub values: [f64; 5],
}

impl Controls {
    fn replace(&mut self, held: Holds) {
        self.held = held;
        self.version += 1;
        self.epoch += 1;
    }
}

#[derive(Default)]
struct Notifications {
    failed: AtomicBool,
    rt_denied: AtomicBool,
    xruns: AtomicU64,
    drain_us: AtomicU64,
}

struct Live {
    _stream: cpal::Stream,
    last_progress: Instant,
    seen: u64,
    drain: Option<Instant>,
}

#[derive(Clone, Copy)]
struct Undo {
    bar: usize,
    step: usize,
    value: Step,
}

pub(super) struct Session {
    serial: u64,
    wave: Wave,
    period: u32,
    bar: Option<usize>,
    undo: Vec<Undo>,
    controls: Controls,
    before_replay: Option<Holds>,
    score: Score,
    name: String,
    device: String,
    requested: u32,
    panel: Panel,
    notices: Arc<Notifications>,
    live: Option<Live>,
    phase: &'static str,
    take: Option<Arc<Take>>,
    unsaved: bool,
    mode: Mode,
    notice: &'static str,
    export: Option<Export>,
}

impl Session {
    pub(super) fn new() -> Result<Self, Error> {
        Self::load("Pressure Evolution".into(), studio::EVOLUTION)
    }

    fn load(name: String, text: &str) -> Result<Self, Error> {
        #[derive(Deserialize)]
        struct Header {
            format: Option<serde::de::IgnoredAny>,
        }
        let header: Header = serde_json::from_str(text).map_err(score::Error::from)?;
        let (score, take) = if header.format.is_some() {
            let take = Take::parse(text)?;
            (take.score().clone(), Some(Arc::new(take)))
        } else {
            if text.len() > 1024 * 1024 {
                return Err(Error::Input("Choose a score up to 1 MiB."));
            }
            (Score::parse(text)?, None)
        };
        // An idle panel needs the initial settings and notes, never a device.
        let (_, panel) = studio::prepare(&score, score.wave(), 48000, 1, [None; 5])?;
        Ok(Self {
            serial: 0,
            wave: score.wave(),
            period: 512,
            bar: None,
            undo: Vec::new(),
            controls: Controls::default(),
            before_replay: None,
            score,
            panel,
            name,
            device: String::new(),
            requested: 0,
            notices: Arc::default(),
            live: None,
            phase: "ready",
            take,
            unsaved: false,
            mode: Mode::Live,
            notice: "",
            export: None,
        })
    }

    fn open(path: &Path) -> Result<Self, Error> {
        let text = read_file(path)?;
        let name = path
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        Self::load(name, &text)
    }

    fn current_take(&self) -> Result<&Arc<Take>, Error> {
        self.take
            .as_ref()
            .ok_or(Error::Input("Record or open a take first."))
    }

    fn load_session(&mut self, mut next: Self) {
        next.serial = self.serial;
        next.period = self.period;
        next.controls = self.controls;
        next.controls.replace([None; 5]);
        *self = next;
    }

    fn begin_replay(&mut self) {
        self.before_replay = Some(self.controls.held);
        self.controls.replace([None; 5]);
    }

    fn restore_controls(&mut self) {
        if let Some(held) = self.before_replay.take() {
            self.controls.replace(held);
        }
    }

    fn publish(&mut self, epoch: u64, held: Holds) -> Result<(), Error> {
        if epoch != self.controls.epoch {
            return Err(Error::Input(
                "The performance changed. Try the control again.",
            ));
        }
        self.panel.set(held)?;
        self.controls.held = held;
        self.controls.version += 1;
        Ok(())
    }

    pub(super) fn edit(
        &mut self,
        epoch: u64,
        index: usize,
        value: Option<f64>,
    ) -> Result<(), Error> {
        let mut held = self.controls.held;
        *held
            .get_mut(index)
            .ok_or(Error::Input("Unknown control."))? = value;
        self.publish(epoch, held)
    }

    #[cfg(any(target_os = "macos", test))]
    pub(super) fn dials(&self) -> Dials {
        let meter = self.panel.last_read();
        Dials {
            controls: self.controls,
            values: std::array::from_fn(|i| self.controls.held[i].unwrap_or(meter.values[i])),
        }
    }

    pub(super) fn stop(&mut self) {
        if let Some(job) = &self.export {
            job.cancel();
        }
        if self.live.is_some() {
            self.phase = "stopping";
            self.panel.stop();
        }
    }

    fn start(&mut self, frames: u32, wave: Wave, mode: Mode) -> Result<(), Error> {
        if !matches!(frames, 256 | 512) {
            return Err(Error::Input("Choose 256 or 512 frames."));
        }
        let device = cpal::default_host()
            .default_output_device()
            .ok_or(Error::Input(
                "No default audio output. Connect a device and press Play.",
            ))?;
        let config = device.default_output_config()?;
        if config.sample_format() != cpal::SampleFormat::F32 {
            return Err(Error::Input("Select a float32 audio output and try again."));
        }
        let rate = config.sample_rate();
        let channels = usize::from(config.channels());
        let held = self.controls.held;
        let (mut output, panel) = match mode {
            Mode::Live => studio::prepare(&self.score, wave, rate, channels, held)?,
            Mode::Record => studio::record(&self.score, wave, rate, channels, held)?,
            Mode::Replay => self.current_take()?.replay(rate, channels)?,
        };
        let label = device.description()?.name().to_owned();
        let mut config = config.config();
        config.buffer_size = cpal::BufferSize::Fixed(frames);
        let notices = Arc::new(Notifications::default());
        let timing = notices.clone();
        let errors = notices.clone();
        let stream = device.build_output_stream(
            config,
            move |samples: &mut [f32], info| {
                let stamp = info.timestamp();
                let latency = stamp.playback.duration_since(stamp.callback).as_micros() as u64;
                let period = (samples.len() / channels) as u64 * 1_000_000 / u64::from(rate);
                timing
                    .drain_us
                    .store(latency.saturating_add(period), Relaxed);
                output.fill(samples);
            },
            move |error| match error.kind() {
                cpal::ErrorKind::Xrun => {
                    errors.xruns.fetch_add(1, Relaxed);
                }
                cpal::ErrorKind::RealtimeDenied => errors.rt_denied.store(true, Relaxed),
                _ => errors.failed.store(true, Relaxed),
            },
            None,
        )?;
        stream.play()?;
        if mode == Mode::Replay {
            self.begin_replay();
        }
        self.device = label;
        self.notices = notices;
        self.panel = panel;
        self.requested = frames;
        self.live = Some(Live {
            _stream: stream,
            last_progress: Instant::now(),
            seen: 0,
            drain: None,
        });
        self.phase = "playing";
        self.mode = mode;
        self.notice = "";
        Ok(())
    }

    // The display follows the audio clock during playback. When stopped,
    // browsing a bar changes only the editor, never the transport origin.
    fn position(&self) -> studio::Position {
        let mut pos = self.panel.position();
        if self.live.is_none() {
            if let Some(bar) = self.bar {
                pos.bar = bar;
                pos.step = 1;
                pos.pattern = self.score.order()[bar - 1];
            }
            pos.notes = self.score.patterns()[pos.pattern - 1].steps;
        }
        pos
    }

    fn write_step(
        &mut self,
        epoch: u64,
        revision: &str,
        change: Undo,
        undo: bool,
    ) -> Result<(), Error> {
        if self.take.is_some() {
            return Err(Error::Input(
                "Save and clear the take before editing notes.",
            ));
        }
        if epoch != self.controls.epoch
            || revision != self.score.revision().to_string()
            || (!undo && change.bar != self.position().bar)
        {
            return Err(Error::Input("The pattern changed. Select the step again."));
        }
        let next = self.score.replace_step(
            self.score.revision(),
            change.bar,
            change.step,
            change.value,
        )?;
        let pattern = self.score.order()[change.bar - 1];
        let old = self.score.patterns()[pattern - 1].steps[change.step - 1];
        if old == change.value {
            return Ok(());
        }
        if undo {
            self.undo.pop();
        } else {
            self.undo.push(Undo {
                value: old,
                ..change
            });
        }
        self.score = next;
        self.bar = Some(change.bar);
        self.notice = "";
        Ok(())
    }

    #[cfg(target_os = "macos")]
    pub(super) fn needs_poll(&self) -> bool {
        self.live.is_some() || self.export.is_some()
    }

    fn apply(
        &mut self,
        request: Request,
        pick: impl FnOnce(Picker) -> Result<Option<PathBuf>, Error>,
    ) -> Result<bool, Error> {
        match request {
            Request::Poll {} => {}
            Request::Stop {} => self.stop(),
            Request::Edit {
                epoch,
                index,
                value,
            } => self.edit(epoch, index, value)?,
            Request::Reset { epoch } => self.publish(epoch, [None; 5])?,
            _ if self.live.is_some() || self.export.is_some() => {
                return Err(Error::Input("Stop before changing the score or output."));
            }
            Request::Open {}
            | Request::Demo {}
            | Request::Play {
                mode: Mode::Record, ..
            } if self.unsaved => {
                return Err(Error::Input("Save or discard the current take first."));
            }
            Request::Open {} | Request::Demo {} if !self.undo.is_empty() => {
                return Err(Error::Input("Save the score or undo the edits first."));
            }
            Request::Oscillator { wave } => self.wave = wave,
            Request::Period { frames } => {
                if !matches!(frames, 256 | 512) {
                    return Err(Error::Input("Choose 256 or 512 frames."));
                }
                self.period = frames;
            }
            Request::Bar { bar } => {
                if !(1..=self.score.bars()).contains(&bar) {
                    return Err(Error::Input("Unknown bar."));
                }
                self.bar = Some(bar);
                self.notice = "";
            }
            Request::WriteStep {
                epoch,
                revision,
                bar,
                step,
                value,
            } => {
                self.write_step(epoch, &revision, Undo { bar, step, value }, false)?;
            }
            Request::Undo { epoch, revision } => {
                let change = self
                    .undo
                    .last()
                    .copied()
                    .ok_or(Error::Input("No step to undo."))?;
                self.write_step(epoch, &revision, change, true)?;
            }
            Request::SaveScore {} => {
                if let Some(path) = pick(Picker::Score)? {
                    export::save_score(&self.score, &path)?;
                    self.undo.clear();
                    self.notice = "Score saved to a new file.";
                }
            }
            Request::Open {} => {
                if let Some(path) = pick(Picker::Open)? {
                    self.load_session(Self::open(&path)?);
                    return Ok(true);
                }
            }
            Request::Demo {} => {
                self.load_session(Self::new()?);
                return Ok(true);
            }
            Request::Save {} => {
                let take = self.current_take()?;
                if let Some(path) = pick(Picker::Save)? {
                    export::save(take, &path)?;
                    self.unsaved = false;
                    self.notice = "Take saved with its score and automation.";
                }
            }
            Request::Wav {} => {
                let take = self.current_take()?;
                if let Some(path) = pick(Picker::Wav)? {
                    self.export = Some(Export::start(take.clone(), path)?);
                    self.notice = "";
                }
            }
            Request::Discard { confirmed } => {
                if !confirmed {
                    return Err(Error::Input("Confirm discard first."));
                }
                self.take = None;
                self.unsaved = false;
                self.notice = "Take cleared. The score is still loaded.";
            }
            Request::Play { mode } => {
                self.start(self.period, self.wave, mode)?;
                self.bar = None;
            }
        }
        Ok(false)
    }

    fn snapshot(&mut self, loaded: bool, mut error: Option<String>) -> Value {
        if self.export.as_ref().is_some_and(Export::finished)
            && let Some(job) = self.export.take()
        {
            match job.join() {
                Ok(()) => self.notice = "Exported a 24-bit mono WAV at the recorded rate.",
                Err(err) => error = Some(err.to_string()),
            }
        }
        let meter = self.panel.read();
        if let Some(live) = &mut self.live {
            let now = Instant::now();
            if meter.callbacks != live.seen {
                live.last_progress = now;
                live.seen = meter.callbacks;
            }
            if meter.finished {
                let us = self.notices.drain_us.load(Relaxed).min(2_000_000);
                live.drain.get_or_insert(now + Duration::from_micros(us));
            }
            if self.notices.failed.load(Relaxed)
                || now.duration_since(live.last_progress) > Duration::from_secs(3)
            {
                self.live = None;
                self.phase = "fault";
                error = Some(
                    "Audio output stopped. Check the device and press Play to restart.".into(),
                );
            } else if live.drain.is_some_and(|end| now >= end) {
                self.phase = if self.phase == "stopping" {
                    "stopped"
                } else {
                    "complete"
                };
                self.live = None;
                if self.mode == Mode::Record {
                    match self.panel.take() {
                        Some(Ok(take)) => {
                            self.take = Some(Arc::new(take));
                            self.unsaved = true;
                            self.notice =
                                "Recorded. Replay the take or save it before recording again.";
                        }
                        _ => error = Some("Recording incomplete. Previous take kept.".into()),
                    }
                }
            }
        }
        if self.live.is_none() {
            self.restore_controls();
        }
        json!({
            "controls":self.controls,
            "phase":self.phase, "name":self.name, "loaded":loaded, "error":error,
            "mode":self.mode, "notice":self.notice, "unsaved":self.unsaved, "exporting":self.export.is_some(),
            "take":self.take.as_ref().map(|t| json!({"rate":t.rate(),"frames":t.frames(),"wave":t.wave(),"moves":t.move_count()})),
            "bpm":self.score.bpm(), "bars":self.score.bars(), "wave":self.wave,
            "period":self.period, "dirty":!self.undo.is_empty(), "host_clock":cfg!(target_os="macos"),
            "swing":self.score.swing(), "revision":self.score.revision().to_string(),
            "locked":self.score.locked(), "position":self.position(),
            "meter":meter, "device":self.device, "requested":self.requested,
            "rate":self.panel.rate, "frames":self.panel.frames,
            "xruns":self.notices.xruns.load(Relaxed), "rt_denied":self.notices.rt_denied.load(Relaxed)
        })
    }

    pub(super) fn dispatch(
        &mut self,
        raw: &str,
        pick: impl FnOnce(Picker) -> Result<Option<PathBuf>, Error>,
    ) -> String {
        let request = (raw.len() <= 1024)
            .then(|| serde_json::from_str(raw).ok())
            .flatten();
        let result = request
            .ok_or(Error::Input("Invalid studio command."))
            .and_then(|r| self.apply(r, pick));
        let mut snapshot = match result {
            Ok(loaded) => self.snapshot(loaded, None),
            Err(error) => self.snapshot(false, Some(error.to_string())),
        };
        self.serial += 1;
        snapshot["serial"] = json!(self.serial);
        snapshot.to_string()
    }

    // Whitelist the measurements. The panel snapshot also contains device
    // names, filenames and musical data which must stay out of this report.
    pub(super) fn timing_report(&self) -> Value {
        let m = self.panel.last_read();
        json!({
            "version": 1, "phase": self.phase, "rate": self.panel.rate,
            "requested_frames": self.requested, "min_frames": m.min_frames,
            "max_frames": m.max_frames, "expected_frames": self.panel.frames,
            "rendered_frames": m.frame, "callbacks": m.callbacks,
            "reported_xruns": self.notices.xruns.load(Relaxed),
            "rt_denied": self.notices.rt_denied.load(Relaxed),
            "over_budget": m.over_budget, "gaps_over_2x": m.long_gaps,
            "max_gap_us": m.max_gap_us, "max_fill_us": m.max_fill_us,
        })
    }

    pub(super) fn shutdown(&mut self) {
        if let Some(job) = self.export.take() {
            job.cancel();
            let _ = job.join();
        }
        if self.live.is_some() {
            self.panel.stop();
            let until = Instant::now() + Duration::from_millis(120);
            while Instant::now() < until && self.live.is_some() {
                self.snapshot(false, None);
                std::thread::sleep(Duration::from_millis(2));
            }
            self.live = None;
            self.phase = "stopped";
            self.restore_controls();
        }
    }

    #[cfg(target_os = "macos")]
    pub(super) fn close_warning(&self) -> Option<&'static str> {
        if !self.undo.is_empty() {
            Some(
                "Closing will discard unsaved pattern edits and any unsaved performance. Cancel to save first.",
            )
        } else if self.unsaved || (self.live.is_some() && self.mode == Mode::Record) {
            Some("Closing will discard your unsaved performance. Cancel to save it first.")
        } else if self.export.is_some() {
            Some("Closing will cancel the WAV export.")
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn both_windows_edit_and_release_each_lane_independently() {
        let mut host = Session::new().unwrap();
        let initial = host.dials();
        let values = [745., 0.9, 0., 689.5, 1.];
        let mut expected = initial;
        for (round, order) in [[3, 2, 0, 4, 1], [0, 4, 1, 3, 2]].iter().enumerate() {
            for &index in order {
                let value = (round == 0).then_some(values[index]);
                expected.controls.held[index] = value;
                expected.controls.version += 1;
                expected.values[index] = value.unwrap_or(initial.values[index]);
                // Each control is held from one window and released from the other.
                if index % 2 == round {
                    host.edit(initial.controls.epoch, index, value).unwrap();
                } else {
                    let msg = json!({"kind":"edit","epoch":initial.controls.epoch,"index":index,"value":value});
                    let reply = host.dispatch(&msg.to_string(), |_| unreachable!());
                    let result: Value = serde_json::from_str(&reply).unwrap();
                    assert_eq!(result["controls"], json!(expected.controls));
                }
                assert_eq!(host.dials(), expected);
            }
        }
        for (index, invalid) in [f64::NAN, 1.1, -0.1, 1501., 101.].into_iter().enumerate() {
            assert!(host.edit(0, index, Some(invalid)).is_err());
            assert_eq!(host.dials(), expected);
        }
        host.publish(0, values.map(Some)).unwrap();
        host.dispatch(r#"{"kind":"reset","epoch":0}"#, |_| unreachable!());
        assert_eq!(host.dials().controls.held, [None; 5]);
        assert_eq!(host.dials().values, initial.values);
    }

    #[test]
    fn delayed_gestures_cannot_leak_across_replay_or_load() {
        let mut host = Session::new().unwrap();
        let live = [400., 0.8, 0.3, 708., 0.1];
        host.publish(0, live.map(Some)).unwrap();
        host.begin_replay();
        assert_eq!(host.dials().controls.held, [None; 5]);
        assert!(host.edit(0, 0, Some(500.)).is_err());
        host.edit(1, 3, Some(600.)).unwrap();
        host.restore_controls();
        assert_eq!(host.dials().values, live);
        assert!(host.publish(1, [None; 5]).is_err());
        host.dispatch(r#"{"kind":"demo"}"#, |_| unreachable!());
        assert!(host.edit(2, 0, Some(700.)).is_err());
        assert_eq!(host.dials().controls.held, [None; 5]);
    }

    #[test]
    fn edits_are_atomic_versioned_and_apply_to_repeated_patterns() {
        let mut session = Session::new().unwrap();
        let before = session.position();
        let repeated = session
            .score
            .order()
            .iter()
            .enumerate()
            .skip(1)
            .find(|(_, n)| **n == before.pattern)
            .map(|(i, _)| i + 1)
            .unwrap();
        let (index, mut value) = before
            .notes
            .into_iter()
            .enumerate()
            .find(|(_, n)| matches!(n, Step::Note { .. }))
            .unwrap();
        if let Step::Note { ref mut accent, .. } = value {
            *accent = !*accent;
        }
        let msg = json!({"kind":"write_step","bar":1,"step":index+1,"value":value,
                         "epoch":0,"revision":"0"})
        .to_string();
        let send = |s: &mut Session, text: &str| -> Value {
            serde_json::from_str(&s.dispatch(text, |_| unreachable!())).unwrap()
        };
        let accepted = send(&mut session, &msg);
        assert_eq!(accepted["error"], Value::Null);
        assert!(accepted["dirty"] == true && accepted["revision"] == "1");
        assert!(send(&mut session, &msg)["error"].is_string());
        assert!(send(&mut session, r#"{"kind":"demo"}"#)["error"].is_string());
        let other = send(
            &mut session,
            &json!({"kind":"bar","bar":repeated}).to_string(),
        );
        assert_eq!(other["position"]["notes"][index], json!(value));
        let undone = send(&mut session, r#"{"kind":"undo","epoch":0,"revision":"1"}"#);
        assert_eq!(undone["dirty"], false);
        assert_eq!(undone["revision"], "2");
        assert_eq!(session.position().notes, before.notes);
        assert_eq!(session.position().bar, 1);
        let bad =
            json!({"kind":"write_step","bar":1,"step":1,"value":"tie","epoch":0,"revision":"2"});
        assert!(send(&mut session, &bad.to_string())["error"].is_string());
        assert_eq!(session.score.revision(), 2);
        assert_eq!(session.position().notes, before.notes);
        assert!(send(&mut session, r#"{"kind":"period","frames":128}"#)["error"].is_string());
        send(&mut session, r#"{"kind":"period","frames":256}"#);
        let reloaded = send(&mut session, r#"{"kind":"demo"}"#);
        assert_eq!(reloaded["period"], 256);
        assert!(reloaded["serial"].as_u64().unwrap() > accepted["serial"].as_u64().unwrap());
        assert!(send(&mut session, &msg)["error"].is_string());
    }

    #[test]
    fn commands_cannot_choose_paths_or_bypass_validation() {
        let mut session = Session::new().unwrap();
        for raw in [
            r#"{"kind":"open","path":"/tmp/score.json"}"#,
            r#"{"kind":"play","frames":128,"wave":"saw"}"#,
            r#"{"kind":"edit","epoch":0,"index":0}"#,
            r#"{"kind":"edit","epoch":0,"index":0,"value":6001}"#,
            r#"{"kind":"edit","epoch":0,"index":5,"value":null}"#,
            r#"{"kind":"set","held":[60,null,0.2,0,null]}"#,
            r#"{"kind":"set","held":[1]}"#,
            &format!(r#"{{"kind":"open"}}{}"#, " ".repeat(1024)),
        ] {
            let reply = session.dispatch(raw, |_| panic!("unexpected picker"));
            let reply: Value = serde_json::from_str(&reply).unwrap();
            assert!(reply["error"].is_string());
            assert_eq!(reply["phase"], "ready");
            assert_eq!(reply["requested"], 0);
        }
    }

    #[test]
    fn picker_cancellation_and_read_errors_keep_the_current_score() {
        let mut session = Session::new().unwrap();
        let baseline = session.snapshot(false, None);
        let open = r#"{"kind":"open"}"#;
        let canceled = session.dispatch(open, |_| Ok(None));
        let mut unchanged: Value = serde_json::from_str(&canceled).unwrap();
        unchanged.as_object_mut().unwrap().remove("serial");
        assert_eq!(unchanged, baseline);
        let failed = session.dispatch(open, |_| Ok(Some(PathBuf::from("invalid.txt"))));
        assert!(serde_json::from_str::<Value>(&failed).unwrap()["error"].is_string());
        assert_eq!(session.snapshot(false, None), baseline);
    }
}

#[cfg(test)]
mod timing;
