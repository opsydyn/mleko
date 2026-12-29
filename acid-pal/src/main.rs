use acid_pal::{
    Transport,
    clock::Plan,
    score::{Curve, Phrase, Score, Wave},
};
use clap::{Parser, Subcommand};
use std::{
    error::Error,
    fs::{self, File},
    io::{BufWriter, Write},
    path::{Path, PathBuf},
    time::Instant,
};

mod branch;
#[cfg(not(target_arch = "wasm32"))]
mod history_cli;
#[cfg(feature = "live")]
mod live;
mod mcp;
mod midi_cli;
mod parity;

type Result<T> = std::result::Result<T, Box<dyn Error>>;

#[derive(Parser)]
#[command(version, about = "ACID PAL • local monophonic acid sequencer")]
struct Args {
    #[command(subcommand)]
    command: Command,
}

#[derive(clap::Args)]
struct Audition {
    #[arg(long, default_value_t = 1)]
    loops: usize,
    /// Replay a Pressure.motion.json performance over its matching line.
    #[arg(long)]
    motion: Option<PathBuf>,
    /// Override the oscillator for this take only.
    #[arg(long, value_parser = parse_wave, value_name = "saw|square")]
    wave: Option<Wave>,
    /// Use the optional voicing fitted to Din Sync's TB-303 test notes.
    #[arg(long)]
    fitted: bool,
    /// Use the Evolution voice with the coupled accent and integrated slide.
    #[arg(long, conflicts_with = "fitted")]
    evolution: bool,
}

fn parse_wave(s: &str) -> std::result::Result<Wave, &'static str> {
    match s {
        "saw" => Ok(Wave::Saw),
        "square" => Ok(Wave::Square),
        _ => Err("expected saw or square"),
    }
}

impl Audition {
    fn plan(&self, score: &Score, rate: u32) -> Result<Plan> {
        let plan = Plan::new(score, self.loops, rate)?;
        let plan = match &self.motion {
            Some(path) => plan.with_motion(&fs::read_to_string(path)?)?,
            None => plan,
        };
        let plan = if self.evolution {
            plan.with_evolution_voice()
        } else if self.fitted {
            plan.with_fitted_voice()
        } else {
            plan
        };
        Ok(match self.wave {
            Some(wave) => plan.with_wave(wave),
            None => plan,
        })
    }
}

#[derive(Clone, Copy, clap::ValueEnum)]
enum Lane {
    Cutoff,
    Resonance,
    EnvMod,
    Decay,
    Accent,
}

#[derive(clap::Args)]
struct Span {
    input: PathBuf,
    output: PathBuf,
    #[arg(long)]
    first: usize,
    #[arg(long)]
    last: usize,
}

#[derive(Subcommand)]
enum Command {
    /// Serve a local project over MCP stdio or control agent access.
    #[command(subcommand)]
    Mcp(mcp::Command),
    /// Inspect device profiles and export MIDI without opening a port.
    #[command(subcommand)]
    Midi(midi_cli::Command),
    /// Manage a local composition project with named branches and replayable edits.
    Branch(branch::Branch),
    /// Checkpoint songs, audition proposals and replay human decisions locally.
    #[cfg(not(target_arch = "wasm32"))]
    History(history_cli::HistoryArgs),
    /// Transform one stored pattern and write a new score without a project.
    Transform {
        input: PathBuf,
        output: PathBuf,
        #[command(flatten)]
        edit: branch::Edit,
    },
    /// Capture or compare the deterministic native reference files.
    #[command(subcommand)]
    Parity(parity::Command),
    /// Validate the complete chain, including the loop seam.
    Check { input: PathBuf },
    /// Name an inclusive bar range. Use --clear to remove an exact label.
    Section {
        #[command(flatten)]
        span: Span,
        #[arg(long)]
        expect: u64,
        #[arg(long, required_unless_present = "clear")]
        name: Option<String>,
        #[arg(long, conflicts_with = "name")]
        clear: bool,
    },
    /// Exchange the named span starting at this bar with its neighbour.
    MoveSection {
        input: PathBuf,
        output: PathBuf,
        #[arg(long)]
        expect: u64,
        #[arg(long)]
        first: usize,
        #[arg(long, value_parser = ["earlier", "later"])]
        direction: String,
    },
    /// Repeat a section immediately after itself, including all automation.
    DuplicateSection {
        input: PathBuf,
        output: PathBuf,
        #[arg(long)]
        expect: u64,
        #[arg(long)]
        first: usize,
    },
    /// Extract a validated loop as an editable score with local section markers.
    Clip(Span),
    /// Extract downbeat automation. Omit --lane to include all five.
    Phrase {
        #[command(flatten)]
        span: Span,
        #[arg(long, value_enum)]
        lane: Option<Lane>,
    },
    /// Repeat or trim a phrase across the selected bars.
    Paste {
        #[command(flatten)]
        span: Span,
        #[arg(long)]
        expect: u64,
        #[arg(long)]
        phrase: PathBuf,
    },
    /// Set the order of stored patterns, preserving downbeat automation.
    Arrange {
        input: PathBuf,
        output: PathBuf,
        #[arg(long)]
        expect: u64,
        #[arg(long, value_delimiter = ',', required = true, value_name = "1,1,2,3")]
        order: Vec<usize>,
        #[arg(long, default_value_t = 1)]
        repeat: usize,
    },
    /// Write selected knob lanes at one downbeat or ramp between two downbeats.
    Automate {
        input: PathBuf,
        output: PathBuf,
        #[arg(long)]
        expect: u64,
        #[arg(long)]
        first: usize,
        #[arg(long)]
        last: Option<usize>,
        #[arg(long)]
        cutoff: Option<f64>,
        #[arg(long, value_enum, default_value_t = Curve::Linear)]
        curve: Curve,
        #[arg(long)]
        resonance: Option<f64>,
        #[arg(long)]
        env_mod: Option<f64>,
        #[arg(long)]
        decay: Option<f64>,
        #[arg(long)]
        accent: Option<f64>,
    },
    /// Convert recorded knob targets at selected downbeats into editable score points.
    #[cfg(feature = "arrangement")]
    TakeScore {
        input: PathBuf,
        output: PathBuf,
        #[arg(long)]
        expect: u64,
        #[arg(long)]
        first: usize,
        #[arg(long)]
        last: usize,
    },
    /// Write a new revision with seeded octave, accent and gate changes.
    Mutate {
        input: PathBuf,
        output: PathBuf,
        #[arg(long)]
        expect: u64,
        #[arg(long)]
        seed: u64,
        #[arg(long, default_value_t = 15)]
        amount: u8,
    },
    /// Transpose every note by a signed number of semitones.
    Transpose {
        input: PathBuf,
        output: PathBuf,
        #[arg(long)]
        expect: u64,
        #[arg(long, allow_hyphen_values = true)]
        semitones: i8,
    },
    /// Render mono 24-bit PCM and measure the DSP separately from file I/O.
    Render {
        input: PathBuf,
        output: PathBuf,
        #[command(flatten)]
        audition: Audition,
        #[arg(long, default_value_t = 48000)]
        rate: u32,
    },
    #[cfg(feature = "live")]
    /// Play the chain on the default floating-point output.
    Play {
        input: PathBuf,
        /// Request a device period in frames. JACK requires the existing server period.
        #[arg(long, value_parser = clap::value_parser!(u32).range(1..=8192))]
        buffer_frames: Option<u32>,
        /// Start with a short queue even at 512 frames or less (less preparation time).
        #[arg(long)]
        stream: bool,
        #[command(flatten)]
        audition: Audition,
    },
    #[cfg(feature = "live")]
    /// Play Evolution and drive a MIDI receiver on one audio clock.
    Perform(live::Perform),
    #[cfg(feature = "live")]
    /// List MIDI output names.
    Ports,
    #[cfg(feature = "live")]
    /// Send notes to an exact port name. Add --clock for Start, 24 PPQN and Stop.
    Send {
        input: PathBuf,
        #[arg(long)]
        port: String,
        #[command(flatten)]
        target: midi_cli::Target,
        #[arg(long)]
        clock: bool,
        #[arg(long, default_value_t = 1)]
        loops: usize,
    },
}

fn load(input: &Path) -> Result<Score> {
    Ok(Score::parse(&fs::read_to_string(input)?)?)
}
fn save(score: Score, output: &Path) -> Result<()> {
    let document = score.json()?;
    writeln!(File::create_new(output)?, "{document}")?;
    println!("revision={} output={}", score.revision(), output.display());
    Ok(())
}

fn render(plan: Plan, output: &Path) -> Result<()> {
    let rate = plan.rate();
    let frames = plan.frames();
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: rate,
        bits_per_sample: 24,
        sample_format: hound::SampleFormat::Int,
    };
    let mut wav = hound::WavWriter::new(BufWriter::new(File::create_new(output)?), spec)?;
    let mut player = Transport::new(plan);
    let mut block = [0.0; 128];
    let mut times = Vec::with_capacity(frames.div_ceil(128) as usize);
    let mut peak = 0.0_f32;
    let mut energy = 0.0;
    let mut misses = 0;
    let start = Instant::now();
    while !player.finished() {
        let n = (frames - player.position()).min(128) as usize;
        let before = Instant::now();
        player.fill(&mut block[..n], 1);
        let ns = before.elapsed().as_nanos() as u64;
        times.push(ns);
        if ns * rate as u64 > n as u64 * 1_000_000_000 {
            misses += 1;
        }
        for &x in &block[..n] {
            if !x.is_finite() || x.abs() >= 1.0 {
                return Err("non-finite or clipped output".into());
            }
            peak = peak.max(x.abs());
            energy += f64::from(x).powi(2);
            wav.write_sample((x * 8_388_607.).round() as i32)?;
        }
    }
    wav.finalize()?;
    let elapsed = start.elapsed();
    times.sort_unstable();
    println!(
        "frames={frames} rate={rate} seconds={:.6} peak={peak:.6} rms={:.6} wall_ms={:.3}",
        frames as f64 / rate as f64,
        (energy / frames as f64).sqrt(),
        elapsed.as_secs_f64() * 1000.
    );
    println!(
        "offline_blocks={} dsp_ms={:.3} p50_us={:.3} p99_us={:.3} max_us={:.3} over_budget={misses}",
        times.len(),
        times.iter().sum::<u64>() as f64 / 1e6,
        times[times.len() / 2] as f64 / 1e3,
        times[times.len() * 99 / 100] as f64 / 1e3,
        times[times.len() - 1] as f64 / 1e3
    );
    Ok(())
}

fn run() -> Result<()> {
    match Args::parse().command {
        Command::Mcp(cmd) => cmd.run(),
        Command::Midi(cmd) => cmd.run(),
        Command::Branch(args) => args.run(),
        #[cfg(not(target_arch = "wasm32"))]
        Command::History(args) => args.run(),
        Command::Transform {
            input,
            output,
            edit,
        } => save(
            load(&input)?.transform(edit.expect, Some(edit.pattern), edit.change())?,
            &output,
        ),
        Command::Parity(command) => parity::run(command),
        Command::Section {
            span, expect, name, ..
        } => save(
            load(&span.input)?.label(expect, span.first, span.last, name.as_deref())?,
            &span.output,
        ),
        Command::MoveSection {
            input,
            output,
            expect,
            first,
            direction,
        } => save(
            load(&input)?.move_section(expect, first, direction == "later")?,
            &output,
        ),
        Command::DuplicateSection {
            input,
            output,
            expect,
            first,
        } => save(load(&input)?.duplicate_section(expect, first)?, &output),
        Command::Clip(span) => save(
            load(&span.input)?.clip(span.first, span.last)?,
            &span.output,
        ),
        Command::Phrase { span, lane } => {
            let phrase =
                load(&span.input)?.phrase(span.first, span.last, lane.map(|l| l as usize))?;
            let text = phrase.json()?;
            writeln!(File::create_new(span.output)?, "{text}")?;
            Ok(())
        }
        Command::Paste {
            span,
            expect,
            phrase,
        } => save(
            load(&span.input)?.paste(
                expect,
                span.first,
                span.last,
                &Phrase::parse(&fs::read_to_string(phrase)?)?,
            )?,
            &span.output,
        ),
        #[cfg(feature = "arrangement")]
        Command::TakeScore {
            input,
            output,
            expect,
            first,
            last,
        } => save(
            acid_pal::studio::Take::parse(&fs::read_to_string(input)?)?
                .to_score(expect, first, last)?,
            &output,
        ),
        Command::Automate {
            input,
            output,
            expect,
            first,
            last,
            cutoff,
            curve,
            resonance,
            env_mod,
            decay,
            accent,
        } => save(
            load(&input)?.curve(
                expect,
                first,
                last.unwrap_or(first),
                [cutoff, resonance, env_mod, decay, accent],
                curve,
            )?,
            &output,
        ),
        Command::Arrange {
            input,
            output,
            expect,
            order,
            repeat,
        } => {
            if order.is_empty() || repeat == 0 || repeat > 256 / order.len() {
                return Err("Choose an arrangement of 1–256 bars.".into());
            }
            save(
                load(&input)?.arrange(expect, &order.repeat(repeat))?,
                &output,
            )
        }
        Command::Check { input } => {
            let score = load(&input)?;
            println!(
                "revision={} bars={} bpm={} swing={}",
                score.revision(),
                score.bars(),
                score.bpm(),
                score.swing()
            );
            Ok(())
        }
        Command::Mutate {
            input,
            output,
            expect,
            seed,
            amount,
        } => save(load(&input)?.mutate(expect, seed, amount)?, &output),
        Command::Transpose {
            input,
            output,
            expect,
            semitones,
        } => save(load(&input)?.transpose(expect, semitones)?, &output),
        Command::Render {
            input,
            output,
            audition,
            rate,
        } => render(audition.plan(&load(&input)?, rate)?, &output),
        #[cfg(feature = "live")]
        Command::Perform(cmd) => cmd.run(),
        #[cfg(feature = "live")]
        Command::Ports => live::ports(),
        #[cfg(feature = "live")]
        Command::Send {
            input,
            port,
            target,
            clock,
            loops,
        } => live::send(load(&input)?, loops, &port, target.route()?, clock),
        #[cfg(feature = "live")]
        Command::Play {
            input,
            audition,
            buffer_frames,
            stream,
        } => live::play(load(&input)?, audition, buffer_frames, stream),
    }
}

fn main() -> std::process::ExitCode {
    match run() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("acid-pal: {e}");
            std::process::ExitCode::FAILURE
        }
    }
}
