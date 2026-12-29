//! Offline controller script for Direct. The independent square and saw
//! voices are played and recorded in one continuous pass on the song clock.
use acid_pal::{
    clock::{Action, Plan},
    score::{Score, Step, proposal::Personality::*},
    studio::{Holds, Take, chain::Chain},
};
use serde::Serialize;
use serde_json::json;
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

// One-based step, MIDI note, velocity, duration in twelfths of a sixteenth.
// A shared ending links the high and low variants. Overlap for a glide.
type Note = [u8; 4];
fn lead(bar: usize) -> &'static [Note] {
    const HOOK: &[Note] = &[
        [2, 50, 114, 17],
        [5, 57, 75, 5],
        [7, 53, 91, 7],
        [10, 48, 118, 15],
        [11, 50, 85, 19],
        [15, 45, 80, 7],
    ];
    const ECHO: &[Note] = &[
        [3, 50, 72, 5],
        [6, 45, 117, 14],
        [7, 38, 82, 19],
        [14, 45, 97, 8],
    ];
    const REACH: &[Note] = &[
        [1, 50, 105, 6],
        [4, 48, 86, 14],
        [5, 50, 72, 6],
        [7, 57, 123, 16],
        [8, 62, 85, 20],
        [11, 57, 80, 5],
        [13, 53, 104, 14],
        [14, 50, 82, 17],
    ];
    const FALL: &[Note] = &[
        [3, 57, 85, 15],
        [4, 53, 115, 14],
        [5, 50, 81, 27],
        [10, 45, 82, 8],
        [13, 39, 113, 16],
        [14, 38, 75, 21],
    ];
    const BREATHE: &[Note] = &[[4, 50, 79, 41], [10, 51, 101, 16], [11, 50, 84, 40]];
    match bar {
        2 | 5 | 21 | 25 | 42 => HOOK,
        6 | 12 | 26 | 32 | 34 => ECHO,
        9 | 10 | 28 | 30 | 33 => REACH,
        13 | 29 | 35 => FALL,
        18 | 23 | 38 => BREATHE,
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
    let at = |i: u64| start + (end - start) * ((i / 2) * 100 + i % 2 * u64::from(swing)) / 800;
    let mut events = Vec::new();
    for (n, &[step, pitch, velocity, length]) in lead(bar).iter().enumerate() {
        let i = u64::from(step - 1);
        // Push and pull the square line across the swung grid by a few ms.
        // Only Astra's interpretation is quantized.
        let offset = [144, -96, 216, -144, 96, 240][n % 6];
        let on = at(i).checked_add_signed(offset).unwrap();
        let off = on + (at(i + 1) - at(i)) * u64::from(length) / 12;
        assert!(on >= start && off < end);
        for (frame, status, velocity) in [(on, 0x90, velocity), (off, 0x80, 0)] {
            events.push(Event {
                frame,
                status,
                pitch,
                velocity,
            });
        }
    }
    events.sort_by_key(|e| e.frame);
    events
}

fn dials(first: usize, t: f64) -> Holds {
    let sweep = |a: f64, b: f64| Some(a * (b / a).powf(t));
    let line = |a, b| Some(a + (b - a) * t);
    match first {
        1 | 21 => [sweep(151., 465.), line(0.69, 0.82), None, None, None],
        5 | 25 => [sweep(465., 1140.), None, line(0.34, 0.72), None, None],
        9 => [sweep(1140., 1710.), line(0.86, 0.92), None, None, None],
        13 | 33 => [sweep(1710., 122.), None, None, None, line(0.89, 0.36)],
        29 => [
            sweep(1140., 2380.),
            line(0.8, 0.94),
            None,
            sweep(243., 101.),
            None,
        ],
        41 => [sweep(242., 75.), None, None, sweep(199., 482.), None],
        _ => [None; 5],
    }
}

fn backing() -> Result<Score, Box<dyn Error>> {
    let base = Score::parse(include_str!("../compositions/ap-001/the-harmonica.json"))?;
    // A new empty slot leaves room for the square voice alone at bars 2 and 18.
    let blank = base.patterns().len() + 1;
    let mut base = base.copy_pattern(base.revision(), 1)?;
    for step in [1, 7, 9] {
        base = base.write_cell(base.revision(), blank, step, Step::Rest)?;
    }
    let order = [
        2, blank, 1, 1, 3, 7, 2, 5, 7, 5, 6, 5, 7, 2, 3, 1, 13, blank, 15, 4, 2, 3, 4, 7, 7, 9, 5,
        7, 6, 5, 18, 7, 5, 6, 7, 3, 15, 14, 13, 4, 2, 1, 2, 4,
    ];
    Ok(base.arrange(base.revision(), &order)?)
}

fn write(path: &Path, audio: &[f32], gain: f32) -> Result<(), hound::Error> {
    let mut wav = hound::WavWriter::create(
        path,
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
    wav.finalize()
}

fn main() -> Result<(), Box<dyn Error>> {
    let folder = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .ok_or("Pass a new output folder")?,
    );
    fs::create_dir(&folder)?;
    let score = backing()?;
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
    run.midi_mode(3)?;
    let mut audio = vec![0f32; run.frames() as usize];
    let mut bars = Vec::new();
    let mut script = Vec::new();
    let mut controls = Vec::new();
    for (i, span) in times.windows(2).enumerate() {
        let bar = i + 1;
        let (start, end) = (span[0], span[1]);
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
        }));
    }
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
    let peak = audio.iter().map(|s| s.abs()).fold(0f32, f32::max);
    assert!(peak.is_finite() && peak > 0.);
    let gain = 10f32.powf(-3. / 20.) / peak.max(1.);
    write(&folder.join("Direct-Duet.wav"), &audio, gain)?;
    fs::write(folder.join("Direct-Duet.take.json"), saved)?;
    let first = script[0].frame as usize;
    let mut first_player_sample = None;
    for (part, name) in [(1, "Astra.wav"), (2, "Player.wav")] {
        let (mut solo, _panel) = take.replay_part(RATE, 1, part)?;
        let mut isolated = vec![0f32; audio.len()];
        for block in isolated.chunks_mut(512) {
            solo.fill(block);
        }
        if part == 1 {
            assert_eq!(&audio[..first], &isolated[..first]);
        } else {
            assert!(isolated[..first].iter().all(|&s| s == 0.));
            // First sample that survives 24-bit quantization, relative to
            // the event's render timestamp. This excludes all device latency.
            let at = isolated
                .iter()
                .position(|s| (s * gain * 8_388_607.).round() != 0.)
                .expect("silent player channel");
            assert!((first..first + 128).contains(&at));
            first_player_sample = Some(at);
        }
        write(&folder.join(name), &isolated, gain)?;
    }
    let report = json!({
        "route":route,"source":"The Harmonica","bpm":score.bpm(),"swing":score.swing(),
        "rate":RATE,"frames":audio.len(),"seconds":audio.len() as f64/f64::from(RATE),
        "moves":take.move_count(),"native_peak":peak,"wav_gain_db":20.*gain.log10(),"wav_gain":gain,
        "verified_replay_block":512,"first_input_frame":first,"first_player_sample":first_player_sample,
        "events":script,"controls":controls,"bars":bars,
    });
    fs::write(
        folder.join("Cues.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}
