use acid_pal::score::{Score, Step};

const SOURCE: &str = include_str!("../compositions/ap-001/pressure-evolution.json");

#[cfg(feature = "arrangement")]
#[path = "arrangement/live_evolution.rs"]
mod live_evolution;

#[cfg(feature = "arrangement")]
#[path = "arrangement/midi.rs"]
mod midi;

#[cfg(feature = "arrangement")]
#[path = "arrangement/direct.rs"]
mod direct;

#[test]
fn cli_repeat_is_revision_checked_and_never_overwrites() {
    let path = std::env::temp_dir().join(format!("acid-pal-order-{}.json", std::process::id()));
    let launch = |order: &str, rev: &str| {
        std::process::Command::new(env!("CARGO_BIN_EXE_acid-pal"))
            .args(["arrange", "compositions/ap-001/pressure-evolution.json"])
            .arg(&path)
            .args(["--order", order, "--expect", rev, "--repeat", "2"])
            .output()
            .unwrap()
            .status
            .success()
    };
    assert!(!launch("1,2", "1"));
    assert!(!launch("2,0", "0"));
    assert!(!path.exists());
    assert!(launch("4,13", "0"));
    assert!(!launch("1,2", "0"));
    let score = Score::parse(&std::fs::read_to_string(&path).unwrap()).unwrap();
    assert_eq!(score.order(), [4, 13, 4, 13]);
    assert_eq!(score.revision(), 1);
    std::fs::remove_file(path).unwrap();
}

#[test]
fn bank_revisions_preserve_automation_and_unused_slots() {
    let original = Score::parse(SOURCE).unwrap();
    let copy = original.copy_pattern(0, 13).unwrap();
    assert_eq!(copy.order(), original.order());
    let edit = copy.write_cell(1, 20, 4, Step::Rest).unwrap();
    assert_ne!(edit.patterns()[19].steps[3], edit.patterns()[12].steps[3]);
    let chain = edit.arrange(2, &[20, 13, 20, 4]).unwrap();
    assert_eq!(chain.order(), [20, 13, 20, 4]);
    assert_eq!(chain.revision(), 3);
    let now: serde_json::Value = serde_json::from_str(&chain.json().unwrap()).unwrap();
    let was: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    for i in 0..4 {
        for key in ["cutoff_hz", "accent", "resonance", "env_mod"] {
            assert_eq!(now["performance"][i][key], was["performance"][i][key]);
        }
    }
    assert_eq!(original.patterns().len(), 19);
    assert!(chain.copy_pattern(2, 1).is_err());
    assert!(chain.copy_pattern(3, 0).is_err());
    assert!(chain.arrange(3, &[21]).is_err());
    assert!(chain.arrange(3, &[]).is_err());
    assert!(chain.arrange(3, &[13; 257]).is_err());
    let full = chain.arrange(3, &[13; 256]).unwrap();
    assert_eq!(full.bars(), 256);
    let timeline: serde_json::Value = serde_json::from_str(&full.json().unwrap()).unwrap();
    for i in 0..256 {
        for key in ["cutoff_hz", "accent", "resonance", "env_mod"] {
            assert_eq!(
                timeline["performance"][i][key],
                was["performance"][i % 4][key]
            );
        }
    }
    let line = Score::parse(include_str!("../compositions/ap-001/line.json")).unwrap();
    assert_eq!(line.copy_pattern(0, 1).unwrap().order(), line.order());
    let mut raw = was.clone();
    raw["locked"] = true.into();
    let locked = Score::parse(&raw.to_string()).unwrap();
    assert!(locked.arrange(0, &[1]).is_err());
    assert!(locked.copy_pattern(0, 1).is_err());
    assert!(locked.write_cell(0, 1, 2, Step::Rest).is_err());
}

#[test]
fn all_four_pages_fit_and_the_final_slot_round_trips() {
    let mut bank = Score::parse(SOURCE).unwrap();
    let order = bank.order();
    while bank.patterns().len() < 64 {
        bank = bank.copy_pattern(bank.revision(), 13).unwrap();
    }
    assert_eq!(bank.order(), order);
    assert!(bank.copy_pattern(bank.revision(), 1).is_err());
    let arranged = bank.arrange(bank.revision(), &[64, 4, 64]).unwrap();
    let saved = Score::parse(&arranged.json().unwrap()).unwrap();
    assert_eq!(saved.order(), [64, 4, 64]);
    assert!(saved.arrange(saved.revision(), &[65]).is_err());
    assert!(
        saved
            .write_cell(saved.revision(), 64, 0, Step::Rest)
            .is_err()
    );
}

#[cfg(feature = "arrangement")]
mod live {
    use super::*;
    use acid_pal::{
        Transport,
        clock::Plan,
        score::Wave,
        studio::{
            Take,
            chain::{Chain, Cue},
        },
    };

    #[test]
    fn switched_audio_matches_prearranged_notes_at_fractional_downbeats() {
        let mut raw: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
        raw["bpm"] = 143.into();
        raw["swing"] = 65.into();
        let base = Score::parse(&raw.to_string())
            .unwrap()
            .arrange(0, &[4, 2, 8, 9, 14, 7])
            .unwrap();
        // Pattern 4 has a slide on step 16. Keep the voice alive across
        // that transition and the outgoing slides of patterns 10 and 11.
        let result = base.arrange(1, &[4, 10, 11, 15, 11, 7]).unwrap();
        for rate in [44100, 48000] {
            let plan = Plan::new(&result, 1, rate).unwrap().with_evolution_voice();
            let end = plan.frames() as usize;
            let mut reference = vec![0.; end];
            Transport::new(plan).fill(&mut reference, 1);
            let mut launch = Chain::new(base.clone(), base.wave(), rate, true).unwrap();
            let mut actual = vec![0.; end];
            let mut next_bar = 1;
            for block in actual.chunks_mut(509) {
                if launch.bar() == next_bar {
                    match next_bar {
                        1 => {
                            launch.queue(Cue::Fill(9)).unwrap();
                            launch.queue(Cue::Fill(10)).unwrap();
                            assert!(launch.queue(Cue::Latch(0)).is_err());
                            assert_eq!(launch.pending(), Some(Cue::Fill(10)));
                        }
                        2 => launch.queue(Cue::Latch(11)).unwrap(),
                        3 => launch.queue(Cue::Fill(15)).unwrap(),
                        4 => {
                            assert_eq!(launch.pattern(), 15);
                            assert_eq!(launch.latched(), Some(11));
                            launch.queue(Cue::Return).unwrap();
                            launch.cancel();
                        }
                        5 => launch.queue(Cue::Return).unwrap(),
                        6 => assert!(launch.queue(Cue::Latch(3)).is_err()),
                        _ => unreachable!(),
                    }
                    next_bar += 1;
                }
                launch.fill(block);
            }
            assert_eq!(next_bar, 7);
            assert_eq!(launch.position(), end as u64);
            assert!(launch.finished());
            let diff = actual
                .iter()
                .zip(reference)
                .position(|(a, b)| a.to_bits() != b.to_bits());
            assert_eq!(diff, None, "sample mismatch at {rate} Hz");
            assert_eq!(launch.take().unwrap().score().order(), result.order());
        }
    }

    #[test]
    fn stop_and_recorded_turns_survive_different_replay_periods() {
        let score = Score::parse(SOURCE)
            .unwrap()
            .arrange(0, &[13, 2, 8, 14])
            .unwrap();
        let mut chain = Chain::new(score, Wave::Square, 48000, true).unwrap();
        chain.set([Some(450.), None, None, None, Some(0.)]).unwrap();
        let mut audio = vec![0.; 160_123 + 240];
        chain.fill(&mut audio[..80000]);
        assert_eq!((chain.bar(), chain.step()), (1, 16));
        chain.queue(Cue::Fill(9)).unwrap();
        chain
            .set([None, Some(0.95), None, Some(177.), None])
            .unwrap();
        chain.fill(&mut audio[80000..80001]);
        assert_eq!((chain.bar(), chain.step(), chain.pattern()), (2, 1, 9));
        chain.fill(&mut audio[80001..160123]);
        chain.queue(Cue::Latch(4)).unwrap();
        chain.stop();
        assert!(chain.pending().is_none());
        chain.fill(&mut audio[160123..]);
        let doc = chain.take().unwrap().json().unwrap();
        assert!(chain.take().is_err());
        let take = Take::parse(&doc).unwrap();
        assert_eq!(take.score().order(), [13, 9, 8, 14]);
        assert_eq!(take.move_count(), 6);
        assert_eq!(take.frames(), audio.len() as u64);
        let mut replay = Chain::replay(&take, 48000).unwrap();
        assert!(replay.queue(Cue::Fill(1)).is_err());
        let mut checked = vec![0.; audio.len()];
        for block in checked.chunks_mut(256) {
            replay.fill(block);
        }
        assert!(replay.finished());
        assert_eq!(
            audio
                .iter()
                .zip(checked)
                .position(|(a, b)| a.to_bits() != b.to_bits()),
            None
        );
    }

    #[test]
    fn bad_entrance_exit_or_wrap_never_replaces_the_previous_cue() {
        let score = Score::parse(SOURCE)
            .unwrap()
            .arrange(0, &[4, 13, 1])
            .unwrap()
            .write_cell(1, 1, 1, Step::Rest)
            .unwrap();
        assert!(score.arrange(2, &[1, 4]).is_err());
        let mut chain = Chain::new(score, Wave::Saw, 48000, false).unwrap();
        chain.queue(Cue::Fill(2)).unwrap();
        assert!(chain.queue(Cue::Fill(1)).is_err());
        assert!(chain.queue(Cue::Fill(4)).is_err());
        assert_eq!(chain.pending(), Some(Cue::Fill(2)));
    }

    #[test]
    fn a_stop_just_before_a_downbeat_cancels_the_launch_during_the_fade() {
        let score = Score::parse(SOURCE).unwrap().arrange(0, &[13, 2]).unwrap();
        let mut chain = Chain::new(score, Wave::Saw, 48000, true).unwrap();
        chain.queue(Cue::Latch(10)).unwrap();
        let mut expected = vec![0.; 79_999 + 240];
        chain.fill(&mut expected[..79_999]);
        chain.stop();
        chain.fill(&mut expected[79_999..]);
        assert!(chain.finished());
        let take = chain.take().unwrap();
        assert_eq!(take.score().order(), [13, 2]);
        let mut replay = Chain::replay(&take, 48000).unwrap();
        let mut actual = vec![0.; expected.len()];
        for block in actual.chunks_mut(509) {
            replay.fill(block);
        }
        assert!(
            actual
                .iter()
                .zip(expected)
                .all(|(a, b)| a.to_bits() == b.to_bits())
        );
    }
}

#[test]
fn writing_and_ramping_preserve_the_bank_other_lanes_and_legacy_json() {
    let source = Score::parse(SOURCE).unwrap();
    let original = source.json().unwrap();
    let doc = |s: &Score| serde_json::from_str::<serde_json::Value>(&s.json().unwrap()).unwrap();
    let initial = doc(&source);
    assert!(initial["performance"][0].get("decay_ms").is_none());
    let a = source
        .automate(0, 2, 2, [Some(100.), Some(0.5), None, Some(100.), Some(0.)])
        .unwrap();
    let b = a
        .automate(
            1,
            2,
            4,
            [Some(1600.), Some(1.), None, Some(900.), Some(0.8)],
        )
        .unwrap();
    let ramp = doc(&b);
    assert_eq!(ramp["patterns"], initial["patterns"]);
    assert_eq!(b.order(), source.order());
    assert_eq!(b.revision(), 2);
    assert_eq!(ramp["performance"][2]["cutoff_hz"], 400);
    assert_eq!(ramp["performance"][2]["decay_ms"], 300);
    assert_eq!(ramp["performance"][2]["accent"], 0.4);
    assert_eq!(ramp["performance"][2]["resonance"], 0.75);
    for i in 0..b.bars() {
        assert_eq!(
            ramp["performance"][i]["env_mod"],
            initial["performance"][i]["env_mod"]
        );
        if !(1..4).contains(&i) {
            assert_eq!(ramp["performance"][i], initial["performance"][i]);
        }
    }
    let edited = b.arrange(2, &[13, 2, 13, 4]).unwrap();
    assert_eq!(doc(&edited)["performance"][2]["decay_ms"], 300);
    let slice = b.clip(2, 4).unwrap();
    assert_eq!(slice.order(), b.order()[1..4]);
    assert_eq!(doc(&slice)["performance"][0], ramp["performance"][1]);
    assert_eq!(doc(&slice)["performance"][2], ramp["performance"][3]);
    assert_eq!(source.json().unwrap(), original);
}

#[test]
fn automation_rejects_bad_lanes_stale_edits_and_incomplete_ranges() {
    let score = Score::parse(SOURCE).unwrap();
    let env = [None, None, Some(0.65), None, None];
    for (first, last) in [(0, 2), (4, 3), (1, 37)] {
        assert!(score.automate(0, first, last, env).is_err());
        assert!(score.clip(first, last).is_err());
    }
    assert!(score.automate(0, 1, 1, [None; 5]).is_err());
    assert!(score.automate(1, 1, 1, env).is_err());
    for (i, v) in [39.99, 1.1, f64::NAN, 1501., -0.1].into_iter().enumerate() {
        let mut bad = env;
        bad[i] = Some(v);
        assert!(score.automate(0, 1, 2, bad).is_err());
    }
    let mut raw = serde_json::from_str::<serde_json::Value>(SOURCE).unwrap();
    raw["locked"] = true.into();
    let locked = Score::parse(&raw.to_string()).unwrap();
    assert!(locked.automate(0, 1, 2, env).is_err());
    assert!(locked.clip(1, 1).unwrap().locked());
    raw["performance"][0]["decay_ms"] = 59.into();
    assert!(Score::parse(&raw.to_string()).is_err());
}

#[cfg(feature = "arrangement")]
#[test]
fn live_replies_follow_fractional_downbeats_with_a_call_between_answers() {
    use acid_pal::{
        Transport,
        clock::Plan,
        studio::chain::{Chain, Cue},
    };
    let mut raw: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    raw["bpm"] = 143.into();
    raw["swing"] = 65.into();
    let base = Score::parse(&raw.to_string())
        .unwrap()
        .arrange(0, &[4, 2, 8, 9, 14, 7])
        .unwrap();
    let expected = base.arrange(1, &[4, 10, 11, 9, 15, 7]).unwrap();
    let cells = |n: usize| base.patterns()[n - 1].steps;
    for rate in [44100, 48000] {
        let plan = Plan::new(&expected, 1, rate)
            .unwrap()
            .with_evolution_voice();
        let mut reference = vec![0.; plan.frames() as usize];
        Transport::new(plan).fill(&mut reference, 1);
        for block in [128, 256, 509, 512] {
            let mut run = Chain::new(base.clone(), base.wave(), rate, false).unwrap();
            run.answer(1, &[cells(10), cells(11)]).unwrap();
            run.answer(2, &[cells(15)]).unwrap();
            assert_eq!(run.next_answer(), Some((1, 2)));
            assert!(run.answer(3, &[cells(7)]).is_err());
            let mut out = vec![0.; reference.len()];
            for samples in out.chunks_mut(block) {
                run.fill(samples)
            }
            assert!(out == reference, "different samples at {rate}/{block}");
        }
    }
    let mut run = Chain::new(base.clone(), base.wave(), 48000, false).unwrap();
    let mut bad = cells(10);
    bad[0] = Step::Rest;
    assert!(run.answer(1, &[bad]).is_err());
    run.answer(1, &[cells(10), cells(11)]).unwrap();
    while run.bar() == 1 {
        run.fill(&mut [0.; 512])
    }
    assert_eq!(run.answering(), Some((1, 0)));
    run.queue(Cue::Fill(15)).unwrap();
    run.cut_answers();
    assert_eq!(run.pending(), Some(Cue::Fill(15)));
    assert!(run.answer(2, &[cells(11)]).is_err());
    assert_eq!(run.next_answer(), None);
    while run.bar() == 2 {
        run.fill(&mut [0.; 256])
    }
    assert_eq!(run.pattern(), 15);
    assert_eq!(run.answering(), None);
    run.stop();
    assert!(run.answer(1, &[cells(10)]).is_err());
    let mut recording = Chain::new(base.clone(), base.wave(), 48000, true).unwrap();
    recording.answer(1, &[cells(10)]).unwrap();
}

#[cfg(feature = "arrangement")]
#[test]
fn full_recording_bank_still_accepts_known_replies() {
    use acid_pal::studio::chain::Chain;
    let mut raw: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    let bank = raw["patterns"].as_array_mut().unwrap();
    bank.resize(64, bank[0].clone());
    let base = Score::parse(&raw.to_string()).unwrap();
    let mut live = Chain::new(base.clone(), base.wave(), 48000, true).unwrap();
    let known = base.patterns()[9].steps;
    let mut new = known;
    new[0] = Step::Note {
        pitch: 87,
        accent: true,
        slide: false,
        gate: 6,
    };
    assert!(live.answer(1, &[known, new]).is_err());
    assert_eq!(live.next_answer(), None);
    live.answer(1, &[known]).unwrap();
    assert_eq!(live.next_answer(), Some((1, 2)));
}

#[cfg(feature = "arrangement")]
#[test]
fn conductor_keeps_the_swing_drop_override_and_recovery_in_the_take() {
    use acid_pal::studio::{
        Take,
        chain::{Chain, Cue},
    };
    let mut raw: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    raw["bpm"] = 143.into();
    raw["swing"] = 65.into();
    raw["patterns"][0]["steps"] = serde_json::json!(vec![Step::Rest; 16]);
    let mut line = [Step::Rest; 16];
    line[0] = Step::Note {
        pitch: 41,
        gate: 6,
        accent: true,
        slide: false,
    };
    raw["patterns"][1]["steps"] = serde_json::json!(line);
    let score = Score::parse(&raw.to_string())
        .unwrap()
        .arrange(0, &[2, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2])
        .unwrap();
    let mut reference = None;
    for size in [128, 512] {
        let mut chain = Chain::new(score.clone(), score.wave(), 44100, true).unwrap();
        chain.conduct().unwrap();
        let mut heard = vec![0.; chain.frames() as usize];
        let mut queued = false;
        let mut recovered = false;
        let mut override_bar = false;
        let mut cut = false;
        for (i, buf) in heard.chunks_mut(size).enumerate() {
            let now = i * size;
            if chain.bar() == 3 {
                assert_eq!(chain.conductor_phase(), 5);
                recovered = true;
            }
            if !queued && chain.bar() == 5 {
                chain.answer(1, &[score.patterns()[9].steps]).unwrap();
                assert_eq!(chain.next_answer(), Some((1, 9)));
                queued = true;
            }
            if chain.bar() == 9 {
                assert_eq!(chain.answering(), Some((1, 0)));
            }
            if now == 819200 {
                chain
                    .set([Some(105.), Some(0.96), None, None, None])
                    .unwrap();
                override_bar = true;
            }
            if now == 860160 {
                chain.set([None; 5]).unwrap();
            }
            if now == 983040 {
                chain.queue(Cue::Fill(2)).unwrap();
                assert_eq!(chain.conductor_phase(), 0);
                assert!(chain.conduct().is_err());
                cut = true;
            }
            chain.fill(buf);
        }
        assert!(queued && recovered && override_bar && cut);
        let raw = chain.take().unwrap().json().unwrap();
        let take = Take::parse(&raw).unwrap();
        assert_eq!(&take.score().order()[..3], &[2, 1, 2]);
        let moves = serde_json::from_str::<serde_json::Value>(&raw).unwrap()["moves"]
            .as_array()
            .unwrap()
            .clone();
        let targets = |frame: u64, index: usize| {
            moves
                .iter()
                .find(|m| m["frame"] == frame && m["index"] == index)
                .unwrap()["value"]
                .clone()
        };
        assert_eq!(targets(819200, 0), 105.);
        assert_eq!(targets(819200, 1), 0.96);
        assert!(targets(819200, 4).as_f64().unwrap() < 0.35);
        assert!(targets(860160, 0).as_f64().unwrap() > 105.);
        assert!(targets(983040, 0).is_null());
        assert!(!moves.iter().any(|m| m["frame"].as_u64().unwrap() > 983040));
        let mut replay = Chain::replay(&take, 44100).unwrap();
        assert!(replay.conduct().is_err());
        let mut actual = vec![0.; heard.len()];
        for block in actual.chunks_mut(509) {
            replay.fill(block)
        }
        assert!(
            actual
                .iter()
                .zip(&heard)
                .all(|(a, b)| a.to_bits() == b.to_bits())
        );
        if let Some(prior) = reference.as_ref() {
            assert!(&raw == prior)
        } else {
            reference = Some(raw)
        }
    }
}

#[cfg(feature = "arrangement")]
#[test]
fn conductor_wont_reach_past_a_short_song_or_revive_unheard_notes() {
    use acid_pal::studio::chain::Chain;
    let mut raw: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    raw["patterns"][0]["steps"] = serde_json::json!(vec![Step::Rest; 16]);
    let score = Score::parse(&raw.to_string())
        .unwrap()
        .arrange(0, &[1; 7])
        .unwrap();
    let mut run = Chain::new(score.clone(), score.wave(), 48000, false).unwrap();
    run.conduct().unwrap();
    while run.bar() < 5 {
        run.fill(&mut [0.; 512]);
        assert_eq!(run.pattern(), 1);
        assert_ne!(run.conductor_phase(), 5);
    }
    let mut reply = [Step::Rest; 16];
    reply[0] = Step::Note {
        pitch: 40,
        gate: 6,
        accent: true,
        slide: false,
    };
    run.answer(1, &[reply]).unwrap();
    assert_eq!(run.next_answer(), Some((1, 6)));
    run.cut_answers();
    assert_eq!(run.next_answer(), None);
    assert_eq!(run.conductor_phase(), 0);
    run.stop();
    assert!(run.conduct().is_err());
    raw["locked"] = true.into();
    let locked = Score::parse(&raw.to_string()).unwrap();
    assert!(
        Chain::new(locked.clone(), locked.wave(), 48000, false)
            .unwrap()
            .conduct()
            .is_err()
    );
}

#[cfg(feature = "arrangement")]
#[test]
fn live_direction_follows_played_answers_and_honours_reservations() {
    use acid_pal::studio::chain::Chain;
    let mut doc: serde_json::Value = serde_json::from_str(SOURCE).unwrap();
    doc["bpm"] = 150.into();
    let base = Score::parse(&doc.to_string()).unwrap();
    let score = base.arrange(base.revision(), &[7; 13]).unwrap();
    // Cross a boundary by exactly one frame. At the boundary before
    // that frame the old bar still owns the displayed phase.
    let advance = |run: &mut Chain, bar: u64| {
        let target = (bar - 1) * 76800 + 1;
        let mut buf = [0.; 512];
        while run.position() < target {
            let n = (target - run.position()).min(512) as usize;
            run.fill(&mut buf[..n]);
        }
    };
    for (slot, phase) in [(3, 4), (7, 2)] {
        let mut run = Chain::new(score.clone(), score.wave(), 48000, false).unwrap();
        run.conduct().unwrap();
        run.answer(1, &[score.patterns()[slot - 1].steps; 3])
            .unwrap();
        advance(&mut run, 5);
        assert_eq!(run.conductor_phase(), phase);
        if phase == 4 {
            continue;
        }
        run.answer(2, &[score.patterns()[6].steps]).unwrap();
        assert_eq!(run.next_answer(), Some((2, 9)));
        run.set([Some(1000.), None, None, None, None]).unwrap();
        advance(&mut run, 7);
        run.set([Some(100.), None, None, None, None]).unwrap();
        advance(&mut run, 9);
        assert_eq!(run.conductor_phase(), 3);
        assert_eq!(run.answering(), Some((2, 0)));
        advance(&mut run, 13);
        assert_eq!(run.conductor_phase(), 4);
        run.cancel();
        assert_eq!(run.conductor_phase(), 0);
    }
}

#[cfg(feature = "arrangement")]
#[path = "arrangement/space.rs"]
mod space;

#[cfg(feature = "arrangement")]
#[path = "arrangement/mixer.rs"]
mod mixer;

#[cfg(feature = "arrangement")]
#[path = "arrangement/recall.rs"]
mod recall;
