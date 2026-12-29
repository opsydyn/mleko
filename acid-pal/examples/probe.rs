//! Render a straight, fixed-panel phrase for comparison with a dry capture.
use acid_pal::{
    player::{Player, RATE},
    score::Score,
};
use std::{error::Error, fs::File, io::BufWriter, path::PathBuf};

fn main() -> Result<(), Box<dyn Error>> {
    let dir = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .ok_or("supply a new output directory")?,
    );
    std::fs::create_dir(&dir)?;
    let score = Score::parse(include_str!("../tools/probe.json"))?;
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: RATE,
        bits_per_sample: 24,
        sample_format: hound::SampleFormat::Int,
    };
    for resonance in [0., 1.] {
        let writer = |path: &str| -> Result<_, Box<dyn Error>> {
            let file = File::create_new(dir.join(format!("res-{resonance}-{path}.wav")))?;
            Ok(hound::WavWriter::new(BufWriter::new(file), spec)?)
        };
        let mut a = writer("direct")?;
        let mut b = writer("sweep")?;
        let mut c = writer("fitted")?;
        let mut voice = Player::from_score(&score)?;
        let mut fitted = Player::fitted_from_score(&score)?;
        fitted.set(1, Some(resonance))?;
        fitted.play(true);
        voice.compare_accent(true);
        voice.set(1, Some(resonance))?;
        voice.play(true);
        for _ in 0..voice.frames() {
            let [direct, sweep, ..] = voice.stems();
            let [baseline, measured, ..] = fitted.stems();
            if direct != baseline {
                return Err("inconsistent Direct render".into());
            }
            for (output, sample) in [(&mut a, direct), (&mut b, sweep), (&mut c, measured)] {
                if !(-1.0..1.0).contains(&sample) {
                    return Err("probe out of range".into());
                }
                output.write_sample((sample * 8_388_607.).round() as i32)?;
            }
        }
        a.finalize()?;
        b.finalize()?;
        c.finalize()?;
    }
    Ok(())
}
