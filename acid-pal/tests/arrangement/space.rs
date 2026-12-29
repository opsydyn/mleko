//! Direct with space keeps the player's voice while changing Astra's score.
use super::{SOURCE, Score, Step};
use acid_pal::{
    score::proposal::Personality::*,
    studio::{
        Take,
        chain::{Chain, Cue},
    },
};

const RATE: u32 = 48_000;
const BAR: usize = 80_000;

fn start(mode: u8, order: &[usize]) -> Chain {
    let score = Score::parse(SOURCE).unwrap().arrange(0, order).unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), RATE, true).unwrap();
    assert!(c.midi_mode(mode).is_err());
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(mode).unwrap();
    assert_eq!(c.space(), mode == 4);
    assert!(c.direct());
    c
}

fn row(take: &Take, bar: usize) -> [Step; 16] {
    take.score().patterns()[take.score().order()[bar - 1] - 1].steps
}

fn occupied(row: &[Step; 16]) -> usize {
    row.iter().filter(|s| **s != Step::Rest).count()
}

#[test]
fn dense_calls_keep_the_player_and_shorten_the_next_reply() {
    fn pass(mode: u8, period: usize) -> (Take, usize, Vec<f32>) {
        let mut c = start(mode, &[7; 2]);
        let mut audio = vec![0.; 2 * BAR];
        // Occupy steps 1–8 and 13–14. Most of the call consists of ties.
        for (at, note, velocity) in [(0, 41, 99), (39000, 41, 0), (60000, 48, 80), (70000, 48, 0)] {
            for block in audio[c.position() as usize..at].chunks_mut(period) {
                c.fill(block);
            }
            c.midi_event(at as u64, 0x90, note, velocity).unwrap();
        }
        for block in audio[c.position() as usize..].chunks_mut(period) {
            c.fill(block);
        }
        assert_eq!(&c.midi_status()[2..4], &[2, 1]);
        let saved = c.space_saved();
        let take = Take::parse(&c.take().unwrap().json().unwrap()).unwrap();
        assert_eq!(take.monitor_count(), 4);
        (take, saved, audio)
    }

    let (direct, zero, reference) = pass(3, 128);
    let (space, saved, live) = pass(4, 128);
    assert_eq!(zero, 0);
    assert_eq!(&live[..BAR], &reference[..BAR]);
    let reply = row(&space, 2);
    assert_eq!(saved, occupied(&row(&direct, 2)) - occupied(&reply));
    assert!(saved > 0);
    assert!((1..=2).contains(&occupied(&reply)));
    assert_eq!(reply[..8], [Step::Rest; 8]);
    assert_eq!(reply[12..14], [Step::Rest; 2]);
    assert!(
        reply
            .iter()
            .all(|s| matches!(s, Step::Rest | Step::Note { gate: 1..=6, .. }))
    );

    let (again, count, audio) = pass(4, 509);
    assert_eq!(count, saved);
    assert!(again.json().unwrap() == space.json().unwrap());
    assert!(audio == live);
    let mut replay = Chain::replay(&space, RATE).unwrap();
    for block in live.chunks(512) {
        let mut pcm = [0.; 512];
        replay.fill(&mut pcm);
        assert!(
            pcm.iter()
                .zip(block)
                .all(|(a, b)| a.to_bits() == b.to_bits())
        );
    }
}

#[test]
fn held_notes_keep_the_downbeat_then_get_a_bar_to_themselves() {
    let mut c = start(4, &[7; 4]);
    c.fill(&mut vec![0.; 60_000]);
    c.midi_event(c.position(), 0x90, 48, 110).unwrap();
    c.fill(&mut vec![0.; 20_001]);
    assert_eq!(&c.midi_status()[2..4], &[2, 1]);
    c.fill(&mut vec![0.; BAR]);
    assert_eq!(c.monitor_key(), 48);
    assert_eq!(&c.midi_status()[2..4], &[0, 1]);
    let saved = c.space_saved();
    c.midi_event(c.position(), 0x90, 48, 0).unwrap();
    c.fill(&mut vec![0.; 2 * BAR - 1]);
    assert_eq!(c.space_saved(), 0);
    let take = c.take().unwrap();
    assert_eq!(row(&take, 2)[..4], [Step::Rest; 4]);
    assert_eq!(row(&take, 3), [Step::Rest; 16]);
    assert_eq!(saved, occupied(&row(&take, 1)));
    assert!(occupied(&row(&take, 4)) > 0);
}

#[test]
fn a_pickup_after_a_release_is_not_a_continuous_hold() {
    let mut c = start(4, &[7; 4]);
    c.midi_event(0, 0x90, 48, 98).unwrap();
    c.fill(&mut vec![0.; BAR + 1]);
    c.midi_event(c.position(), 0x80, 48, 0).unwrap();
    c.fill(&mut vec![0.; BAR - 501]);
    c.midi_event(c.position(), 0x90, 48, 98).unwrap();
    c.fill(&mut [0.; 501]);
    assert_eq!(c.space_saved(), 0);
    assert_eq!(&c.midi_status()[1..4], &[1, 0, 1]);
    c.stop();
    c.fill(&mut [0.; 256]);
    assert!(occupied(&row(&c.take().unwrap(), 3)) > 0);
}

#[test]
fn a_full_call_can_rest_but_never_erases_a_fill_a_reservation_or_a_slide_landing() {
    for case in 0..4 {
        let mut c = start(4, &[if case == 3 { 4 } else { 7 }, 7, 7]);
        match case {
            1 => c.queue(Cue::Fill(3)).unwrap(),
            2 => c
                .answer(1, &[Score::parse(SOURCE).unwrap().patterns()[1].steps])
                .unwrap(),
            _ => {}
        }
        c.midi_event(0, 0x91, 51, 98).unwrap();
        c.fill(&mut vec![0.; BAR + 1]);
        if case == 0 {
            assert_eq!(c.midi_status()[2], 2);
            assert!(c.space_saved() > 0);
        } else {
            assert_eq!(c.midi_status()[2], 3);
            assert_eq!(c.space_saved(), 0);
        }
        c.stop();
        c.fill(&mut [0.; 256]);
        let take = c.take().unwrap();
        match case {
            0 => assert_eq!(row(&take, 2), [Step::Rest; 16]),
            1 => assert_eq!(take.score().order()[1], 3),
            2 => assert_eq!(take.score().order()[1], 2),
            _ => assert!(matches!(row(&take, 2)[0], Step::Note { .. })),
        }
    }
}

#[test]
fn forget_releases_the_hold_and_clears_history_without_changing_route() {
    let mut c = start(4, &[7; 4]);
    c.midi_event(0, 0x90, 53, 106).unwrap();
    c.fill(&mut vec![0.; BAR + 1]);
    assert!(c.space_saved() > 0);
    assert!(c.midi_mode(9).is_err());
    c.midi_mode(2).unwrap();
    assert!(c.space() && c.direct());
    assert_eq!(c.monitor_key(), 0);
    assert_eq!(c.space_saved(), 0);
    assert_eq!(c.midi_status(), [1, 0, 0, 0, 0, 0, 0, 0]);
    for mode in [3, 2, 1, 2, 0] {
        c.midi_mode(mode).unwrap();
        assert!(!c.space());
    }
    assert!(c.midi_mode(2).is_err());
}
