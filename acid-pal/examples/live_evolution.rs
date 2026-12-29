//! Scripted controller performance through the live Chain path, offline.
//! No model, audio device or wall clock is involved in this fixture.
use acid_pal::{
    clock::{Action, Plan},
    score::{Score, proposal::Personality},
    studio::{
        Holds, Take,
        chain::{Chain, Cue, activity},
    },
};
use serde_json::json;
use std::{error::Error, fs, path::PathBuf};

const RATE: u32 = 48_000;
const BARS: usize = 56;
const STYLES: [&str; 5] = ["off", "hypnotic", "industrial", "psychedelic", "peak_time"];
const REASONS: [&str; 9] = [
    "off",
    "listen",
    "lift",
    "ease",
    "breakdown",
    "recall",
    "busy",
    "sparse",
    "develop",
];

// Simulated operator gestures over a complete four-bar phrase. Each free
// lane stays with the instrument. The incoming answer owns notes only.
fn gesture(first: usize, t: f64) -> Holds {
    let sweep = |a: f64, b: f64| Some(a * (b / a).powf(t));
    let linear = |a: f64, b: f64| Some(a + (b - a) * t);
    match first {
        1 => [sweep(118., 450.), linear(0.74, 0.86), None, None, None],
        5 => [sweep(450., 1380.), None, None, None, None],
        13 => [sweep(1620., 134.), None, None, None, linear(0.93, 0.5)],
        29 => [sweep(150., 720.), None, linear(0.35, 0.76), None, None],
        33 => [sweep(720., 2150.), linear(0.89, 0.95), None, None, None],
        41 => [sweep(1780., 212.), None, None, None, linear(0.86, 0.37)],
        53 => [sweep(220., 82.), None, None, sweep(220., 612.), None],
        _ => [None; 5],
    }
}

fn main() -> Result<(), Box<dyn Error>> {
    let folder = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .ok_or("Pass a new output folder")?,
    );
    fs::create_dir(&folder)?;
    let base = Score::parse(include_str!("../compositions/ap-001/the-harmonica.json"))?;
    let hook = &base.order()[49..51];
    let mut order = hook.repeat(BARS / 2);
    order[24..28].copy_from_slice(&[13, 14, 15, 4]);
    let score = base.arrange(base.revision(), &order)?;
    fs::write(folder.join("Starter.json"), score.json()?)?;
    let answer = [score.patterns()[17].steps, score.patterns()[10].steps];
    let fills = [(23, 13), (24, 14), (40, 18), (55, 15), (56, 4)];
    let route = [
        Personality::Hypnotic,
        Personality::Psychedelic,
        Personality::PeakTime,
    ];
    let mut run = Chain::new(score.clone(), score.wave(), RATE, true)?;
    run.evolve(route)?;

    // Use the engine's absolute downbeats. At 142 BPM a rounded bar length
    // accumulated over the whole pass would move controls across boundaries.
    let plan = Plan::new(&score, 1, RATE)?;
    let mut times = plan
        .events()
        .iter()
        .filter(|event| matches!(event.action, Action::Sweep { .. }))
        .map(|event| event.frame as usize)
        .collect::<Vec<_>>();
    times.push(plan.frames() as usize);
    assert_eq!(times.len(), BARS + 1);
    let mut audio = vec![0f32; run.frames() as usize];
    let mut cues = Vec::new();
    let mut decisions = Vec::new();
    for i in 0..BARS {
        let bar = i + 1;
        let start = times[i];
        let end = times[i + 1];
        let phrase = i / 4 * 4;
        let hold = |frame: usize| {
            let t = (frame - times[phrase]) as f64 / (times[phrase + 4] - times[phrase]) as f64;
            gesture(phrase + 1, t)
        };
        let mut last_hold = hold(start);
        for (k, part) in audio[start..end].chunks_mut(1024).enumerate() {
            last_hold = hold(start + k * 1024);
            run.set(last_hold)?;
            for block in part.chunks_mut(128) {
                run.fill(block);
            }
        }
        assert_eq!(run.bar(), bar);
        let [from, target, reason, played, blend] = run.evolution_status();
        assert_ne!(played, 2, "bank filled at bar {bar}");
        decisions.push(reason);
        let fill = fills.iter().find(|&&(at, _)| at == bar).map(|p| p.1);
        let reply = run.answering();
        cues.push(json!({
            "bar":bar, "frame":start, "seconds":start as f64 / f64::from(RATE),
            "first_hold":hold(start), "last_hold":last_hold,
            "fill":fill, "answer":reply, "base_pattern":order[i],
            "from":STYLES[from], "target":STYLES[target], "reason":REASONS[reason],
            "generated":played==1, "blend_percent":blend,
        }));
        if i % 4 == 0 {
            println!(
                "bar {bar}: {} to {} ({})",
                STYLES[from], STYLES[target], REASONS[reason]
            );
        }

        // As in the deck, submit before the first sample of the next bar.
        if bar == 12 {
            run.answer(1, &answer)?;
            assert_eq!(run.next_answer(), Some((1, 13)));
        }
        if let Some(&(_, pattern)) = fills.iter().find(|&&(at, _)| at == bar + 1) {
            run.queue(Cue::Fill(pattern))?;
        }
    }
    assert!(run.finished());
    for reason in [2, 4, 5] {
        assert!(decisions.contains(&reason), "missing {}", REASONS[reason]);
    }
    let json = run.take()?.json()?;
    let take = Take::parse(&json)?;
    let played = take.score().order();
    for (i, &slot) in played.iter().enumerate() {
        let row = &take.score().patterns()[slot - 1].steps;
        cues[i]["played_pattern"] = json!(slot);
        cues[i]["activity"] = json!(activity(row));
        if (12..14).contains(&i) {
            assert_eq!(row, &answer[i - 12]);
        }
    }
    for (bar, slot) in fills {
        assert_eq!(played[bar - 1], slot, "manual fill at bar {bar}");
    }
    let mut replay = Chain::replay(&take, RATE)?;
    let mut check = [0f32; 512];
    for (i, part) in audio.chunks(512).enumerate() {
        replay.fill(&mut check[..part.len()]);
        assert!(
            part.iter()
                .zip(check.iter())
                .all(|(a, b)| a.to_bits() == b.to_bits()),
            "take differs at replay block {i}"
        );
    }
    assert!(replay.finished());

    // One constant trim for listening headroom. No clipping or compression.
    let peak = audio.iter().map(|s| s.abs()).fold(0f32, f32::max);
    assert!(peak.is_finite() && peak > 0.);
    let gain = 10f32.powf(-3. / 20.) / peak.max(1.);
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: RATE,
        bits_per_sample: 24,
        sample_format: hound::SampleFormat::Int,
    };
    let mut wav = hound::WavWriter::create(folder.join("Live-Evolution.wav"), spec)?;
    for &sample in &audio {
        assert!((sample * gain).abs() < 1.);
        wav.write_sample((sample * gain * 8_388_607.).round() as i32)?;
    }
    wav.finalize()?;
    fs::write(folder.join("Live-Evolution.take.json"), json)?;
    let report = json!({
        "route":route, "source":"The Harmonica", "motif":[50,51],
        "bpm":score.bpm(), "swing":score.swing(), "rate":RATE,
        "frames":audio.len(), "seconds":audio.len() as f64/f64::from(RATE),
        "moves":take.move_count(), "native_peak":peak, "wav_gain_db":20.*gain.log10(),
        "verified_replay_block":512, "answer_patterns":[18,11],
        "hold_lanes":["cutoff_hz","resonance","env_mod","decay_ms","accent"],
        "bars":cues,
    });
    fs::write(
        folder.join("Cues.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}
