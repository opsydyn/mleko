//! Exercise the real record path at 256 frames, then replay at 512.
//! The existing Pressure Evolution notes stay intact. All gestures are scripted.
use acid_pal::{
    score::{Score, Wave},
    studio::{self, EVOLUTION, Holds, Take},
};
use std::{error::Error, fs::File, io::Write};

// Bar (one-based), cutoff in Hz, resonance, env mod, decay in ms, accent.
const OPENING: &[[f64; 6]] = &[
    [5., 172., 0.78, 0.31, 244., 0.72],
    [6.5, 340., 0.85, 0.44, 195., 0.99],
    [8., 205., 0.93, 0.38, 290., 0.85],
    [8.75, 491., 0.96, 0.52, 320., 1.],
    [9., 175., 0.97, 0.24, 110., 1.],
    [11., 255., 0.98, 0.39, 169., 0.93],
    [12.5, 740., 0.94, 0.53, 360., 1.],
    [13., 324., 0.98, 0.45, 244., 0.98],
];
const BREAK: &[[f64; 6]] = &[
    [17., 521., 0.96, 0.55, 244., 1.],
    [18.75, 820., 0.91, 0.56, 370., 0.95],
    [19., 205., 0.96, 0.34, 180., 1.],
    [20., 94., 0.84, 0.19, 110., 0.68],
    [21., 135., 0.79, 0.29, 135., 0.92],
    [22.75, 330., 0.96, 0.37, 220., 1.],
    [23., 190., 0.92, 0.55, 280., 1.],
    [24., 684., 0.97, 0.62, 250., 1.],
    [25., 1260., 0.98, 0.61, 375., 0.93],
    [25.75, 598., 0.99, 0.48, 275., 1.],
    [26.5, 1520., 0.94, 0.53, 425., 1.],
    [27., 521., 0.97, 0.45, 222., 0.94],
    [28., 1040., 0.96, 0.56, 274., 1.],
    [29., 218., 0.73, 0.32, 244., 0.77],
];

fn gesture(bar: f64) -> Holds {
    for section in [OPENING, BREAK] {
        for pair in section.windows(2) {
            let (a, b) = (pair[0], pair[1]);
            if a[0] <= bar && bar < b[0] {
                let t = (bar - a[0]) / (b[0] - a[0]);
                return std::array::from_fn(|i| {
                    let (x, y) = (a[i + 1], b[i + 1]);
                    Some(if i == 0 {
                        x * (y / x).powf(t)
                    } else {
                        x + (y - x) * t
                    })
                });
            }
        }
    }
    [None; 5]
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    let path = args.next().ok_or("Pass a new .take.json path")?;
    let wave = match args.next() {
        None => Wave::Saw,
        Some(flag) if flag == "--square" => Wave::Square,
        _ => return Err("Usage: pressure_take output.take.json [--square]".into()),
    };
    let score = Score::parse(EVOLUTION)?;
    let rate = 48000;
    let (mut output, mut panel) = studio::record(&score, wave, rate, 1, [None; 5])?;
    let mut heard = vec![0.; panel.frames as usize];
    let bar_len = f64::from(rate) * 240. / f64::from(score.bpm());
    for (n, block) in heard.chunks_mut(256).enumerate() {
        if n % 3 == 0 {
            panel.set(gesture(1. + (n * 256) as f64 / bar_len))?;
        }
        output.fill(block);
    }
    let take = panel.take().ok_or("missing capture")??;
    let text = take.json()?;
    let reloaded = Take::parse(&text)?;
    let (mut replay, mut screen) = reloaded.replay(rate, 1)?;
    let mut block = [0.; 512];
    for expected in heard.chunks(512) {
        replay.fill(&mut block);
        if expected
            .iter()
            .zip(block)
            .any(|(a, b)| a.to_bits() != b.to_bits())
        {
            return Err("recording differs from replay".into());
        }
    }
    if !screen.read().finished || reloaded.frames() != panel.frames {
        return Err("incomplete replay".into());
    }
    writeln!(File::create_new(path)?, "{text}")?;
    println!(
        "moves={} frames={} record=256 replay=512 differing_frames=0",
        take.move_count(),
        take.frames()
    );
    Ok(())
}
