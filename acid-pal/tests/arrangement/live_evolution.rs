//! Live decisions must survive the same clock, recorder and manual cue paths as the deck.
use super::{SOURCE, Score, Step};
use acid_pal::{
    clock::{Action, Plan},
    score::{
        Error,
        proposal::Personality::{self, Hypnotic, PeakTime, Psychedelic},
    },
    studio::{
        Take,
        chain::{Chain, Cue},
    },
};

const ROUTE: [Personality; 3] = [Hypnotic, Psychedelic, PeakTime];

fn through(run: &mut Chain, bar: usize) {
    let mut block = [0.; 509];
    while run.bar() < bar {
        assert!(!run.finished());
        run.fill(&mut block);
    }
}

fn steps(score: &Score, bar: usize) -> [Step; 16] {
    score.patterns()[score.order()[bar - 1] - 1].steps
}

#[test]
fn two_lifts_breakdown_and_recall_replay_exactly_on_the_swung_clock() {
    let mut source: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    source["bpm"] = 143.into();
    source["swing"] = 65.into();
    let mut order = [5; 17];
    order[0] = 7;
    let score = Score::parse(&source.to_string())
        .unwrap()
        .arrange(0, &order)
        .unwrap();
    let rate = 44100;
    let plan = Plan::new(&score, 1, rate).unwrap();
    let downbeats: Vec<_> = plan
        .events()
        .iter()
        .filter(|e| matches!(e.action, Action::Sweep { .. }))
        .map(|e| e.frame)
        .collect();
    let gestures = [(0, 130.), (2, 350.), (6, 1100.), (10, 140.)];
    let mut prior = None;
    for period in [128, 509] {
        let mut run = Chain::new(score.clone(), score.wave(), rate, true).unwrap();
        run.evolve(ROUTE).unwrap();
        let mut heard = vec![0.; run.frames() as usize];
        let mut states = Vec::new();
        for (i, &frame) in downbeats.iter().enumerate() {
            // The last sample before the downbeat belongs to the previous phrase.
            assert_eq!(run.bar(), i.max(1));
            if let Some((_, value)) = gestures.iter().find(|(at, _)| *at == i) {
                run.set([Some(*value), Some(0.79), None, None, None])
                    .unwrap();
            }
            let end = downbeats.get(i + 1).copied().unwrap_or(run.frames());
            for block in heard[frame as usize..end as usize].chunks_mut(period) {
                run.fill(block);
            }
            assert_eq!(run.bar(), i + 1);
            states.push(run.evolution_status());
        }
        assert_eq!(&states[4][..3], &[1, 3, 2]);
        assert_eq!(&states[8][..3], &[3, 4, 2]);
        assert_eq!(states[12][2], 4);
        assert_eq!(states[16][2], 5);
        for first in [4, 8] {
            let blend = &states[first..first + 4];
            assert!(blend.windows(2).all(|pair| pair[0][4] < pair[1][4]));
            assert!(blend.iter().all(|s| s[3] == 1 && s[4] <= 100));
        }
        let raw = run.take().unwrap().json().unwrap();
        let take = Take::parse(&raw).unwrap();
        // The opening motif is absent from the backing after the first bar.
        assert_ne!(steps(&score, 17), steps(&score, 1));
        assert_eq!(steps(take.score(), 17), steps(&score, 1));
        assert_ne!(steps(take.score(), 12), steps(&score, 12));
        let pickup = steps(take.score(), 16);
        assert_eq!(&pickup[..15], &[Step::Rest; 15]);
        assert!(matches!(pickup[15], Step::Note { slide: true, .. }));
        let moves = serde_json::from_str::<serde_json::Value>(&raw).unwrap();
        for (lane, expected) in [
            (
                0,
                gestures
                    .map(|(bar, value)| (downbeats[bar], value))
                    .to_vec(),
            ),
            (1, vec![(0, 0.79)]),
        ] {
            let held: Vec<_> = moves["moves"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|m| m["index"] == lane)
                .map(|m| (m["frame"].as_u64().unwrap(), m["value"].as_f64().unwrap()))
                .collect();
            assert_eq!(held, expected, "automation overwrote a held lane");
        }
        let mut replay = Chain::replay(&take, rate).unwrap();
        assert!(replay.evolve(ROUTE).is_err());
        for block in heard.chunks(512) {
            let mut rendered = [0.; 512];
            replay.fill(&mut rendered[..block.len()]);
            assert!(
                rendered
                    .iter()
                    .zip(block)
                    .all(|(a, b)| a.to_bits() == b.to_bits())
            );
        }
        if let Some(previous) = prior {
            assert!(raw == previous, "the callback period changed the take");
        }
        prior = Some(raw);
    }
}

#[test]
fn invalid_routes_stale_passes_and_locks_cannot_take_control() {
    let live = |src: &str| {
        let score = Score::parse(src).unwrap();
        Chain::new(score.clone(), score.wave(), 48000, false).unwrap()
    };
    let mut source: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    source["locked"] = true.into();
    assert!(matches!(
        live(&source.to_string()).evolve(ROUTE),
        Err(Error::Locked)
    ));
    source["locked"] = false.into();
    source["revision"] = u64::MAX.into();
    assert!(live(&source.to_string()).evolve(ROUTE).is_err());
    let mut run = live(SOURCE);
    for bad in [
        [Hypnotic, Hypnotic, PeakTime],
        [Hypnotic, PeakTime, PeakTime],
    ] {
        assert!(run.evolve(bad).is_err());
        assert_eq!(run.evolution_status()[2], 0);
    }
    run.queue(Cue::Latch(7)).unwrap();
    assert!(run.evolve(ROUTE).is_err());
    assert_eq!(run.pending(), Some(Cue::Latch(7)));
    through(&mut run, 2);
    assert!(run.evolve(ROUTE).is_err());
    run.queue(Cue::Return).unwrap();
    through(&mut run, 3);
    run.evolve(ROUTE).unwrap();
    run.stop();
    assert_eq!(run.evolution_status()[2], 0);
    assert!(run.evolve(ROUTE).is_err());
}

#[test]
fn human_fill_wins_one_bar_but_latch_return_and_cut_disengage() {
    let score = Score::parse(SOURCE).unwrap().arrange(0, &[7; 8]).unwrap();
    let mut run = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    run.evolve(ROUTE).unwrap();
    run.answer(2, &[score.patterns()[1].steps]).unwrap();
    let reserved = run.next_answer().unwrap();
    assert!(run.queue(Cue::Fill(0)).is_err());
    assert_eq!(run.next_answer(), Some(reserved));
    run.queue(Cue::Fill(12)).unwrap();
    assert_eq!(run.next_answer(), None);
    through(&mut run, 2);
    assert_eq!(run.pattern(), 12);
    assert_eq!(run.answering(), None);
    assert_ne!(run.evolution_status()[2], 0);
    run.queue(Cue::Latch(2)).unwrap();
    assert_eq!(run.evolution_status()[2], 0);
    through(&mut run, 3);
    assert_eq!(run.latched(), Some(2));
    run.queue(Cue::Return).unwrap();
    through(&mut run, 4);
    run.evolve(ROUTE).unwrap();
    run.queue(Cue::Return).unwrap();
    assert_eq!(run.evolution_status()[2], 0);
    through(&mut run, 5);
    run.evolve(ROUTE).unwrap();
    run.cut_answers();
    assert_eq!(run.evolution_status()[2], 0);
    while !run.finished() {
        run.fill(&mut [0.; 512]);
    }
    let take = run.take().unwrap();
    assert_eq!(&take.score().order()[1..4], &[12, 2, 7]);
}

#[test]
fn the_last_recording_slot_belongs_to_the_reserved_answer() {
    let mut doc: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    let bank = doc["patterns"].as_array_mut().unwrap();
    bank.resize(63, bank[0].clone());
    let score = Score::parse(&doc.to_string())
        .unwrap()
        .arrange(0, &[7; 9])
        .unwrap();
    let mut run = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let known = score.patterns()[1].steps;
    let mut novel = known;
    novel[0] = Step::Note {
        pitch: 83,
        gate: 5,
        accent: true,
        slide: false,
    };
    // Arm after queuing. Bars 2–4 and 6 already belong to the replies.
    run.answer(1, &[known; 3]).unwrap();
    run.answer(2, &[novel]).unwrap();
    run.evolve(ROUTE).unwrap();
    assert_eq!(run.next_answer(), Some((1, 2)));
    run.set([Some(120.), None, None, None, None]).unwrap();
    through(&mut run, 3);
    assert_eq!(run.answering(), Some((1, 1)));
    assert_eq!(run.next_answer(), Some((2, 6)));
    run.set([Some(600.), None, None, None, None]).unwrap();
    through(&mut run, 5);
    assert_eq!(run.evolution_status()[3], 2);
    assert_eq!(run.next_answer(), Some((2, 6)));
    through(&mut run, 6);
    assert_eq!(run.answering(), Some((2, 0)));
    assert_eq!(run.evolution_status()[3], 0);
    assert!(run.next_answer().is_none());
    while !run.finished() {
        run.fill(&mut [0.; 512]);
    }
    let take = run.take().unwrap();
    assert_eq!(take.score().patterns().len(), 64);
    assert_eq!(&take.score().order()[1..6], &[2, 2, 2, 7, 64]);
    assert_eq!(steps(take.score(), 6), novel);
}

#[test]
fn a_played_call_steers_the_turn_and_replaces_the_recalled_hook() {
    let score = Score::parse(SOURCE).unwrap().arrange(0, &[7; 13]).unwrap();
    for (slot, turn) in [(12, [1, 3, 7]), (3, [1, 1, 6])] {
        let mut run = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
        run.evolve(ROUTE).unwrap();
        run.queue(Cue::Fill(slot)).unwrap();
        through(&mut run, 5);
        // The same backing and no dial input. The sparse call invites a lift,
        // while the dense one keeps the low voice.
        assert_eq!(run.evolution_status()[..3], turn);
        run.set([Some(1200.), None, None, None, None]).unwrap();
        through(&mut run, 6);
        run.set([Some(130.), None, None, None, None]).unwrap();
        through(&mut run, 7);
        run.set([None; 5]).unwrap();
        through(&mut run, 9);
        assert_eq!(run.evolution_status()[2], 4, "released sweep was lost");
        through(&mut run, 13);
        assert_eq!(run.evolution_status()[2], 5);
        while !run.finished() {
            run.fill(&mut [0.; 512]);
        }
        let take = run.take().unwrap();
        assert_eq!(steps(take.score(), 13), score.patterns()[slot - 1].steps);
    }
}

#[test]
fn arming_on_an_exact_phrase_boundary_ignores_the_bar_that_just_ended() {
    let score = Score::parse(SOURCE).unwrap().arrange(0, &[7; 10]).unwrap();
    let mut run = Chain::new(score.clone(), score.wave(), 48000, false).unwrap();
    // Four bars at 144 BPM with the first sample of bar five still pending.
    for _ in 0..625 {
        run.fill(&mut [0.; 512]);
    }
    assert_eq!(run.position(), 320_000);
    assert_eq!(run.bar(), 4);
    run.evolve(ROUTE).unwrap();
    run.fill(&mut [0.; 1]);
    assert_eq!(run.bar(), 5);
    assert_eq!(run.evolution_status(), [1, 1, 1, 0, 0]);
    through(&mut run, 8);
    assert_eq!(run.evolution_status()[2], 1);
    through(&mut run, 9);
    assert_ne!(run.evolution_status()[2], 1);
}
