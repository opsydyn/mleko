//! Start a new performance with either side of a verified favourite pair.
//! Only two statements of the new turn at bars 42 and 44 take over.
#[path = "memory_demo/duet.rs"]
mod duet;
use acid_pal::{history::History, score::proposal::Personality::*, studio::Holds};
use duet::{Pass, Song, Source};
use std::{
    error::Error,
    fs,
    path::{Path, PathBuf},
};

// Step, pitch, velocity and gate in twelfths. Each shape changes a single
// interval until the player deliberately confirms a new favourite.
fn lead(bar: usize) -> Vec<[u8; 4]> {
    let stab = |pitch| {
        vec![
            [2, 45, 117, 27],
            [4, 46, 77, 29],
            [10, pitch, 90, 6],
            [13, 38, 109, 28],
        ]
    };
    let trip = |pitch| {
        vec![
            [1, 38, 115, 5],
            [3, 38, 87, 7],
            [5, 45, 99, 6],
            [6, pitch, 81, 9],
            [8, 50, 120, 15],
            [9, 45, 91, 7],
            [12, 41, 81, 9],
            [15, 38, 106, 7],
        ]
    };
    let tumble = |pitch| {
        vec![
            [1, 57, 116, 19],
            [4, 53, 79, 14],
            [5, 51, 81, 14],
            [6, 50, 99, 7],
            [8, pitch, 106, 6],
            [10, 45, 77, 9],
            [12, 41, 113, 14],
            [13, 38, 80, 26],
        ]
    };
    let kick = |pitch| {
        vec![
            [1, 38, 118, 7],
            [2, 38, 75, 6],
            [3, 41, 86, 13],
            [4, 45, 107, 9],
            [6, 38, 73, 6],
            [7, pitch, 93, 13],
            [8, 50, 115, 8],
            [9, 38, 85, 7],
            [11, 38, 110, 6],
            [12, 45, 89, 8],
            [14, 46, 117, 16],
            [15, 45, 91, 15],
        ]
    };
    let breath = |pitch| vec![[3, 38, 105, 7], [8, pitch, 88, 9], [11, 45, 117, 7]];
    let pedal = |pitch| {
        vec![
            [1, 45, 110, 72],
            [4, pitch, 80, 14],
            [8, 41, 91, 8],
            [11, 39, 106, 14],
            [12, 38, 82, 91],
        ]
    };
    match bar {
        2 => stab(45),
        4 => trip(41),
        5 => tumble(48),
        6 => kick(46),
        7 => breath(39),
        10 => stab(50),
        11 => trip(48),
        12 => kick(53),
        14 => tumble(53),
        15 => breath(46),
        18 => kick(45),
        19 => pedal(46),
        22 => stab(41),
        23 => breath(36),
        26 => trip(46),
        27 => tumble(51),
        28 => pedal(53),
        30 => kick(51),
        31 => breath(41),
        34 => tumble(57),
        35 => trip(50),
        36 => pedal(50),
        38 => stab(38),
        39 => breath(48),
        42 | 44 => {
            // Solo the first statement. Displace the accents and lift it
            // an octave against the sequencer on the second statement.
            let mut row = vec![
                [1, 38, 109, 8],
                [4, 41, 83, 16],
                [5, 45, 91, 8],
                [7, 46, 120, 19],
                [10, 45, 81, 16],
                [11, 41, 83, 8],
                [14, 39, 111, 14],
                [15, 38, 84, 17],
            ];
            if bar == 44 {
                for note in &mut row {
                    note[1] += 12;
                    note[2] = if note[2] >= 96 { 83 } else { 107 };
                }
            }
            row
        }
        46 => trip(39),
        47 => breath(50),
        50 => tumble(46),
        51 => kick(57),
        52 => pedal(57),
        54 => stab(48),
        55 => breath(53),
        58 => vec![[3, 46, 116, 14], [4, 45, 81, 60], [12, 38, 106, 49]],
        _ => vec![],
    }
}

fn controls(first: usize, t: f64) -> Holds {
    let sweep = |a: f64, b: f64| Some(a * (b / a).powf(t));
    let line = |a, b| Some(a + (b - a) * t);
    match first {
        1 => [sweep(184., 428.), line(0.61, 0.79), None, None, None],
        5 => [sweep(428., 924.), None, line(0.36, 0.75), None, None],
        9 => [sweep(924., 1810.), line(0.78, 0.91), None, None, None],
        13 => [sweep(1810., 1320.), None, line(0.71, 0.42), None, None],
        17 => [sweep(1320., 110.), None, None, None, line(0.85, 0.37)],
        25 => [sweep(312., 675.), None, None, sweep(92., 205.), None],
        29 => [sweep(675., 1620.), line(0.76, 0.92), None, None, None],
        33 => [sweep(1620., 114.), None, line(0.79, 0.21), None, None],
        41 => [sweep(343., 815.), line(0.62, 0.84), None, None, None],
        45 => [sweep(815., 2030.), None, None, sweep(216., 91.), None],
        49 => [sweep(2030., 87.), None, None, None, line(0.96, 0.37)],
        57 => [sweep(355., 68.), None, None, sweep(144., 419.), None],
        _ => [None; 5],
    }
}

fn mixer(bar: usize, first: usize, t: f64) -> [f64; 11] {
    let sweep = |a: f64, b: f64| a * (b / a).powf(t);
    let [cut, res, env, decay, accent] = match first {
        1 | 25 | 41 => [sweep(652., 374.), 0.75, 0.5, 233., 0.85],
        5 | 29 | 45 => [sweep(374., 227.), 0.82, 0.59, 114., 0.92],
        9 | 33 | 49 => [sweep(227., 1240.), 0.84, 0.63, 181., 0.85],
        13 | 17 => [sweep(1240., 412.), 0.78, 0.64, 213., 0.74],
        57 => [sweep(571., 167.), 0.72, 0.34, 369., 0.69],
        _ => [319., 0.71, 0.42, 310., 0.72],
    };
    let solo = bar == 2 || bar == 42 || (bar == 1 || bar == 41) && t > 0.24;
    let player = if solo { 0.67 } else { 0.9 };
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

fn chosen(folder: &Path, name: &'static str) -> Result<Source, Box<dyn Error>> {
    let history = History::from_bundle(&fs::read(folder.join(name))?)?;
    let (bar, row) = history
        .remembered()?
        .ok_or("choose a favourite in each history")?;
    Ok(Source {
        history: name,
        tip: history.tip().to_owned(),
        rows: vec![(bar, row)],
    })
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    let input = PathBuf::from(
        args.next()
            .ok_or("Pass the folder with A.history.json and B.history.json")?,
    );
    let output = PathBuf::from(args.next().ok_or("Pass a new output folder")?);
    let a = chosen(&input, "A.history.json")?;
    let b = chosen(&input, "B.history.json")?;
    if a.rows[0].1 == b.rows[0].1 {
        return Err("choose two distinct figures".into());
    }
    let song = Song {
        order: &[
            3, 1, 2, 5, 6, 7, 5, 3, 6, 5, 7, 6, 5, 7, 6, 3, 7, 6, 5, 2, 1, 3, 1, 4, 5, 6, 7, 5, 3,
            7, 6, 2, 7, 6, 5, 3, 4, 1, 3, 4, 6, 2, 3, 7, 5, 6, 7, 3, 5, 7, 6, 5, 4, 2, 1, 4, 3, 2,
            1, 4,
        ],
        route: [Industrial, Psychedelic, PeakTime],
        lead,
        controls,
        mixer,
        annotate: |run, cue| {
            cue["development_status"] = serde_json::json!(run.development_status());
            cue["imported_status"] = serde_json::json!(run.imported_status());
        },
    };
    duet::render(
        &output,
        song,
        [
            Pass {
                mode: 8,
                name: "Afterimage",
                cues: "Cues.json",
                source: Some(b),
            },
            Pass {
                mode: 8,
                name: "Afterimage-A",
                cues: "Afterimage-A.cues.json",
                source: Some(a),
            },
        ],
    )
}
