//! The 72-bar controller script shared by Long Memory and Second Nature.
mod duet;
use acid_pal::{
    score::proposal::Personality::*,
    studio::{Holds, chain::Chain},
};
use serde_json::Value;
use std::{error::Error, path::PathBuf};

// Sixteenth (one-based), MIDI pitch, velocity, length in twelfths of a step.
// Bars 2, 4 and 5 share their attack grid and intervals. The second moves
// down an octave. The third replaces the opening glide with a short pickup.
fn lead(bar: usize) -> &'static [[u8; 4]] {
    const HOOK: &[[u8; 4]] = &[
        [1, 50, 115, 16],
        [2, 57, 84, 21],
        [5, 53, 78, 7],
        [8, 51, 118, 16],
        [9, 50, 90, 30],
        [14, 45, 103, 10],
    ];
    const PICKUP: &[[u8; 4]] = &[
        [1, 50, 77, 6],
        [2, 57, 120, 8],
        HOOK[2],
        HOOK[3],
        HOOK[4],
        HOOK[5],
    ];
    match bar {
        2 | 4 => HOOK,
        5 => PICKUP,
        // Fourteen later calls. Reorder their entrances for the second
        // build and invert the register of parts of the last one.
        6 | 27 | 50 => &[
            [2, 38, 113, 9],
            [4, 38, 83, 6],
            [5, 50, 110, 16],
            [6, 38, 72, 6],
            [8, 45, 93, 5],
            [11, 38, 105, 14],
            [12, 41, 80, 9],
            [15, 38, 97, 6],
        ],
        7 | 26 | 58 => &[[2, 45, 101, 7], [7, 46, 82, 8], [13, 45, 104, 6]],
        10 | 35 | 46 => &[
            [3, 50, 109, 9],
            [6, 48, 90, 6],
            [10, 45, 85, 6],
            [14, 38, 97, 8],
        ],
        11 | 29 | 51 => &[
            [1, 38, 114, 6],
            [2, 38, 77, 4],
            [4, 45, 99, 6],
            [5, 38, 74, 7],
            [7, 41, 114, 16],
            [8, 45, 89, 7],
            [10, 46, 112, 14],
            [11, 45, 80, 6],
            [13, 41, 97, 7],
            [15, 39, 80, 14],
            [16, 38, 75, 8],
        ],
        12 | 32 | 52 => &[
            [1, 50, 109, 34],
            [4, 51, 80, 16],
            [5, 50, 90, 14],
            [6, 48, 87, 14],
            [7, 45, 109, 23],
            [10, 41, 82, 7],
            [12, 38, 116, 31],
        ],
        13 | 33 | 53 => &[
            [2, 50, 83, 14],
            [3, 62, 109, 8],
            [6, 50, 77, 7],
            [8, 57, 119, 19],
            [11, 53, 81, 16],
            [12, 50, 92, 20],
            [15, 48, 108, 7],
        ],
        14 | 31 | 55 => &[
            [1, 50, 106, 8],
            [3, 50, 80, 7],
            [4, 53, 120, 16],
            [5, 50, 72, 9],
            [7, 48, 100, 14],
            [8, 50, 81, 8],
            [9, 38, 117, 18],
            [10, 50, 85, 7],
            [12, 45, 82, 7],
            [14, 41, 115, 15],
            [15, 38, 80, 9],
        ],
        15 | 30 | 54 => &[
            [2, 45, 113, 55],
            [5, 50, 88, 9],
            [9, 46, 79, 23],
            [14, 45, 96, 9],
        ],
        16 | 34 | 56 => &[
            [1, 38, 115, 8],
            [3, 41, 78, 15],
            [4, 45, 92, 9],
            [7, 50, 105, 15],
            [8, 53, 81, 19],
            [12, 51, 97, 16],
            [13, 50, 73, 36],
        ],
        17 | 43 | 57 => &[[4, 39, 97, 7], [8, 38, 85, 9], [12, 36, 111, 8]],
        18 | 38 | 47 => &[[2, 48, 79, 7], [5, 45, 108, 8], [10, 41, 87, 9]],
        19 | 45 | 59 => &[[1, 38, 115, 29], [8, 39, 86, 14], [9, 38, 84, 46]],
        22 | 39 | 62 => &[[1, 50, 94, 16], [2, 53, 108, 31], [10, 50, 84, 24]],
        23 | 42 | 63 => &[[3, 41, 104, 7], [9, 45, 82, 7], [15, 38, 117, 8]],
        67 => &[[4, 50, 95, 17], [5, 48, 78, 56]],
        70 => &[[3, 39, 119, 16], [4, 38, 81, 80]],
        _ => &[],
    }
}

// Four-bar cutoff gestures also steer the route at the next phrase boundary.
fn controls(first: usize, t: f64) -> Holds {
    let sweep = |a: f64, b: f64| Some(a * (b / a).powf(t));
    let line = |a, b| Some(a + (b - a) * t);
    match first {
        1 | 25 | 41 => [sweep(246., 575.), line(0.69, 0.81), None, None, None],
        5 | 29 | 45 => [sweep(575., 1280.), None, line(0.37, 0.77), None, None],
        9 | 49 => [sweep(1280., 1880.), line(0.81, 0.91), None, None, None],
        13 | 53 => [
            sweep(1880., 2300.),
            line(0.79, 0.93),
            None,
            None,
            line(0.64, 0.88),
        ],
        17 | 57 => [sweep(2300., 95.), None, None, None, line(0.88, 0.31)],
        33 => [
            sweep(1280., 110.),
            None,
            line(0.76, 0.19),
            sweep(118., 480.),
            None,
        ],
        65 => [sweep(323., 784.), None, line(0.27, 0.62), None, None],
        69 => [sweep(784., 72.), None, None, sweep(155., 481.), None],
        _ => [None; 5],
    }
}

// Set the player's solo in the gap before bar 2. Only the square voice
// states the original. Leave every later quotation to the saw alone.
fn mixer(bar: usize, first: usize, t: f64) -> [f64; 11] {
    let sweep = |a: f64, b: f64| a * (b / a).powf(t);
    let [cut, res, env, decay, accent] = match first {
        1 | 25 | 41 => [sweep(775., 474.), 0.77, 0.55, 190., 0.81],
        5 | 29 | 45 => [sweep(474., 258.), 0.82, 0.46, 149., 0.93],
        9 | 49 => [sweep(258., 757.), 0.81, 0.63, 228., 0.84],
        13 | 53 => [sweep(757., 1260.), 0.78, 0.59, 140., 0.91],
        17 | 57 => [sweep(1260., 275.), 0.83, 0.58, 173., 0.78],
        33 => [sweep(258., 1140.), 0.84, 0.54, 172., 0.87],
        69 => [sweep(340., 128.), 0.67, 0.49, 296., 0.66],
        _ => [340., 0.72, 0.56, 310., 0.71],
    };
    let solo = bar == 2 || bar == 1 && t > 0.23;
    let player = if bar <= 2 { 0.67 } else { 0.92 };
    [
        cut,
        res,
        env,
        decay,
        accent,
        0.96,
        player,
        0.,
        0.,
        0.,
        f64::from(solo),
    ]
}

pub fn render(
    passes: [(u8, &'static str, &'static str); 2],
    annotate: fn(&Chain, &mut Value),
) -> Result<(), Box<dyn Error>> {
    let folder = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .ok_or("Pass a new output folder")?,
    );
    let order = &[
        2, 1, 3, 3, 7, 5, 6, 3, 7, 5, 6, 7, 5, 6, 7, 3, 6, 7, 3, 2, 1, 4, 1, 4, 2, 3, 7, 3, 7, 5,
        6, 3, 5, 6, 7, 3, 2, 1, 3, 4, 2, 3, 7, 5, 6, 7, 5, 6, 5, 3, 6, 7, 5, 6, 7, 3, 5, 7, 3, 2,
        1, 4, 2, 4, 2, 3, 7, 3, 6, 2, 1, 4,
    ];

    let song = duet::Song {
        order,
        route: [Hypnotic, Psychedelic, PeakTime],
        lead: |bar| {
            lead(bar)
                .iter()
                .map(|&[step, pitch, velocity, gate]| {
                    let pitch = match bar {
                        4 | 53 | 55 => pitch - 12,
                        50 | 51 | 57 => pitch + 12,
                        _ => pitch,
                    };
                    [step, pitch, velocity, gate]
                })
                .collect()
        },
        controls,
        mixer,
        annotate,
    };
    let passes = passes.map(|(mode, name, cues)| duet::Pass {
        mode,
        name,
        cues,
        source: None,
    });
    duet::render(&folder, song, passes)
}
