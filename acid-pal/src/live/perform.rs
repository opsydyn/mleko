//! A native, human-operated performance. External transport is always opt-in.
use super::{Result, Score};
use crate::midi_cli::Target;
use acid_pal::{
    clock::Plan,
    performance::{Feed, Timing},
};
use std::{
    path::PathBuf,
    time::{Duration, Instant},
};

#[derive(clap::Args)]
pub(crate) struct Perform {
    /// Score JSON. The local synth plays the Evolution voice.
    input: PathBuf,
    #[arg(long, default_value_t = 1)]
    loops: usize,
    /// Exact destination from ports.
    #[arg(long)]
    pub port: String,
    /// Exact mono JACK audio destination (e.g. system:playback_1).
    #[cfg(feature = "jack")]
    #[arg(long)]
    pub audio_port: String,
    /// Stop both outputs on a JACK xrun or a callback delayed by a whole clock pulse.
    #[cfg(feature = "jack")]
    #[arg(long)]
    pub strict_clock: bool,
    #[command(flatten)]
    target: Target,
    /// Send Start, 24 straight clocks per beat and Stop with the notes.
    #[arg(long)]
    clock: bool,
    /// Send Start, Clock and Stop alone to a receiver playing its own pattern.
    #[arg(long, conflicts_with_all=["clock","profile","channel","hit","controls"])]
    clock_only: bool,
    /// Negative advances the MIDI stream. Positive delays it relative to audio.
    #[arg(long, default_value_t=0, allow_hyphen_values=true,value_parser=clap::value_parser!(i32).range(-96000..=96000))]
    pub midi_offset_frames: i32,
    /// Defaults to 512 on CPAL. On JACK use the running server's period.
    #[arg(long,value_parser=clap::value_parser!(u32).range(1..=8192))]
    pub buffer_frames: Option<u32>,
}

impl Perform {
    pub fn run(self) -> Result<()> {
        let feed = if self.clock_only {
            Feed::ClockOnly
        } else {
            Feed::Notes {
                route: self.target.route()?,
                clock: self.clock,
            }
        };
        let score = crate::load(&self.input)?;
        #[cfg(feature = "jack")]
        use super::jack_output::perform;
        #[cfg(not(feature = "jack"))]
        use super::portable::perform;
        perform(&self, &score, feed)
    }

    pub fn plan(&self, score: &Score, rate: u32) -> Result<Plan> {
        Ok(Plan::new(score, self.loops, rate)?.with_evolution_voice())
    }
}

/// Local to the callback. Do all formatting and reporting after deactivation.
#[derive(Default)]
pub(super) struct Meter {
    origin: Option<Instant>,
    last: Option<Instant>,
    elapsed: Duration,
    frames: u64,
    final_start: u64,
    max_gap: Duration,
    min_frames: u32,
    max_frames: u32,
    last_frames: u32,
    gaps: u64,
    max_fill: Duration,
    slow: u64,
    pub periods: u64,
}

impl Meter {
    #[cfg(feature = "jack")]
    pub fn missed_pulse(&self, now: Instant, rate: u32, pulse: Duration) -> bool {
        self.last.is_some_and(|last| {
            let gap = now.duration_since(last);
            let period_ns = (u64::from(self.last_frames) * 1_000_000_000).div_ceil(u64::from(rate));
            gap >= pulse + Duration::from_nanos(period_ns)
        })
    }

    pub fn record(&mut self, start: Instant, frames: u32, rate: u32) {
        self.elapsed = start.duration_since(*self.origin.get_or_insert(start));
        if let Some(last) = self.last.replace(start) {
            let gap = start.duration_since(last);
            self.max_gap = self.max_gap.max(gap);
            if gap.as_nanos() * u128::from(rate) > u128::from(self.last_frames) * 2_000_000_000 {
                self.gaps += 1;
            }
        }
        self.last_frames = frames;
        if self.periods == 0 || frames < self.min_frames {
            self.min_frames = frames;
        }
        self.max_frames = self.max_frames.max(frames);
        self.final_start = self.frames;
        self.frames += u64::from(frames);
        self.periods += 1;
        let fill = start.elapsed();
        self.max_fill = self.max_fill.max(fill);
        if fill.as_nanos() * u128::from(rate) > u128::from(frames) * 1_000_000_000 {
            self.slow += 1;
        }
    }

    pub fn report(&self, t: Timing, sent: usize, xruns: u64) {
        let phase = self.elapsed.as_secs_f64() - self.final_start as f64 / f64::from(t.rate);
        println!(
            "rate={} audio_start={} midi_start={} frames={} packets={} expected_packets={} callbacks={} min_frames={} max_frames={} gaps_over_2x={} max_fill_us={:.3} over_budget={} max_gap_ms={:.3} callback_phase_ms={:.3} reported_xruns={xruns}",
            t.rate,
            t.audio_start,
            t.midi_start,
            t.music_frames,
            sent,
            t.packets,
            self.periods,
            self.min_frames,
            self.max_frames,
            self.gaps,
            self.max_fill.as_secs_f64() * 1e6,
            self.slow,
            self.max_gap.as_secs_f64() * 1000.,
            phase * 1000.
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Args, Command};
    use clap::Parser;

    fn parse(extra: &[&str]) -> Option<Perform> {
        let mut args = vec!["acid-pal", "perform", "x.json", "--port", "dest"];
        #[cfg(feature = "jack")]
        args.extend(["--audio-port", "out"]);
        args.extend_from_slice(extra);
        let Command::Perform(options) = Args::try_parse_from(args).ok()?.command else {
            return None;
        };
        Some(options)
    }

    #[test]
    fn clock_only_excludes_note_and_controller_routes() {
        assert!(parse(&["--clock-only"]).unwrap().clock_only);
        for args in [
            vec!["--profile", "s-1"],
            vec!["--controls"],
            vec!["--clock"],
            vec!["--channel", "3"],
            vec!["--hit", "kick"],
        ] {
            let mut opts = vec!["--clock-only"];
            opts.extend(args);
            assert!(parse(&opts).is_none());
        }
        let defaults = parse(&["--channel", "3"]).unwrap();
        assert!(!defaults.clock_only && !defaults.clock);
        assert_eq!(defaults.midi_offset_frames, 0);
        assert!(parse(&["--channel", "3", "--buffer-frames", "0"]).is_none());
    }
}
