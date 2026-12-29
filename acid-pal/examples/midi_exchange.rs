//! Scripted note input on the live conductor's sample clock. No wall clock or device.
use acid_pal::{
    clock::{Action, Plan},
    score::{Score, Step, proposal::Personality::*},
    studio::{Holds, Take, chain::Chain},
};
use serde::Serialize;
use serde_json::json;
use std::{error::Error, fs, path::PathBuf};

const RATE: u32 = 48_000;
const BARS: usize = 48;
const ROLES: [&str; 4] = ["chain", "call", "response", "skipped"];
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

// One-based step, key, velocity and duration in twelfths of a step.
// The same question at 5 and 25 meets two different histories in Psychedelic.
type Note = [u8; 4];
fn call(bar: usize) -> &'static [Note] {
    const ROOT: &[Note] = &[
        [2, 38, 122, 5],
        [7, 45, 77, 4],
        [12, 39, 89, 4],
        [15, 38, 91, 6],
    ];
    const ASK: &[Note] = &[
        [1, 38, 92, 6],
        [5, 45, 88, 5],
        [9, 50, 75, 9],
        [13, 41, 85, 5],
    ];
    const TURN: &[Note] = &[
        [2, 38, 76, 4],
        [5, 38, 78, 5],
        [7, 48, 125, 14],
        [8, 50, 98, 8],
        [10, 38, 74, 5],
        [13, 45, 87, 13],
        [14, 39, 117, 14],
        [15, 38, 87, 7],
    ];
    const DIVE: &[Note] = &[
        [1, 50, 121, 6],
        [4, 51, 75, 15],
        [5, 50, 74, 6],
        [7, 45, 120, 15],
        [8, 38, 78, 19],
        [11, 38, 90, 7],
        [14, 36, 115, 14],
        [15, 38, 86, 10],
    ];
    const REACH: &[Note] = &[
        [3, 38, 85, 18],
        [7, 45, 124, 14],
        [8, 46, 76, 20],
        [12, 45, 79, 6],
        [14, 50, 84, 18],
    ];
    match bar {
        1 | 45 => ROOT,
        5 | 25 => ASK,
        7 | 10 | 14 | 23 | 30 | 35 => TURN,
        9 | 13 | 33 | 37 => DIVE,
        21 | 29 | 38 => REACH,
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

fn events(bar: usize, start: u64, end: u64, swing: u8) -> Vec<Event> {
    // Interpolate within absolute downbeats, including the long/short swing pair.
    let at = |i: u64| start + (end - start) * ((i / 2) * 100 + i % 2 * u64::from(swing)) / 800;
    let mut events = Vec::new();
    for &[step, pitch, velocity, length] in call(bar) {
        let i = u64::from(step - 1);
        // Enter just behind the grid, after the new bar has actually started.
        let frame = at(i) + 96;
        let off = frame + (at(i + 1) - at(i)) * u64::from(length) / 12;
        assert!(off < end);
        events.push(Event {
            frame,
            status: 0x90,
            pitch,
            velocity,
        });
        events.push(Event {
            frame: off,
            status: 0x80,
            pitch,
            velocity: 0,
        });
    }
    events.sort_by_key(|e| e.frame);
    events
}

fn dials(first: usize, t: f64) -> Holds {
    let sweep = |a: f64, b: f64| Some(a * (b / a).powf(t));
    let rise = |a, b| Some(a + (b - a) * t);
    match first {
        1 | 21 => [sweep(142., 492.), rise(0.72, 0.84), None, None, None],
        5 | 25 => [sweep(492., 1340.), None, None, None, None],
        9 => [sweep(1280., 2030.), None, rise(0.63, 0.84), None, None],
        13 | 37 => [sweep(2020., 126.), None, None, None, rise(0.96, 0.46)],
        29 => [sweep(1090., 1890.), rise(0.85, 0.96), None, None, None],
        33 => [sweep(1370., 2390.), None, None, sweep(323., 98.), None],
        45 => [sweep(390., 75.), None, None, sweep(265., 594.), None],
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
    let mut order = [5, 9, 5, 7].repeat(BARS / 4);
    order[..4].copy_from_slice(&[2, 3, 1, 3]);
    order[20..24].copy_from_slice(&[13, 14, 15, 3]);
    order[44..].copy_from_slice(&[13, 14, 15, 4]);
    let score = base.arrange(base.revision(), &order)?;
    fs::write(folder.join("Starter.json"), score.json()?)?;
    let plan = Plan::new(&score, 1, RATE)?;
    let mut times: Vec<_> = plan
        .events()
        .iter()
        .filter(|event| matches!(event.action, Action::Sweep { .. }))
        .map(|event| event.frame)
        .collect();
    times.push(plan.frames());
    let route = [Hypnotic, Psychedelic, PeakTime];
    let mut run = Chain::new(score.clone(), score.wave(), RATE, true)?;
    run.evolve(route)?;
    run.midi_mode(1)?;
    let mut audio = vec![0f32; run.frames() as usize];
    let mut bars = Vec::new();
    let mut script = Vec::new();
    let mut controls = Vec::new();
    for i in 0..BARS {
        let bar = i + 1;
        let (start, end) = (times[i], times[i + 1]);
        let phrase = i / 4 * 4;
        let mut input = events(bar, start, end, score.swing())
            .into_iter()
            .peekable();
        while run.position() < end {
            let frame = run.position();
            while input.peek().is_some_and(|e| e.frame == frame) {
                let e = input.next().unwrap();
                run.midi_event(frame, e.status, e.pitch, e.velocity)?;
                script.push(e);
            }
            if (frame - start).is_multiple_of(1024) {
                let t = (frame - times[phrase]) as f64 / (times[phrase + 4] - times[phrase]) as f64;
                let values = dials(phrase + 1, t);
                run.set(values)?;
                controls.push(json!({"frame":frame,"values":values}));
            }
            let limit = end.min(frame + 128 - (frame - start) % 128);
            let until = input.peek().map_or(limit, |e| limit.min(e.frame));
            run.fill(&mut audio[frame as usize..until as usize]);
        }
        let [from, target, reason, played, _] = run.evolution_status();
        let [_, notes, role, learned, pulse, accent, legato, dropped] = run.midi_status();
        let expected = if !call(i).is_empty() {
            1
        } else if i > 0 && !call(i - 1).is_empty() {
            2
        } else {
            0
        };
        assert_eq!(role, expected, "MIDI handoff at bar {bar}");
        assert_eq!(dropped, 0);
        assert_ne!(played, 2, "recording bank full at bar {bar}");
        bars.push(json!({
            "bar":bar,"frame":start,"seconds":start as f64 / f64::from(RATE),
            "from":STYLES[from],"target":STYLES[target],"reason":REASONS[reason],
            "role":ROLES[role],"notes":notes,
            "style":{"bars":learned,"pulse":pulse,"accent":accent,"legato":legato},
        }));
    }
    let saved = run.take()?.json()?;
    let take = Take::parse(&saved)?;
    let played = take.score().order();
    for (i, &slot) in played.iter().enumerate() {
        bars[i]["played_pattern"] = json!(slot);
        if !call(i).is_empty() {
            let row = &take.score().patterns()[slot - 1].steps;
            for &[step, key, ..] in call(i) {
                assert!(
                    matches!(row[usize::from(step-1)], Step::Note { pitch, .. } if pitch == key)
                );
            }
        }
    }
    // Hold the call and voice constant. Only the input history shapes these replies.
    let row = |bar: usize| take.score().patterns()[played[bar - 1] - 1].steps;
    assert_eq!(row(6), row(26));
    assert_eq!(bars[6]["target"], "psychedelic");
    assert_eq!(bars[26]["target"], "psychedelic");
    assert_ne!(bars[6]["style"]["pulse"], bars[26]["style"]["pulse"]);
    assert_ne!(row(7), row(27));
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
    let peak = audio.iter().map(|s| s.abs()).fold(0f32, f32::max);
    assert!(peak.is_finite() && peak > 0.);
    let gain = 10f32.powf(-3. / 20.) / peak.max(1.);
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: RATE,
        bits_per_sample: 24,
        sample_format: hound::SampleFormat::Int,
    };
    let mut wav = hound::WavWriter::create(folder.join("Midi-Exchange.wav"), spec)?;
    for sample in &audio {
        assert!((sample * gain).abs() < 1.);
        wav.write_sample((sample * gain * 8_388_607.).round() as i32)?;
    }
    wav.finalize()?;
    fs::write(folder.join("Midi-Exchange.take.json"), saved)?;
    let report = json!({
        "route":route,"source":"The Harmonica","bpm":score.bpm(),"swing":score.swing(),
        "rate":RATE,"frames":audio.len(),"seconds":audio.len() as f64 / f64::from(RATE),
        "moves":take.move_count(),"native_peak":peak,"wav_gain_db":20.*gain.log10(),"wav_gain":gain,
        "verified_replay_block":512,"events":script,"controls":controls,"bars":bars,
    });
    fs::write(
        folder.join("Cues.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}
