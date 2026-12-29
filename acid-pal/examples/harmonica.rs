//! AP-001 / The Harmonica. Original D Phrygian acid line.
//! Print the editable score with cargo run --release --example harmonica.
use acid_pal::score::{Curve, Score, Step};
use serde_json::{Value, json};
use std::error::Error;

// Four groups of four sixteenths. ! is accent, > slides into the next
// attack, / sets gate twelfths. A dash extends and a dot leaves space.
fn pattern(line: &str) -> Value {
    let steps: Vec<_> = line
        .split_whitespace()
        .map(|s| match s {
            "." => Step::Rest,
            "-" => Step::Tie,
            _ => {
                let (pitch, gate) = s
                    .trim_end_matches(['!', '>'])
                    .split_once('/')
                    .unwrap_or((s.trim_end_matches(['!', '>']), "7"));
                Step::Note {
                    pitch: pitch.parse().unwrap(),
                    accent: s.contains('!'),
                    slide: s.contains('>'),
                    gate: gate.parse().unwrap(),
                }
            }
        })
        .collect();
    assert_eq!(steps.len(), 16, "{line}");
    json!({"cutoff_hz":135, "steps":steps})
}

fn song() -> Result<Score, Box<dyn Error>> {
    let bank = [
        // Low call, distant answer, pickup, and an empty tail for the exit.
        "38/5! . . .   . . 38/4 .     38/6 . . .    . . . .",
        "38/6! . . .   . . 38/4 .     45/4 . 39> 38/9   - . . .",
        "38! . 38/3 .    . 45/4 . 38   38! . . 36>   38/10 - . 50/3",
        "38/9! - - .   . . . .    . . . .    . . . .",
        // Core two-bar pickup and alternate answers.
        "38/6! . 38> 39   38/4 . 50!> 38   . 38/5 45 .    36> 38/9 . 38/4",
        "38/6! . 38> 39   38/4 . 50!> 38   . 38/5 45 .    41! . 39> 38",
        "38/5! . 38 .    45/6 . 48> 50!   38/4 . 38 .   39> 38/10 - .",
        "38/6! . 38> 39   38/4 . 50!> 38   . 38/5 45 .    36> 38 . 50!>",
        // Sustained high answer, then the low line catches up.
        "50/9! - 51> 50   - . 45/4 .   38! . 41/6 .   39> 38/10 - .",
        "38/4 . 45/5 38!   . 38 41> 45   38/5! . 50/4 .   48> 45! . 41/4",
        "38! 38/3 . 50>   38 . 39/4! 38   . 45/5 . 38   41> 39> 38! .",
        "38! . 38/4 45   . 38> 50! 38   38/4 . 48!> 45   . 41/5 . 39>",
        // Held notes in the centre leave room for the filter decay.
        "38/9! - - .    . . . .    45> 46/10 - -    . . . .",
        "50/10! - - -    . . . 51>    50/10 - - .    45/6 . . .",
        "38/8 . . 45>    46/9 - . .    . . 45> 41    39/9! - - .",
        "38/7! . 38 .    . 39> 41/8 -    38! . 45 .   48> 50/10 - .",
        // Last lift. These stay close to the original rhythmic cell.
        "38! . 38> 39    38/4 38 50!> 38    45! . 38/5 36    38! . 50/5 48>",
        "45! . 38/4 39    . 38> 50! 38    . 38/5 45> 50    51!> 50 . 45/4",
        "38/4! 38 . 50>   38 . 39/5! 38   38! . 50> 48   45/6 . 41!> 39>",
        "38! . 38> 39   38/5 . 50!> 38    . 38/4 45 .    36> 38/11 - -",
    ]
    .map(pattern);
    let mut s=Score::parse(&json!({
        "version":1,"revision":0,"locked":false,"bpm":142,"swing":52,
        "patch":{"wave":"saw","resonance":0.84,"env_mod":0.57,"decay_ms":210,"accent":0.77,"drive":0.43},
        "patterns":bank
    }).to_string())?;
    // One row per scene. Every row is made from explicit eight-bar phrases.
    let scenes: [(&str, &[usize]); 8] = [
        ("Dusk", &[1, 1, 1, 2, 1, 1, 2, 3, 1, 3, 1, 2, 3, 3, 3, 8]),
        (
            "Tracks",
            &[
                5, 5, 5, 6, 5, 5, 5, 7, 5, 5, 5, 6, 5, 5, 7, 8, 5, 5, 5, 6, 5, 7, 5, 6, 5, 5, 5, 8,
                5, 5, 7, 20,
            ],
        ),
        (
            "Heat",
            &[
                5, 5, 9, 6, 5, 5, 9, 8, 5, 10, 5, 6, 5, 10, 9, 8, 11, 11, 5, 10, 11, 11, 5, 12, 11,
                11, 9, 10, 11, 12, 9, 20,
            ],
        ),
        (
            "Mirage",
            &[
                13, 13, 13, 15, 13, 13, 14, 15, 13, 13, 14, 15, 13, 14, 15, 4,
            ],
        ),
        (
            "Signals",
            &[
                13, 3, 13, 16, 3, 3, 15, 16, 5, 5, 16, 6, 5, 5, 16, 8, 11, 11, 16, 12, 11, 16, 9, 8,
            ],
        ),
        (
            "Pursuit",
            &[
                5, 10, 5, 6, 5, 10, 5, 8, 11, 11, 9, 12, 11, 11, 10, 12, 11, 11, 9, 12, 11, 16, 14,
                4,
            ],
        ),
        (
            "High Noon",
            &[
                17, 18, 5, 8, 17, 18, 5, 12, 17, 18, 11, 8, 17, 18, 19, 12, 17, 18, 5, 19, 17, 18,
                9, 8, 11, 11, 19, 12, 5, 5, 6, 20,
            ],
        ),
        ("Dust", &[5, 5, 5, 6, 5, 3, 5, 20, 3, 3, 1, 2, 1, 1, 2, 4]),
    ];
    let order: Vec<_> = scenes
        .iter()
        .flat_map(|(_, bars)| bars.iter().copied())
        .collect();
    s = s.arrange(s.revision(), &order)?;
    let mut bar = 1;
    for (name, part) in scenes {
        s = s.label(s.revision(), bar, bar + part.len() - 1, Some(name))?;
        bar += part.len();
    }
    use Curve::{EaseIn as In, EaseOut as Out, Linear as Line, Smooth as S};
    // Targets at downbeats. Frequency and decay are logarithmic. Short pulls
    // inside long sweeps keep the same notes answering at different intensities.
    let gestures = [
        (1, Line, 86, 55, 25, 118, 46),
        (8, In, 162, 72, 48, 182, 65),
        (9, Out, 107, 74, 37, 110, 66),
        (15, S, 250, 86, 60, 205, 83),
        (16, Line, 123, 83, 43, 142, 78),
        (17, Line, 165, 83, 58, 189, 78),
        (24, In, 445, 91, 67, 287, 88),
        (25, Line, 213, 88, 45, 138, 76),
        (31, S, 640, 93, 64, 237, 85),
        (33, Out, 155, 79, 59, 157, 87),
        (39, S, 317, 96, 72, 324, 91),
        (41, In, 281, 85, 54, 213, 82),
        (47, In, 1180, 94, 68, 337, 95),
        (48, Line, 146, 69, 32, 95, 58),
        (49, Line, 315, 86, 64, 233, 89),
        (55, S, 912, 95, 78, 342, 95),
        (57, Out, 274, 91, 57, 170, 84),
        (63, In, 1470, 97, 62, 273, 98),
        (65, Line, 366, 88, 73, 239, 94),
        (70, S, 870, 96, 65, 344, 95),
        (72, Out, 405, 93, 57, 184, 81),
        (77, In, 1840, 98, 68, 307, 98),
        (80, Out, 152, 84, 38, 526, 51),
        (81, Line, 90, 68, 27, 841, 29),
        (87, S, 236, 90, 32, 1200, 43),
        (89, Line, 157, 79, 42, 727, 41),
        (94, In, 790, 95, 52, 1090, 64),
        (96, Out, 104, 75, 31, 443, 37),
        (97, Line, 134, 85, 39, 618, 47),
        (104, S, 258, 94, 56, 367, 73),
        (105, Line, 151, 88, 49, 135, 81),
        (111, S, 526, 94, 68, 251, 87),
        (113, Out, 316, 91, 52, 173, 88),
        (119, In, 1920, 98, 70, 354, 99),
        (120, Line, 124, 80, 40, 107, 49),
        (121, Line, 395, 91, 65, 222, 92),
        (128, S, 1090, 96, 76, 281, 96),
        (129, Line, 233, 85, 53, 181, 77),
        (134, In, 850, 98, 64, 271, 98),
        (136, Out, 394, 92, 51, 160, 91),
        (142, In, 1540, 96, 77, 320, 99),
        (143, Line, 422, 91, 62, 480, 86),
        (144, Line, 78, 48, 22, 116, 34),
        (145, Line, 412, 94, 72, 254, 96),
        (151, In, 1570, 98, 64, 316, 98),
        (153, Out, 367, 87, 52, 146, 83),
        (158, S, 1050, 94, 74, 284, 97),
        (160, Line, 685, 93, 59, 177, 89),
        (165, In, 1980, 99, 68, 362, 99),
        (167, Out, 487, 90, 58, 201, 87),
        (172, S, 1310, 96, 64, 250, 96),
        (176, Out, 255, 86, 49, 182, 79),
        (177, Line, 334, 84, 59, 215, 82),
        (183, S, 171, 89, 44, 156, 76),
        (185, Out, 226, 79, 53, 184, 74),
        (191, S, 96, 62, 27, 142, 50),
        (192, Line, 74, 48, 18, 105, 24),
    ];
    let mut prev = 1;
    for (bar, shape, hz, res, env, ms, acc) in gestures {
        s = s.curve(
            s.revision(),
            prev,
            bar,
            [
                hz as f64,
                res as f64 / 100.,
                env as f64 / 100.,
                ms as f64,
                acc as f64 / 100.,
            ]
            .map(Some),
            shape,
        )?;
        prev = bar;
    }
    Ok(s)
}

fn main() -> Result<(), Box<dyn Error>> {
    let s = song()?;
    assert_eq!(s.bars(), 192);
    for part in s.sections() {
        s.clip(part.first, part.last)?;
    }
    println!("{}", s.json()?);
    Ok(())
}
