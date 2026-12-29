//! Offline reference protocol v1. Keep this in the CLI, outside the audio library.
use super::{Result, render, save};
use acid_pal::{
    clock::{Action, Plan},
    midi,
    score::{Panel, Score, Wave},
};
use std::{
    fs::{self, File},
    io::{BufReader, BufWriter, Read, Write},
    path::{Path, PathBuf},
};

#[derive(clap::Subcommand)]
pub(super) enum Command {
    /// Save the v1 fixtures in a new directory. No devices are opened.
    Capture { output: PathBuf },
    /// Require the complete v1 file set and report the first differing byte.
    Compare {
        reference: PathBuf,
        candidate: PathBuf,
    },
}

pub(super) fn run(command: Command) -> Result<()> {
    match command {
        Command::Capture { output } => capture(&output),
        Command::Compare {
            reference,
            candidate,
        } => compare(&reference, &candidate),
    }
}

const FILES: &[&str] = &[
    "line.json",
    "mutated.json",
    "transposed.json",
    "evolution.json",
    "line.events.jsonl",
    "line.midi.jsonl",
    "evolution.events.jsonl",
    "evolution.midi.jsonl",
    "direct.wav",
    "fitted.wav",
    "evolution-saw.wav",
    "evolution-square.wav",
];

fn capture(dir: &Path) -> Result<()> {
    let line = Score::parse(include_str!("../compositions/ap-001/line.json"))?;
    let mutated = line.mutate(0, 303, 35)?;
    let transposed = mutated.transpose(1, -5)?;
    let evolution = Score::parse(include_str!(
        "../compositions/ap-001/pressure-evolution.json"
    ))?;

    fs::create_dir(dir)?;
    let direct = Plan::new(&line, 2, 44_100)?;
    trace(dir, "line", &direct)?;
    render(direct, &dir.join("direct.wav"))?;
    let fitted = Plan::new(&transposed, 1, 96_000)?
        .with_fitted_voice()
        .with_wave(Wave::Square);
    render(fitted, &dir.join("fitted.wav"))?;

    let voice = |wave| -> Result<Plan> {
        Ok(Plan::new(&evolution, 1, 48_000)?
            .with_evolution_voice()
            .with_wave(wave))
    };
    let saw = voice(Wave::Saw)?;
    trace(dir, "evolution", &saw)?;
    render(saw, &dir.join("evolution-saw.wav"))?;
    render(voice(Wave::Square)?, &dir.join("evolution-square.wav"))?;

    save(line, &dir.join("line.json"))?;
    save(mutated, &dir.join("mutated.json"))?;
    save(transposed, &dir.join("transposed.json"))?;
    save(evolution, &dir.join("evolution.json"))?;
    validate_files(dir)
}

fn row(out: &mut impl Write, value: impl serde::Serialize) -> Result<()> {
    serde_json::to_writer(&mut *out, &value)?;
    out.write_all(b"\n")?;
    Ok(())
}

fn trace(dir: &Path, name: &str, plan: &Plan) -> Result<()> {
    let writer =
        |kind: &str| File::create_new(dir.join(format!("{name}.{kind}.jsonl"))).map(BufWriter::new);
    let mut events = writer("events")?;
    let panel = |p: Panel| (p.cutoff_hz, p.resonance, p.env_mod, p.accent);
    for event in plan.events() {
        let (tick, frame) = (event.tick, event.frame);
        match event.action {
            Action::Sweep { from, to, frames } => row(
                &mut events,
                (tick, frame, "sweep", panel(from), panel(to), frames),
            )?,
            Action::Note {
                pitch,
                accent,
                legato,
            } => row(&mut events, (tick, frame, "note", pitch, accent, legato))?,
            Action::Release => row(&mut events, (tick, frame, "release"))?,
        }
    }
    events.flush()?;
    let mut packets = writer("midi")?;
    for p in midi::sequence(plan, 1, true)? {
        row(&mut packets, (p.at.as_nanos(), p.frame, p.bytes()))?;
    }
    packets.flush()?;
    Ok(())
}

// Reject incomplete captures even if both directories are missing the same file.
fn validate_files(dir: &Path) -> Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name();
        if !entry.file_type()?.is_file() || !FILES.iter().any(|&file| name == file) {
            return Err(format!("unexpected entry {}", entry.path().display()).into());
        }
    }
    for name in FILES {
        let path = dir.join(name);
        if !path.is_file() || path.metadata()?.len() == 0 {
            return Err(format!("missing or empty file {}", path.display()).into());
        }
    }
    Ok(())
}

fn byte(value: Option<u8>) -> String {
    value.map_or_else(|| "EOF".into(), |b| format!("0x{b:02x}"))
}

fn compare(reference: &Path, candidate: &Path) -> Result<()> {
    validate_files(reference)?;
    validate_files(candidate)?;
    let mut total = 0_u64;
    for name in FILES {
        let mut expected = BufReader::new(File::open(reference.join(name))?).bytes();
        let mut actual = BufReader::new(File::open(candidate.join(name))?).bytes();
        for offset in 0_u64.. {
            let a = expected.next().transpose()?;
            let b = actual.next().transpose()?;
            if a != b {
                return Err(format!(
                    "{name} byte {offset} (zero-based): expected {}, found {}",
                    byte(a),
                    byte(b)
                )
                .into());
            }
            if a.is_none() {
                total += offset;
                break;
            }
        }
    }
    println!("v1: {} files, {total} bytes match exactly", FILES.len());
    Ok(())
}
