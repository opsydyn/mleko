//! Offline continuity test. Wall time includes guest scheduling and does
//! not measure an output device or count xruns.
use acid_pal::{
    score::Score,
    studio::{Take, chain::Chain},
};
use std::{error::Error, fs, time::Instant};

fn main() -> Result<(), Box<dyn Error>> {
    let file = std::env::args().nth(1).ok_or("Pass an editable score")?;
    let score = Score::parse(&fs::read_to_string(file)?)?;
    let rate = 48000;
    let mut reference = Vec::new();
    let mut captured = None;
    // Keep an identical clock while repeatedly changing the block boundaries.
    for (period, mode) in [
        (512, "record"),
        (256, "live"),
        (128, "replay"),
        (509, "live"),
        (512, "replay"),
        (256, "replay"),
    ] {
        let mut run = if mode == "replay" {
            Chain::replay(captured.as_ref().unwrap(), rate)?
        } else {
            Chain::new(score.clone(), score.wave(), rate, mode == "record")?
        };
        let frames = run.frames() as usize;
        let mut buf = vec![f32::NAN; period];
        let mut offset = 0;
        let mut peak = 0f32;
        let mut costs = Vec::with_capacity(frames.div_ceil(period));
        if reference.is_empty() {
            reference.reserve_exact(frames);
        }
        while !run.finished() {
            let n = period.min(frames - offset);
            assert!(n > 0);
            let block = &mut buf[..n];
            block.fill(f32::NAN);
            let start = Instant::now();
            run.fill(block);
            costs.push(start.elapsed().as_nanos() as u64);
            for (i, &sample) in block.iter().enumerate() {
                assert!(sample.is_finite() && sample.abs() < 1.);
                peak = peak.max(sample.abs());
                if mode == "record" {
                    reference.push(sample.to_bits());
                } else {
                    assert_eq!(
                        reference[offset + i],
                        sample.to_bits(),
                        "frame {}",
                        offset + i
                    );
                }
            }
            offset += n;
            assert_eq!(offset, run.position() as usize);
        }
        assert!(peak > 0. && offset == frames && reference.len() == frames);
        if mode == "record" {
            captured = Some(Take::parse(&run.take()?.json()?)?);
        }
        costs.sort_unstable();
        let late = costs
            .iter()
            .filter(|&&n| n * u64::from(rate) > period as u64 * 1_000_000_000)
            .count();
        println!(
            "{}",
            serde_json::json!({"offline":true,"mode":mode,"period":period,"frames":frames,"rate":rate,
            "peak":peak,"blocks":costs.len(),"p99_us":costs[costs.len()*99/100]/1000,
            "max_us":costs.last().unwrap()/1000,"elapsed_over_period":late,"matches_recording":true})
        );
    }
    Ok(())
}
