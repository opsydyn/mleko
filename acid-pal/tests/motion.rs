//! A Steps performance has one linear sample clock. Its source bar selects
//! the patch, never the offset of the saved movements.
#![cfg(feature = "player")]
use acid_pal::player::{Mode, Player};

fn frame(bar: usize) -> usize {
    (bar * 240 * 48000 + 71) / 142
}

fn steps(p: &mut Player, bar: usize) {
    p.edit_bar(bar).unwrap();
    p.pattern_cell(2, 0, 38, true, false, 7).unwrap();
    p.pattern_cell(2, 14, 38, false, true, 7).unwrap();
    p.pattern_cell(2, 15, -1, false, false, 7).unwrap();
    p.pattern_cell(7, 0, 50, true, false, 7).unwrap();
    p.pattern_cell(7, 1, 38, true, false, 7).unwrap();
    p.pattern_cell(7, 15, 50, true, true, 7).unwrap();
    p.launch(&[2, 7, 7]).unwrap();
}

#[test]
fn recording_arms_at_the_next_bar_and_replays_all_five_lanes_sample_for_sample() {
    let mut p = Player::fitted_loops().unwrap();
    p.select(true, false);
    steps(&mut p, 47);
    p.play(true);
    p.fill(&mut [0.; 271]);
    p.steps_take(Mode::Record).unwrap();
    assert!(p.steps_waiting());
    p.set(2, Some(0.74)).unwrap();
    p.fill(&mut vec![0.; frame(48) - frame(47) - 272]);
    assert!(p.steps_waiting());
    p.fill(&mut [0.]);
    assert!(!p.steps_waiting());
    assert_eq!(p.mode(), Mode::Record);
    assert_eq!(p.position(), 0);
    assert_eq!(p.pattern_slot(), 2);
    assert_eq!(p.held(2), Some(0.74));
    assert!(p.launch(&[1]).is_err());
    assert!(p.pattern_cell(2, 10, 45, true, false, 7).is_err());
    let mut recorded = vec![0.; frame(3)];
    let mut cursor = 0;
    for (at, knob, target) in [
        (57, 0, Some(992.)),
        (frame(1) - 1, 3, Some(333.)),
        (frame(1), 1, Some(0.8)),
        (frame(1) + 1, 4, Some(1.)),
        (frame(2), 2, None),
        (frame(3) - 245, 0, None),
    ] {
        p.fill(&mut recorded[cursor..at]);
        p.set(knob, target).unwrap();
        cursor = at;
    }
    p.fill(&mut recorded[cursor..]);
    assert!(!p.running());
    assert_eq!(p.take_frames() as usize, frame(3));
    assert_eq!(p.take_progress() as usize, frame(3));
    assert_eq!(p.moves().len(), 6);
    assert_eq!(p.moves()[3].frame as usize, frame(1) + 1);
    assert!(recorded.iter().any(|x| x.abs() > 0.1));
    assert!(p.replay());
    let mut output = vec![0.; frame(3)];
    for part in output.chunks_mut(113) {
        p.fill(part);
    }
    assert_eq!(recorded, output);
    assert_eq!(p.reused_frames(), 0);
    assert!(!p.running());
    assert!(p.replay());
    assert_eq!(p.take_progress(), 0);
    p.fill(&mut output[..42]);
    assert_eq!(p.take_progress(), 42);
    p.set(0, Some(1420.)).unwrap();
    p.fill(&mut output[42..]);
    assert_ne!(recorded, output);
    assert_eq!(p.moves().len(), 6);
    assert!(p.replay());
    p.fill(&mut output);
    assert_eq!(recorded, output);
}

#[test]
fn early_finish_and_cancel_preserve_independent_pressure_take() {
    let mut p = Player::new().unwrap();
    p.record();
    p.fill(&mut [0.; 500]);
    p.set(3, Some(121.)).unwrap();
    p.fill(&mut [0.; 4096]);
    p.play(false);
    p.fill(&mut [0.; 256]);
    steps(&mut p, 28);
    assert_eq!(p.take_frames(), 0);
    p.record();
    p.fill(&mut vec![0.; frame(1) + 33]);
    p.set(4, Some(0.26)).unwrap();
    p.fill(&mut [0.; 301]);
    p.play(false);
    p.fill(&mut [0.; 256]);
    assert_eq!(p.take_frames() as usize, frame(1) + 334);
    assert!(p.replay());
    p.fill(&mut vec![0.; frame(1) + 334]);
    assert!(!p.running());
    assert_eq!(p.take_progress() as usize, frame(1) + 334);
    p.play(true);
    p.fill(&mut [0.; 300]);
    p.record();
    assert!(p.steps_waiting());
    p.play(false);
    p.fill(&mut [0.; 256]);
    assert_eq!(p.take_frames() as usize, frame(1) + 334);
    p.cue(0).unwrap();
    assert_eq!(p.take_frames(), 4596);
    assert_eq!(p.moves()[0].index, 3);
    assert!(p.replay());
    p.fill(&mut [0.; 4596]);
    assert!(!p.running());
}
