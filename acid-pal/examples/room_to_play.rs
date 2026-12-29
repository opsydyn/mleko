//! Original controller performance. Run exactly the same gestures with SPACE
//! enabled and disabled, checking each print against its recorded take.
use acid_pal::{
    clock::{Action, Plan},
    score::{Score, proposal::Personality::*},
    studio::{Holds, Take, chain::Chain},
};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    error::Error,
    fs,
    path::{Path, PathBuf},
};

const RATE: u32 = 48_000;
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

// One-based sixteenth, pitch, velocity and duration in twelfths of a step.
// The held D continues under a short F ornament, then across the bar line
// into a reply. A short note released on top returns to the lower key.
fn lead(bar: usize) -> &'static [[u8; 4]] {
    const TURN: &[[u8; 4]] = &[
        [1, 50, 116, 16],
        [2, 51, 84, 15],
        [3, 50, 78, 8],
        [6, 45, 105, 15],
        [7, 48, 77, 14],
        [8, 50, 89, 19],
        [12, 41, 82, 6],
        [15, 45, 109, 8],
    ];
    const ANSWER: &[[u8; 4]] = &[
        [4, 45, 110, 15],
        [5, 46, 90, 20],
        [11, 45, 77, 6],
        [13, 39, 114, 15],
        [14, 38, 81, 24],
    ];
    const RUN: &[[u8; 4]] = &[
        [1, 50, 115, 7],
        [3, 51, 91, 16],
        [4, 50, 81, 6],
        [5, 45, 104, 5],
        [7, 50, 80, 14],
        [8, 53, 87, 7],
        [10, 57, 123, 15],
        [11, 53, 80, 15],
        [12, 50, 78, 8],
        [13, 48, 102, 5],
        [15, 45, 81, 6],
        [16, 48, 89, 7],
    ];
    const ROLL: &[[u8; 4]] = &[
        [1, 38, 116, 9],
        [2, 38, 76, 4],
        [3, 50, 87, 7],
        [4, 38, 100, 10],
        [5, 38, 74, 4],
        [6, 50, 84, 6],
        [7, 38, 121, 15],
        [8, 41, 80, 7],
        [9, 45, 110, 8],
        [10, 45, 78, 5],
        [11, 50, 91, 14],
        [12, 48, 74, 8],
        [13, 45, 121, 15],
        [14, 41, 79, 15],
        [15, 39, 90, 14],
        [16, 38, 82, 8],
    ];
    const HELD: &[[u8; 4]] = &[
        [1, 50, 114, 83],
        [4, 53, 93, 13],
        [8, 48, 105, 15],
        [9, 50, 79, 112],
    ];
    // The final A spans two downbeats. Let Astra hear the sustained
    // key through a whole bar with no fresh attacks before the run resumes.
    const PEDAL: &[[u8; 4]] = &[
        [1, 50, 112, 83],
        [4, 53, 87, 15],
        [8, 48, 115, 54],
        [11, 50, 81, 14],
        [14, 45, 110, 242],
    ];
    const STABS: &[[u8; 4]] = &[
        [3, 45, 110, 8],
        [6, 41, 90, 6],
        [9, 39, 109, 8],
        [12, 38, 85, 9],
    ];
    // Let the last accent ring into the first breakdown. Repeat the
    // gesture an octave up just before the closing return.
    const DROP: &[[u8; 4]] = &[STABS[0], STABS[1], STABS[2], [12, 38, 105, 167]];
    const LIFT: &[[u8; 4]] = &[HELD[0], HELD[1], HELD[2], [9, 50, 79, 207]];
    match bar {
        2 | 5 | 13 | 21 | 25 | 41 | 45 => TURN,
        7 | 18 | 23 | 28 | 38 => ANSWER,
        6 | 9 | 26 | 31 | 33 | 35 => RUN,
        14 | 27 | 34 => ROLL,
        10 | 15 | 36 => HELD,
        19 | 22 | 37 | 39 | 42 | 46 => STABS,
        16 => DROP,
        43 => LIFT,
        29 => PEDAL,
        _ => &[],
    }
}

#[derive(Serialize)]
struct Event {
    frame: u64,
    status: u8,
    pitch: u8,
    velocity: u8,
}

fn performance(times: &[u64], swing: u8) -> Vec<Event> {
    let mut events = Vec::new();
    for (i, span) in times.windows(2).enumerate() {
        let tick =
            |n: u64| span[0] + (span[1] - span[0]) * (n / 2 * 100 + n % 2 * u64::from(swing)) / 800;
        for (n, &[step, pitch, velocity, gate]) in lead(i + 1).iter().enumerate() {
            let start = u64::from(step - 1);
            let end = start + u64::from(gate / 12);
            let tail = (tick(end + 1) - tick(end)) * u64::from(gate % 12) / 12;
            let push = [96, -144, 72, 180, -80, -216, 96, 0][n % 8];
            let on = tick(start).checked_add_signed(push).unwrap();
            let off = (tick(end) + tail).checked_add_signed(push).unwrap();
            for (frame, status, velocity) in [(on, 0x90, velocity), (off, 0x80, 0)] {
                events.push(Event {
                    frame,
                    status,
                    pitch,
                    velocity,
                });
            }
        }
    }
    events.sort_by_key(|e| e.frame);
    events
}

// Four-bar cutoff gestures also steer the route at the next phrase boundary.
fn controls(first: usize, t: f64) -> Holds {
    let sweep = |a: f64, b: f64| Some(a * (b / a).powf(t));
    let line = |a, b| Some(a + (b - a) * t);
    match first {
        1 | 21 => [sweep(155., 393.), line(0.63, 0.8), None, None, None],
        5 | 25 => [sweep(393., 1000.), None, line(0.37, 0.77), None, None],
        9 => [sweep(1000., 1770.), line(0.84, 0.94), None, None, None],
        13 => [sweep(1770., 103.), None, None, None, line(0.9, 0.29)],
        29 => [
            sweep(1000., 2050.),
            line(0.84, 0.93),
            None,
            sweep(220., 87.),
            None,
        ],
        33 => [sweep(2050., 95.), None, None, None, line(0.96, 0.33)],
        41 => [sweep(121., 550.), None, None, None, None],
        45 => [sweep(550., 78.), None, None, sweep(178., 456.), None],
        _ => [None; 5],
    }
}

// The square moves against the saw during each climb. Audition each side
// using both mute and solo without removing the notes from the performance.
fn mixer(bar: usize, first: usize, t: f64) -> [f64; 11] {
    let sweep = |a: f64, b: f64| a * (b / a).powf(t);
    let [cut, res, env, decay, accent] = match first {
        1 | 21 | 41 => [sweep(740., 340.), 0.73, 0.57, 207., 0.78],
        5 | 25 => [sweep(340., 197.), 0.81, 0.48, 122., 0.91],
        9 | 29 => [sweep(197., 940.), 0.86, 0.61, 290., 0.84],
        13 | 33 => [sweep(940., 1710.), 0.79, 0.50, 146., 0.94],
        45 => [sweep(340., 114.), 0.72, 0.37, 277., 0.68],
        _ => [358., 0.76, 0.49, 427., 0.62],
    };
    let [astra, player] = match first {
        9 | 29 | 33 => [1., 0.76],
        17 | 37 => [0.78, 0.97],
        _ => [0.95, 0.86],
    };
    let flag = |at| f64::from(bar == at);
    [
        cut,
        res,
        env,
        decay,
        accent,
        astra,
        player,
        flag(18),
        flag(9),
        flag(33),
        flag(2),
    ]
}

fn perform(
    score: &Score,
    times: &[u64],
    script: &[Event],
    mode: u8,
    path: &Path,
) -> Result<(Vec<f32>, Value), Box<dyn Error>> {
    let route = [Hypnotic, Psychedelic, PeakTime];
    let mut run = Chain::new(score.clone(), score.wave(), RATE, true)?;
    run.evolve(route)?;
    run.midi_mode(mode)?;
    let mut audio = vec![0f32; run.frames() as usize];
    let mut input = script.iter().peekable();
    let mut bars = Vec::new();
    let mut dials = Vec::new();
    let mut mix = Vec::new();
    let mut last = run.mix_values();
    for (i, span) in times.windows(2).enumerate() {
        let bar = i + 1;
        let (start, end) = (span[0], span[1]);
        let phrase = i / 4 * 4;
        while run.position() < end {
            let frame = run.position();
            let t = (frame - times[phrase]) as f64 / (times[phrase + 4] - times[phrase]) as f64;
            if (frame - start).is_multiple_of(2048) {
                for (index, value) in mixer(bar, phrase + 1, t).into_iter().enumerate() {
                    if last[index] != value {
                        run.mix_control(index, Some(value))?;
                        last[index] = value;
                        mix.push(json!({"frame":frame,"index":index,"value":value}));
                    }
                }
            }
            while input.peek().is_some_and(|e| e.frame == frame) {
                let e = input.next().unwrap();
                run.midi_event(frame, e.status, e.pitch, e.velocity)?;
            }
            if (frame - start).is_multiple_of(1024) {
                let values = controls(phrase + 1, t);
                run.set(values)?;
                dials.push(json!({"frame":frame,"values":values}));
            }
            let limit = end.min(frame + 128 - (frame - start) % 128);
            let until = input.peek().map_or(limit, |e| limit.min(e.frame));
            run.fill(&mut audio[frame as usize..until as usize]);
        }
        let [from, target, reason, played, _] = run.evolution_status();
        let [_, notes, role, learned, pulse, accent, legato, dropped] = run.midi_status();
        assert_eq!(
            role,
            if lead(i).is_empty() { 0 } else { 2 },
            "Astra turn at bar {bar}"
        );
        assert_eq!(notes, lead(bar).len());
        assert_eq!(dropped, 0);
        assert_ne!(played, 2, "recording bank full at bar {bar}");
        bars.push(json!({
            "bar":bar,"frame":start,"seconds":start as f64/f64::from(RATE),
            "from":STYLES[from],"target":STYLES[target],"reason":REASONS[reason],
            "role":if role==2 {"response"} else {"chain"},"human":notes>0,"notes":notes,
            "style":{"bars":learned,"pulse":pulse,"accent":accent,"legato":legato},
            "space_saved":run.space_saved(),
        }));
    }
    assert!(input.next().is_none());
    let saved = run.take()?.json()?;
    let take = Take::parse(&saved)?;
    for (bar, slot) in bars.iter_mut().zip(take.score().order()) {
        bar["played_pattern"] = json!(slot);
    }
    let mut replay = Chain::replay(&take, RATE)?;
    let mut block = [0f32; 512];
    for part in audio.chunks(512) {
        replay.fill(&mut block[..part.len()]);
        assert!(
            part.iter()
                .zip(block.iter())
                .all(|(a, b)| a.to_bits() == b.to_bits())
        );
    }
    assert!(replay.finished());
    fs::write(path, saved)?;
    let peak = audio.iter().map(|s| s.abs()).fold(0f32, f32::max);
    assert!(peak.is_finite() && peak > 0.);
    let report = json!({
        "mode":mode,"route":route,"source":"The Harmonica","bpm":score.bpm(),"swing":score.swing(),
        "rate":RATE,"frames":audio.len(),"seconds":audio.len() as f64/f64::from(RATE),
        "moves":take.move_count(),"native_peak":peak,"verified_replay_block":512,
        "events":script,"controls":dials,"mix":mix,"bars":bars,
    });
    Ok((audio, report))
}

fn main() -> Result<(), Box<dyn Error>> {
    let folder = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .ok_or("Pass a new output folder")?,
    );
    fs::create_dir(&folder)?;
    let score = Score::parse(include_str!("../compositions/ap-001/the-harmonica.json"))?;
    let order = [
        2, 1, 3, 7, 3, 7, 5, 6, 7, 9, 6, 10, 11, 5, 6, 3, 13, 14, 15, 4, 2, 7, 16, 9, 5, 6, 18, 7,
        9, 5, 10, 11, 7, 5, 6, 18, 14, 15, 13, 4, 2, 7, 9, 16, 3, 1, 2, 4,
    ];
    let score = score.arrange(score.revision(), &order)?;
    fs::write(folder.join("Starter.json"), score.json()?)?;
    let plan = Plan::new(&score, 1, RATE)?;
    let mut times: Vec<_> = plan
        .events()
        .iter()
        .filter(|event| matches!(event.action, Action::Sweep { .. }))
        .map(|event| event.frame)
        .collect();
    times.push(plan.frames());
    let script = performance(&times, score.swing());
    let mut prints = Vec::new();
    let mut peak = 1f32;
    for (mode, name, cues) in [
        (4, "Room-to-Play", "Cues.json"),
        (3, "Space-Off", "Space-Off.cues.json"),
    ] {
        let path = folder.join(format!("{name}.take.json"));
        let (audio, report) = perform(&score, &times, &script, mode, &path)?;
        peak = peak.max(report["native_peak"].as_f64().unwrap() as f32);
        prints.push((name, cues, audio, report));
    }
    assert_ne!(prints[0].2, prints[1].2);
    for key in ["mix", "controls", "events"] {
        assert_eq!(prints[0].3[key], prints[1].3[key]);
    }
    let gain = 10f32.powf(-3. / 20.) / peak;
    for (name, cues, audio, mut report) in prints {
        let mut wav = hound::WavWriter::create(
            folder.join(format!("{name}.wav")),
            hound::WavSpec {
                channels: 1,
                sample_rate: RATE,
                bits_per_sample: 24,
                sample_format: hound::SampleFormat::Int,
            },
        )?;
        for sample in audio {
            assert!((sample * gain).abs() < 1.);
            wav.write_sample((sample * gain * 8_388_607.).round() as i32)?;
        }
        wav.finalize()?;
        report["wav_gain"] = json!(gain);
        report["wav_gain_db"] = json!(20. * gain.log10());
        fs::write(folder.join(cues), serde_json::to_vec_pretty(&report)?)?;
    }
    Ok(())
}
