//! Offline commands use the same validated route as the live backends.
use crate::{Result, load};
use acid_pal::{
    clock::Plan,
    midi::{PPQN, PROFILES, Route},
};
use clap::{Args, Subcommand};
use serde_json::json;
use std::{
    fs::File,
    io::{self, Write},
    path::PathBuf,
};

#[derive(Args)]
pub(crate) struct Target {
    /// generic, t-8 (bass), s-1, t-8-rhythm or tr-6s.
    #[arg(long, default_value = "generic")]
    profile: String,
    /// Override the receiver's chart default. Required for generic MIDI.
    #[arg(long)]
    channel: Option<u8>,
    /// Drum profiles only. Choose kick, snare, tom, clap, closed-hat or open-hat.
    #[arg(long)]
    hit: Option<String>,
    /// S-1 only. Send filter frequency, resonance, envelope depth and decay CCs.
    #[arg(long)]
    controls: bool,
}
impl Target {
    pub(crate) fn route(&self) -> Result<Route> {
        Ok(Route::new(
            &self.profile,
            self.channel,
            self.hit.as_deref(),
            self.controls,
        )?)
    }
}

#[derive(Args)]
pub(crate) struct Source {
    /// Validated score JSON, including scores from a studio ZIP.
    input: PathBuf,
    #[command(flatten)]
    target: Target,
    #[arg(long, default_value_t = 1)]
    loops: usize,
}

#[derive(Subcommand)]
pub(crate) enum Command {
    /// List the supported routes, default receive channels and mappings.
    Profiles,
    /// Check a route offline. Print JSON with message counts and optional timeline.
    Plan {
        #[command(flatten)]
        source: Source,
        /// Include Start, straight 24 PPQN Clock and Stop.
        #[arg(long)]
        clock: bool,
        /// Include all scheduled ticks, frames, nanoseconds and message bytes.
        #[arg(long)]
        events: bool,
        #[arg(long, default_value_t = 48000)]
        rate: u32,
    },
    /// Write a new type 0 MIDI file with tempo and bar length, without transport messages.
    Export {
        #[command(flatten)]
        source: Source,
        output: PathBuf,
    },
}

impl Command {
    pub(crate) fn run(self) -> Result<()> {
        let (source, rate, clock, events) = match self {
            Self::Profiles => {
                println!("{}", serde_json::to_string_pretty(PROFILES)?);
                return Ok(());
            }
            Self::Export { source, output } => {
                let route = source.target.route()?;
                let score = load(&source.input)?;
                let bytes = route.score_smf(&score, source.loops)?;
                File::create_new(&output)?.write_all(&bytes)?;
                println!(
                    "revision={} bars={} ppqn={PPQN} bytes={} output={}",
                    score.revision(),
                    score.bars() * source.loops,
                    bytes.len(),
                    output.display()
                );
                return Ok(());
            }
            Self::Plan {
                source,
                rate,
                clock,
                events,
            } => (source, rate, clock, events),
        };
        let route = source.target.route()?;
        let score = load(&source.input)?;
        let plan = Plan::new(&score, source.loops, rate)?;
        let messages = route.sequence(&plan, clock);
        let count = |status| {
            messages
                .iter()
                .filter(|p| p.bytes()[0] & 0xf0 == status)
                .count()
        };
        let mut report = json!({
            "route":route,"revision":score.revision(),"bpm":plan.bpm(),"swing":score.swing(),
            "bars":score.bars()*source.loops,"rate":rate,"frames":plan.frames(),"ppqn":PPQN,
            "transport":clock, "clocks":messages.iter().filter(|p|p.bytes()==[0xf8]).count(),
            "messages":messages.len(),"note_ons":count(0x90),"note_offs":count(0x80),"controllers":count(0xb0),
        });
        if events {
            report["events"] = serde_json::Value::Array(
                messages
                    .iter()
                    .map(|p| {
                        json!({
                            "tick":p.tick,"frame":p.frame,"ns":p.at.as_nanos(),"bytes":p.bytes()
                        })
                    })
                    .collect(),
            );
        }
        let mut out = io::BufWriter::new(io::stdout().lock());
        serde_json::to_writer(&mut out, &report)?;
        writeln!(out)?;
        out.flush()?;
        Ok(())
    }
}
