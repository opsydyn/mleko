//! Print two passes on the same song clock. Check identical input and
//! exact replay before writing the pair at a common gain.
use acid_pal::{
    clock::{Action, Plan},
    score::{Score, Step, proposal::Personality},
    studio::{Holds, Take, chain::Chain},
};
use serde::Serialize;
use serde_json::{Value, json};
use std::{error::Error, fs, path::Path};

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

pub struct Song {
    pub order: &'static [usize],
    pub route: [Personality; 3],
    pub lead: fn(usize) -> Vec<[u8; 4]>,
    pub controls: fn(usize, f64) -> Holds,
    pub mixer: fn(usize, usize, f64) -> [f64; 11],
    pub annotate: fn(&Chain, &mut Value),
}

pub struct Source {
    pub history: &'static str,
    pub tip: String,
    pub rows: Vec<(usize, [Step; 16])>,
}

pub struct Pass {
    pub mode: u8,
    pub name: &'static str,
    pub cues: &'static str,
    pub source: Option<Source>,
}

#[derive(Serialize)]
struct Event {
    frame: u64,
    status: u8,
    pitch: u8,
    velocity: u8,
}

fn performance(song: &Song, times: &[u64], swing: u8) -> Vec<Event> {
    let mut events = Vec::new();
    for (i, span) in times.windows(2).enumerate() {
        let tick =
            |n: u64| span[0] + (span[1] - span[0]) * (n / 2 * 100 + n % 2 * u64::from(swing)) / 800;
        for (n, [step, pitch, velocity, gate]) in (song.lead)(i + 1).into_iter().enumerate() {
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

fn perform(
    song: &Song,
    score: &Score,
    times: &[u64],
    script: &[Event],
    pass: &Pass,
    path: &Path,
) -> Result<(Vec<f32>, Value), Box<dyn Error>> {
    let route = song.route;
    let mode = pass.mode;
    let mut run = Chain::new(score.clone(), score.wave(), RATE, true)?;
    run.evolve(route)?;
    run.midi_mode(mode)?;
    if let Some(source) = &pass.source {
        match source.rows.as_slice() {
            [] => return Err("empty remembered set".into()),
            &[(bar, row)] => run.remember(bar, row)?,
            rows => run.remember_set(rows)?,
        }
    }
    let mut audio = vec![0f32; run.frames() as usize];
    let mut input = script.iter().peekable();
    let mut bars = Vec::new();
    let mut dials = Vec::new();
    let mut mix = Vec::new();
    let mut last = run.mix_values();
    let mut previous_call = false;
    for (i, span) in times.windows(2).enumerate() {
        let bar = i + 1;
        let mut attacks = 0;
        let (start, end) = (span[0], span[1]);
        let phrase = i / 4 * 4;
        while run.position() < end {
            let frame = run.position();
            let t = (frame - times[phrase]) as f64 / (times[phrase + 4] - times[phrase]) as f64;
            if (frame - start).is_multiple_of(2048) {
                for (index, value) in (song.mixer)(bar, phrase + 1, t).into_iter().enumerate() {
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
                attacks += usize::from(e.status == 0x90);
            }
            if (frame - start).is_multiple_of(1024) {
                let values = (song.controls)(phrase + 1, t);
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
            if previous_call { 2 } else { 0 },
            "Astra turn at bar {bar}"
        );
        assert_eq!(notes, attacks);
        previous_call = notes > 0;
        assert_eq!(dropped, 0);
        assert_ne!(played, 2, "recording bank full at bar {bar}");
        let mut cue = json!({
            "bar":bar,"frame":start,"seconds":start as f64/f64::from(RATE),
            "from":STYLES[from],"target":STYLES[target],"reason":REASONS[reason],
            "role":if role==2 {"response"} else {"chain"},"human":notes>0,"notes":notes,
            "style":{"bars":learned,"pulse":pulse,"accent":accent,"legato":legato},
            "space_saved":run.space_saved(),"motif_status":run.motif_status(),
        });
        (song.annotate)(&run, &mut cue);
        bars.push(cue);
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
    let mut report = json!({
        "mode":mode,"route":route,"source":"The Harmonica","bpm":score.bpm(),"swing":score.swing(),
        "rate":RATE,"frames":audio.len(),"seconds":audio.len() as f64/f64::from(RATE),
        "moves":take.move_count(),"native_peak":peak,"verified_replay_block":512,
        "events":script,"controls":dials,"mix":mix,"bars":bars,
    });
    if let Some(source) = &pass.source {
        report["history"] = json!(source.history);
        report["tip"] = json!(source.tip);
        let (bar, row) = &source.rows[0];
        report["source_bar"] = json!(bar);
        report["remembered"] = json!(row);
    }
    Ok((audio, report))
}

pub fn render(folder: &Path, song: Song, passes: [Pass; 2]) -> Result<(), Box<dyn Error>> {
    fs::create_dir(folder)?;
    let score = Score::parse(include_str!("../../compositions/ap-001/the-harmonica.json"))?;
    let score = score.arrange(score.revision(), song.order)?;
    // Reserve room for the performance by dropping unused trailing slots.
    // Validate this compact starter before it enters either transport.
    let last = song.order.iter().copied().max().unwrap();
    let mut starter = serde_json::to_value(score)?;
    starter["patterns"].as_array_mut().unwrap().truncate(last);
    let score = Score::parse(&starter.to_string())?;
    fs::write(folder.join("Starter.json"), score.json()?)?;
    let plan = Plan::new(&score, 1, RATE)?;
    let mut times: Vec<_> = plan
        .events()
        .iter()
        .filter(|event| matches!(event.action, Action::Sweep { .. }))
        .map(|event| event.frame)
        .collect();
    times.push(plan.frames());
    let script = performance(&song, &times, score.swing());
    let mut prints = Vec::new();
    let mut peak = 1f32;
    // Only repertoire comparisons carry the extra array. Keep older
    // listening cues byte-for-byte compatible with their published runs.
    let repertoire = passes
        .iter()
        .any(|p| p.source.as_ref().is_some_and(|s| s.rows.len() > 1));
    for pass in passes {
        let name = pass.name;
        let path = folder.join(format!("{name}.take.json"));
        let (audio, mut report) = perform(&song, &score, &times, &script, &pass, &path)?;
        if repertoire && let Some(source) = &pass.source {
            report["remembered_set"] = json!(source.rows);
        }
        peak = peak.max(report["native_peak"].as_f64().unwrap() as f32);
        prints.push((name, pass.cues, audio, report));
    }
    assert!(prints[0].2 != prints[1].2, "memory made no audible change");
    for key in ["mix", "controls", "events"] {
        assert!(prints[0].3[key] == prints[1].3[key], "{key} scripts differ");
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
