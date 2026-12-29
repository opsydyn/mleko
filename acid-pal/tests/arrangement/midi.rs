//! Human MIDI ingress and the ordinary ACID PAL recording path.
use super::{SOURCE, Score, Step};
use acid_pal::{
    score::proposal::Personality::*,
    studio::{
        Take,
        chain::{Chain, Cue},
    },
};

const BAR: u64 = 80_000;
fn run(first: usize) -> Chain {
    let mut order = [7; 9];
    order[0] = first;
    let score = Score::parse(SOURCE).unwrap().arrange(0, &order).unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    assert!(c.midi_mode(1).is_err());
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(1).unwrap();
    c
}
fn to(c: &mut Chain, end: u64) {
    let mut buf = [0.; 509];
    while c.position() < end {
        let n = (end - c.position()).min(buf.len() as u64) as usize;
        assert!(!c.finished());
        c.fill(&mut buf[..n]);
    }
}
fn row(take: &Take, bar: usize) -> [Step; 16] {
    let score = take.score();
    score.patterns()[score.order()[bar - 1] - 1].steps
}

#[test]
fn calls_follow_the_swung_clock_then_leave_a_bar_for_astra() {
    let mut last = None;
    for period in [128, 509, 512] {
        let mut c = run(7);
        let mut raw = vec![0.; c.frames() as usize];
        // Step 2 starts at 5200, so 2550 belongs to step 1 even though
        // it would round up on an unswung 5000-frame grid.
        for (frame, status, key, velocity) in [
            (2550, 0x91, 38, 96),
            (10000, 0x91, 45, 95),
            (10500, 0x81, 38, 0),
            (12600, 0x92, 45, 0),
            (17800, 0x91, 45, 0),
            (40000, 0x90, 43, 78),
            (42600, 0x80, 43, 42),
        ] {
            let start = c.position() as usize;
            for block in raw[start..frame].chunks_mut(period) {
                c.fill(block)
            }
            c.midi_event(frame as u64, status, key, velocity).unwrap();
        }
        assert_eq!(c.midi_status(), [1, 3, 0, 0, 0, 0, 0, 0]);
        let start = c.position() as usize;
        for block in raw[start..].chunks_mut(period) {
            c.fill(block);
            let [_, _, role, bars, pulse, accent, legato, dropped] = c.midi_status();
            if c.bar() > 1 {
                assert_eq!([bars, pulse, accent, legato, dropped], [1, 1, 33, 66, 0]);
                assert_eq!(
                    role,
                    match c.bar() {
                        2 => 1,
                        3 => 2,
                        _ => 0,
                    }
                );
            }
        }
        let saved = c.take().unwrap().json().unwrap();
        let take = Take::parse(&saved).unwrap();
        let call = row(&take, 2);
        assert_eq!(
            call[0],
            Step::Note {
                pitch: 38,
                gate: 11,
                accent: true,
                slide: true
            }
        );
        assert_eq!(call[1], Step::Tie);
        assert_eq!(
            call[2],
            Step::Note {
                pitch: 45,
                gate: 7,
                accent: false,
                slide: false
            }
        );
        assert_eq!(call[3], Step::Tie);
        assert_eq!(
            call[8],
            Step::Note {
                pitch: 43,
                gate: 6,
                accent: false,
                slide: false
            }
        );
        let answer = row(&take, 3);
        assert_ne!(call, answer);
        assert!(
            answer
                .iter()
                .zip(call)
                .any(|(a, b)| matches!(a, Step::Note { .. }) && b == Step::Rest)
        );
        let mut replay = Chain::replay(&take, 48000).unwrap();
        assert!(replay.midi_mode(1).is_err());
        for block in raw.chunks(512) {
            let mut buf = [0.; 512];
            replay.fill(&mut buf[..block.len()]);
            assert!(
                buf.iter()
                    .zip(block)
                    .all(|(a, b)| a.to_bits() == b.to_bits())
            );
        }
        if let Some(previous) = last {
            assert!(saved == previous);
        }
        last = Some(saved);
    }
}

#[test]
fn early_downbeat_consecutive_calls_and_stale_arrivals_never_rewrite_a_bar() {
    let mut c = run(7);
    c.midi_event(0, 0x90, 36, 78).unwrap();
    to(&mut c, BAR);
    // An early first note and an exact boundary note land in the next
    // bar's first cell. Last note wins and the collision is counted.
    c.midi_event(BAR - 500, 0x90, 51, 70).unwrap();
    c.midi_event(BAR, 0x90, 48, 120).unwrap();
    to(&mut c, BAR + 4100);
    assert_eq!(&c.midi_status()[..4], &[1, 1, 1, 1]);
    c.midi_event(BAR + 3000, 0x80, 48, 0).unwrap();
    assert!(c.midi_event(BAR - 1, 0x90, 38, 90).is_err());
    assert_eq!(c.midi_status()[7], 2);
    to(&mut c, BAR * 2 + 1);
    assert_eq!(c.midi_status()[2], 1);
    to(&mut c, BAR * 3 + 1);
    assert_eq!(c.midi_status()[2], 2);
    to(&mut c, BAR * 9);
    let t = c.take().unwrap();
    assert!(matches!(
        row(&t, 2)[0],
        Step::Note {
            pitch: 36,
            slide: false,
            ..
        }
    ));
    assert!(matches!(
        row(&t, 3)[0],
        Step::Note {
            pitch: 48,
            accent: true,
            ..
        }
    ));
    assert_ne!(row(&t, 3), row(&t, 4));
}

#[test]
fn forget_cut_and_manual_control_prevent_ghost_replies() {
    let mut c = run(7);
    for (status, pitch, vel) in [
        (0xB0, 5, 127),
        (0x90, 11, 127),
        (0x90, 97, 77),
        (0x90, 36, 128),
    ] {
        assert!(c.midi_event(0, status, pitch, vel).is_err());
    }
    assert!(c.midi_event(10, 0x90, 38, 80).is_err());
    c.midi_event(0, 0x90, 40, 102).unwrap();
    to(&mut c, BAR + 10);
    assert_eq!(c.midi_status()[2], 1);
    c.midi_mode(2).unwrap();
    assert_eq!(c.midi_status(), [1, 0, 0, 0, 0, 0, 0, 0]);
    assert_eq!(c.evolution_status()[3], 1);
    to(&mut c, BAR * 2 + 10);
    assert_eq!(c.midi_status()[2], 0);
    c.midi_event(c.position(), 0x90, 43, 120).unwrap();
    c.queue(Cue::Fill(3)).unwrap();
    to(&mut c, BAR * 3 + 1);
    assert_eq!((c.pattern(), c.midi_status()[2]), (3, 3));
    c.midi_event(c.position(), 0x90, 45, 120).unwrap();
    c.cut_answers();
    assert_eq!(c.midi_status(), [0; 8]);
    assert!(c.midi_event(c.position(), 0x90, 48, 90).is_err());
    assert!(c.midi_mode(2).is_err());
    to(&mut c, BAR * 9);
    let t = c.take().unwrap();
    assert!(matches!(row(&t, 2)[0], Step::Note { pitch: 40, .. }));
    assert_eq!(t.score().order()[3..5], [3, 7]);
}

#[test]
fn slide_entrances_and_reserved_replies_win_without_deferring_the_call() {
    for first in [4, 7] {
        let mut c = run(first);
        if first == 7 {
            c.answer(1, &[Score::parse(SOURCE).unwrap().patterns()[1].steps])
                .unwrap();
        }
        to(&mut c, 5500);
        c.midi_event(5200, 0x90, 51, 90).unwrap();
        to(&mut c, BAR + 1);
        assert_eq!(c.midi_status()[2], 3);
        assert_eq!(c.answering().is_some(), first == 7);
        to(&mut c, 2 * BAR + 1);
        assert_eq!(c.midi_status()[2], 0);
        assert!(c.answering().is_none());
    }
}

#[test]
fn exhausted_recording_bank_keeps_the_written_line() {
    let mut score = Score::parse(SOURCE).unwrap();
    while score.patterns().len() < 64 {
        score = score.copy_pattern(score.revision(), 7).unwrap();
    }
    let score = score.arrange(score.revision(), &[7; 4]).unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    c.evolve([Hypnotic, Industrial, PeakTime]).unwrap();
    c.midi_mode(1).unwrap();
    c.midi_event(0, 0x90, 89, 101).unwrap();
    to(&mut c, BAR + 1);
    assert_eq!((c.midi_status()[2], c.evolution_status()[3]), (3, 2));
    to(&mut c, BAR * 4);
    assert_eq!(c.take().unwrap().score().order(), [7; 4]);
}
