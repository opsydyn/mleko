//! Deterministic local performance using the real Chain cue and dial inputs.
use acid_pal::{
    score::Score,
    studio::{Take, chain::Chain},
};
use std::{error::Error, fs, path::PathBuf};

fn main() -> Result<(), Box<dyn Error>> {
    let folder = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .ok_or("Pass a new output folder")?,
    );
    fs::create_dir(&folder)?;
    let mut doc: serde_json::Value = serde_json::from_str(include_str!(
        "../compositions/ap-001/pressure-evolution.json"
    ))?;
    doc["bpm"] = 150.into();
    let base = Score::parse(&doc.to_string())?;
    let score = base.arrange(
        base.revision(),
        &[
            7, 7, 12, 7, 1, 2, 1, 3, 6, 5, 2, 3, 12, 7, 12, 7, 1, 2, 3, 6, 7, 7, 12, 12,
        ],
    )?;
    let mut run = Chain::new(score.clone(), score.wave(), 48000, true)?;
    run.conduct()?;
    let mut audio = vec![0f32; run.frames() as usize];
    let mut turns = vec![];
    // At 150 BPM each sixteenth lasts 4800 frames on the straight input grid.
    for (tick, part) in audio.chunks_mut(4800).enumerate() {
        let cutoff = match tick {
            0..=63 => Some(120. + tick as f64 * 7.),
            192..=255 => Some(130. + (tick - 192) as f64 * 10.),
            256..=319 => Some(1400. - (tick - 256) as f64 * 20.),
            _ => None,
        };
        run.set([cutoff, None, None, None, None])?;
        if tick == 80 {
            run.answer(1, &[score.patterns()[9].steps, score.patterns()[2].steps])?;
            assert_eq!(run.next_answer(), Some((1, 9)));
        }
        for block in part.chunks_mut(128) {
            run.fill(block)
        }
        if tick % 64 == 0 {
            let phase =
                ["off", "open", "build", "drop", "return", "recovery"][run.conductor_phase()];
            turns.push(phase);
            println!("bar {} {phase}  reply {:?}", run.bar(), run.answering());
        }
    }
    assert_eq!(
        turns,
        ["open", "build", "drop", "return", "build", "return"]
    );
    let json = run.take()?.json()?;
    let mut replay = Chain::replay(&Take::parse(&json)?, 48000)?;
    let mut check = vec![0.; audio.len()];
    for block in check.chunks_mut(512) {
        replay.fill(block)
    }
    assert_eq!(audio, check);
    fs::write(folder.join("Adaptive.take.json"), json)?;
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: 48000,
        bits_per_sample: 24,
        sample_format: hound::SampleFormat::Int,
    };
    let mut wav = hound::WavWriter::create(folder.join("Adaptive.wav"), spec)?;
    for x in audio {
        wav.write_sample((x.clamp(-1., 1.) * 8388607.).round() as i32)?
    }
    wav.finalize()?;
    Ok(())
}
