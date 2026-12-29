//! Let a song's four strongest figures trade phrases. The other pass uses
//! only that song's highest-ranked figure on the identical controller clock.
#[path = "memory_demo/duet.rs"]
mod duet;
use acid_pal::{history::History, score::proposal::Personality::*, studio::Holds};
use duet::{Pass, Song, Source};
use std::{error::Error, fs, path::PathBuf};

// Sixteenth, pitch, velocity, gate in twelfths of a step. The square line
// answers the first two bars of each phrase. Keep changing the intervals
// so no repeated live figure replaces the stored hooks in either run.
fn lead(bar: usize) -> Vec<[u8; 4]> {
    let answer = |pitch| {
        vec![
            [2, 50, 115, 8],
            [6, pitch, 79, 7],
            [9, 45, 90, 7],
            [14, 38, 105, 6],
        ]
    };
    let skip = |pitch| vec![[3, 38, 109, 6], [8, pitch, 84, 6], [12, 45, 104, 7]];
    let turn = |pitch| {
        vec![
            [1, 45, 115, 8],
            [4, pitch, 89, 15],
            [5, 45, 78, 6],
            [9, 41, 99, 9],
        ]
    };
    let climb = |pitch| {
        vec![
            [1, 38, 109, 9],
            [3, 38, 79, 7],
            [4, 41, 115, 14],
            [5, 45, 84, 6],
            [7, pitch, 100, 7],
            [8, 50, 80, 5],
            [10, 53, 119, 16],
            [11, 57, 86, 17],
            [13, 53, 101, 6],
            [15, 50, 85, 9],
        ]
    };
    let fall = |pitch| {
        vec![
            [2, 57, 117, 14],
            [3, 53, 87, 8],
            [5, 50, 100, 6],
            [6, pitch, 80, 8],
            [8, 51, 116, 15],
            [9, 50, 84, 8],
            [11, 48, 88, 5],
            [12, 45, 102, 7],
            [13, 41, 77, 15],
            [14, 38, 87, 17],
        ]
    };
    let hold = |pitch| {
        vec![
            [2, 38, 85, 81],
            [5, 45, 105, 13],
            [10, pitch, 112, 15],
            [11, 38, 91, 76],
        ]
    };
    match bar {
        2 => vec![
            [1, 45, 114, 15],
            [2, 50, 90, 22],
            [5, 48, 75, 6],
            [8, 45, 105, 10],
            [11, 41, 80, 7],
            [13, 39, 117, 14],
            [14, 38, 85, 26],
        ],
        3 => skip(41),
        7 => answer(51),
        10 => climb(48),
        11 => turn(46),
        14 => fall(53),
        15 => skip(46),
        18 => hold(39),
        19 => answer(48),
        23 => turn(41),
        27 => skip(50),
        31 => answer(53),
        35 => turn(48),
        38 => climb(51),
        39 => skip(39),
        42 => fall(57),
        43 => answer(41),
        46 => hold(46),
        47 => skip(48),
        51 => turn(50),
        55 => answer(57),
        58 => climb(46),
        59 => skip(53),
        62 => hold(41),
        63 => turn(39),
        67 => answer(46),
        71 => vec![[3, 45, 109, 7], [7, 41, 84, 6], [11, 38, 104, 88]],
        _ => vec![],
    }
}

// Three rises and releases. On the middle climb a resonance pull sends
// Astra back a personality before cutoff draws the line upwards again.
fn controls(first: usize, t: f64) -> Holds {
    let sweep = |a: f64, b: f64| Some(a * (b / a).powf(t));
    let line = |a, b| Some(a + (b - a) * t);
    match first {
        1 => [
            sweep(164., 431.),
            line(0.59, 0.78),
            None,
            None,
            line(0.31, 0.69),
        ],
        5 => [sweep(431., 1012.), None, line(0.34, 0.72), None, None],
        9 => [
            sweep(1012., 1980.),
            line(0.78, 0.93),
            None,
            sweep(170., 92.),
            None,
        ],
        13 => [
            sweep(1980., 117.),
            None,
            line(0.65, 0.28),
            None,
            line(0.95, 0.44),
        ],
        17 => [
            sweep(117., 192.),
            line(0.69, 0.53),
            None,
            sweep(252., 440.),
            None,
        ],
        21 => [sweep(192., 456.), line(0.61, 0.83), None, None, None],
        25 => [sweep(456., 509.), line(0.83, 0.72), None, None, None],
        29 => [sweep(509., 973.), None, line(0.25, 0.61), None, None],
        33 => [
            sweep(973., 1630.),
            line(0.78, 0.89),
            None,
            None,
            line(0.54, 0.89),
        ],
        37 => [
            sweep(1630., 2430.),
            line(0.89, 0.94),
            None,
            sweep(197., 98.),
            None,
        ],
        41 => [
            sweep(2430., 85.),
            None,
            line(0.75, 0.17),
            None,
            line(0.96, 0.33),
        ],
        45 => [
            sweep(85., 223.),
            line(0.69, 0.54),
            None,
            sweep(511., 327.),
            None,
        ],
        49 => [sweep(223., 573.), line(0.67, 0.84), None, None, None],
        53 => [
            sweep(573., 1324.),
            None,
            line(0.41, 0.73),
            None,
            line(0.58, 0.94),
        ],
        57 => [
            sweep(1324., 116.),
            line(0.93, 0.71),
            None,
            None,
            line(0.94, 0.44),
        ],
        61 => [sweep(116., 276.), None, line(0.13, 0.43), None, None],
        65 => [sweep(276., 722.), line(0.63, 0.84), None, None, None],
        69 => [
            sweep(722., 70.),
            None,
            None,
            sweep(196., 477.),
            line(0.72, 0.15),
        ],
        _ => unreachable!("complete four-bar phrases"),
    }
}

fn mixer(bar: usize, first: usize, t: f64) -> [f64; 11] {
    let sweep = |a: f64, b: f64| a * (b / a).powf(t);
    let [cut, res, env, decay, accent] = match first {
        1 | 21 | 49 | 65 => [sweep(752., 442.), 0.76, 0.52, 229., 0.83],
        5 | 25 | 53 => [sweep(442., 275.), 0.84, 0.45, 164., 0.89],
        9 | 29 | 57 => [sweep(275., 811.), 0.78, 0.61, 141., 0.94],
        13 | 33 | 41 => [sweep(811., 1230.), 0.86, 0.67, 113., 0.91],
        37 => [sweep(1230., 458.), 0.83, 0.57, 153., 0.88],
        69 => [sweep(442., 93.), 0.66, 0.41, 355., 0.65],
        _ => [sweep(229., 478.), 0.73, 0.49, 417., 0.71],
    };
    let solo = bar == 2 || bar == 1 && t > 0.23;
    let player = if solo { 0.63 } else { 0.9 };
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

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    let input = PathBuf::from(
        args.next()
            .ok_or("Pass the folder with Repertoire.history.json")?,
    );
    let output = PathBuf::from(args.next().ok_or("Pass a new output folder")?);
    let name = "Repertoire.history.json";
    let history = History::from_bundle(&fs::read(input.join(name))?)?;
    let rows = history.remembered_set();
    if rows.len() != 4 {
        return Err("Countercurrent needs four ranked figures".into());
    }
    let source = |rows| {
        Some(Source {
            history: name,
            tip: history.tip().to_owned(),
            rows,
        })
    };
    let song = Song {
        order: &[
            2, 1, 7, 3, 2, 3, 5, 6, 7, 5, 6, 3, 7, 5, 6, 3, 1, 2, 3, 4, 2, 3, 7, 5, 7, 5, 6, 3, 2,
            3, 7, 5, 7, 5, 6, 3, 7, 5, 6, 3, 7, 5, 6, 3, 1, 2, 3, 4, 2, 3, 7, 5, 7, 5, 6, 3, 7, 5,
            6, 3, 1, 2, 3, 4, 2, 3, 7, 5, 3, 2, 1, 4,
        ],
        route: [Hypnotic, Psychedelic, PeakTime],
        lead,
        controls,
        mixer,
        annotate: |run, cue| {
            cue["development_status"] = serde_json::json!(run.development_status());
            cue["imported_status"] = serde_json::json!(run.imported_status());
            cue["repertoire_status"] = serde_json::json!(run.repertoire_status());
        },
    };
    let winner = vec![rows[0]];
    duet::render(
        &output,
        song,
        [
            Pass {
                mode: 8,
                name: "Countercurrent",
                cues: "Cues.json",
                source: source(rows),
            },
            Pass {
                mode: 8,
                name: "Countercurrent-A",
                cues: "Countercurrent-A.cues.json",
                source: source(winner),
            },
        ],
    )
}
