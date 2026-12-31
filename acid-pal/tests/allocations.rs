//! Measure calls on the thread that actually runs each rendering path.
use acid_pal::{Transport, clock::Plan, score::Score};
#[path = "support/allocations.rs"]
mod allocations;
use allocations::CALLS;

#[cfg(feature = "arrangement")]
#[test]
fn punch_and_restore_do_not_allocate_in_the_audio_callback() {
    use acid_pal::studio::{EVOLUTION, chain::Chain};
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[13, 4, 10, 13])
        .unwrap();
    let mut source = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let mut block = [0.; 509];
    source.set([Some(220.), None, None, None, None]).unwrap();
    while !source.finished() {
        source.fill(&mut block);
    }
    let mut run = Chain::punch(&source.take().unwrap(), 2, 3, 0).unwrap();
    let before = CALLS.get();
    run.punch_move(0, Some(990.)).unwrap();
    while run.bar() < 3 {
        run.fill(&mut block);
    }
    run.punch_move(0, None).unwrap();
    while !run.finished() {
        run.fill(&mut block);
    }
    assert_eq!(CALLS.get(), before);
    assert_eq!(run.take().unwrap().move_count(), 4);
}

#[cfg(feature = "arrangement")]
#[test]
fn cue_switch_and_capture_need_no_heap_at_the_downbeat() {
    use acid_pal::studio::{
        EVOLUTION,
        chain::{Chain, Cue},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .label(0, 1, 1, Some("Intro"))
        .unwrap()
        .label(1, 2, 4, Some("Build"))
        .unwrap();
    let motion = score.phrase(5, 6, None).unwrap();
    let score = score.paste(2, 2, 4, &motion).unwrap();
    let mut launch = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let mut out = [0.; 512];
    let before = CALLS.get();
    launch.queue(Cue::Fill(4)).unwrap();
    launch.cancel();
    launch.queue(Cue::Latch(15)).unwrap();
    launch
        .set([Some(590.), None, None, Some(240.), None])
        .unwrap();
    while launch.bar() < 2 {
        launch.fill(&mut out);
    }
    launch.queue(Cue::Return).unwrap();
    while launch.bar() < 3 {
        launch.fill(&mut out);
    }
    launch.stop();
    launch.fill(&mut out);
    assert_eq!(CALLS.get(), before);
    let captured = launch.take().unwrap();
    assert_eq!(captured.score().order()[1], 15);
    assert_eq!(captured.score().sections(), score.sections());
    assert_eq!(
        captured.score().phrase(2, 3, None).unwrap().json().unwrap(),
        motion.json().unwrap()
    );
}

#[cfg(feature = "studio")]
#[test]
fn desktop_play_turn_return_and_stop_use_no_heap_in_the_callback() {
    use acid_pal::{score::Wave, studio};
    let score = Score::parse(studio::EVOLUTION).unwrap();
    let (mut output, panel) = studio::prepare(&score, Wave::Square, 44100, 2, [None; 5]).unwrap();
    let mut buffer = [0.; 512];
    let before = CALLS.get();
    output.fill(&mut buffer);
    panel
        .set([Some(310.), Some(0.9), Some(0.7), Some(300.), Some(1.)])
        .unwrap();
    output.fill(&mut buffer);
    panel.set([None; 5]).unwrap();
    output.fill(&mut buffer);
    panel.stop();
    output.fill(&mut buffer);
    output.fill(&mut buffer);
    assert_eq!(CALLS.get() - before, 0);
    assert!(buffer.iter().all(|&x| x == 0.));
}

#[test]
fn transport_does_not_touch_the_heap() {
    // Sanity check the probe sees both an allocation and its deallocation.
    let before = CALLS.get();
    drop(std::hint::black_box(Box::new([0_u8; 256])));
    assert_eq!(CALLS.get() - before, 2);

    let s = Score::parse(include_str!("../compositions/ap-001/line.json")).unwrap();
    let mut t = Transport::new(Plan::new(&s, 2, 48000).unwrap());
    let mut buffer = [0.; 256];
    let before = CALLS.get();
    while !t.finished() {
        t.fill(&mut buffer, 2);
        std::hint::black_box(&buffer);
    }
    let after = CALLS.get();
    assert_eq!(after - before, 0);
    let score = Score::parse(include_str!("../tools/probe.json")).unwrap();
    let motion = r#"{"format":"acid-pal/steps-take/1","order":[1],"take":{
        "format":"acid-pal/pressure/1","rate":48000,"bar":1,"frames":96000,
        "initial":[null,null,null,null,null],"moves":[[5,0,400],[701,1,0.88],[25000,0,null]]}}"#;
    let mut moved = Transport::new(
        Plan::new(&score, 2, 48000)
            .unwrap()
            .with_motion(motion)
            .unwrap(),
    );
    let before = CALLS.get();
    while !moved.finished() {
        moved.fill(&mut buffer, 2);
        std::hint::black_box(&buffer);
    }
    assert_eq!(CALLS.get() - before, 0);
    #[cfg(feature = "live")]
    {
        let (producer, mut resident) = acid_pal::playback::prepare_device(
            Plan::new(&score, 2, 48000)
                .unwrap()
                .with_motion(motion)
                .unwrap()
                .with_fitted_voice(),
            Some(256),
            false,
            || false,
        )
        .unwrap();
        assert!(producer.is_none());
        let before = CALLS.get();
        while !resident.finished() {
            resident.fill(&mut buffer, 1, false).unwrap();
            std::hint::black_box(&buffer);
        }
        assert_eq!(CALLS.get() - before, 0);

        let (mut renderer, mut output) =
            acid_pal::playback::prepare(Plan::new(&s, 2, 48000).unwrap());
        let before = CALLS.get();
        while !output.finished() {
            output.fill(&mut buffer, 2, false).unwrap();
            std::hint::black_box(&buffer);
            renderer.refill();
        }
        assert_eq!(CALLS.get() - before, 0);
    }
    #[cfg(feature = "player")]
    {
        use acid_pal::player::{Player, Repeat};
        for mut p in [
            Player::new().unwrap(),
            Player::fitted_comparison().unwrap(),
            Player::fitted_loops().unwrap(),
        ] {
            let before = CALLS.get();
            p.play(true);
            p.select(true, true);
            p.set(3, Some(1350.)).unwrap();
            p.fill(&mut buffer);
            p.cue(28).unwrap();
            p.set_repeat(Repeat::TwoBars);
            p.record();
            p.set(3, None).unwrap();
            for _ in 0..650 {
                if p.mode() == acid_pal::player::Mode::Record {
                    p.set(0, Some(450.)).unwrap();
                }
                p.fill(&mut buffer);
                std::hint::black_box(p.panel());
            }
            p.fill(&mut buffer[..127]);
            p.set(1, Some(0.99)).unwrap();
            p.fill(&mut buffer);
            p.edit_cell(0, 38, true, true, 6).unwrap();
            p.edit_bar(16).unwrap();
            p.pattern_cell(1, 15, 57, true, true, 7).unwrap();
            p.pattern_cell(2, 0, 38, false, false, 7).unwrap();
            p.launch(&[1, 1, 2]).unwrap();
            for _ in 0..325 {
                p.fill(&mut buffer);
            }
            p.begin_copy(1);
            p.pattern_cell(1, 0, 39, false, true, 7).unwrap();
            p.launch(&[1, 2]).unwrap();
            for _ in 0..660 {
                p.fill(&mut buffer);
            }
            p.record();
            for _ in 0..365 {
                p.fill(&mut buffer);
            }
            p.set(0, Some(312.)).unwrap();
            for _ in 0..632 {
                p.fill(&mut buffer);
            }
            assert!(p.replay());
            for _ in 0..640 {
                p.fill(&mut buffer);
            }
            p.play(false);
            p.fill(&mut buffer);
            assert_eq!(CALLS.get() - before, 0);
        }
        // Hit the maximum recovery distance from the previous checkpoint.
        let mut p = Player::fitted_loops().unwrap();
        let before = CALLS.get();
        p.cue(28).unwrap();
        p.set_repeat(Repeat::TwoBars);
        p.play(true);
        for _ in 0..633 {
            p.fill(&mut buffer);
        }
        p.fill(&mut buffer[..206]);
        p.fill(&mut buffer[..127]);
        assert_eq!(p.reused_frames(), 127);
        p.set(1, Some(0.99)).unwrap();
        p.fill(&mut buffer);
        assert_eq!(p.reused_frames(), 127);
        assert_eq!(CALLS.get() - before, 0);
    }
}

#[test]
#[cfg(feature = "player")]
fn live_evolution_has_no_allocations_during_playback_or_knob_movements() {
    use acid_pal::{player::Solo, score::Wave};
    let mut player = Solo::evolution(Wave::Saw, 1).unwrap();
    let mut block = [0.; 128];
    let before = CALLS.get();
    for i in 0..1125 {
        let index = i % 5;
        let target = [220., 0.92, 0.65, 185., 0.96][index];
        player
            .control(index, (i % 13 != 0).then_some(target))
            .unwrap();
        player.fill(&mut block);
        std::hint::black_box(&block);
        std::hint::black_box(player.panel());
    }
    assert_eq!(CALLS.get(), before);
    assert_eq!(player.position(), 144_000);
}

#[cfg(feature = "live")]
#[test]
fn combined_periods_do_not_allocate_even_when_cancelled() {
    use acid_pal::{
        midi::Route,
        performance::{Feed, Performance},
    };
    let s = Score::parse(include_str!("../compositions/ap-001/line.json")).unwrap();
    let feed = Feed::Notes {
        route: Route::new("s-1", None, None, true).unwrap(),
        clock: true,
    };
    for abort in [None, Some(17)] {
        let (_, mut run) =
            Performance::prepare(Plan::new(&s, 1, 48000).unwrap(), feed, -97, 256, || false)
                .unwrap();
        let mut pcm = [0.; 256];
        let mut count = 0;
        let before = CALLS.get();
        while !run.finished() {
            run.period(256, &mut pcm, 1, Some(count) == abort, |at, p| {
                std::hint::black_box((at, p.bytes()));
                true
            })
            .unwrap();
            count += 1;
        }
        assert_eq!(CALLS.get() - before, 0);
        assert!(run.dispatched() > 0);
    }
}

#[cfg(feature = "studio")]
#[test]
fn the_recording_and_replay_callbacks_never_allocate_including_final_handoff() {
    use acid_pal::{score::Wave, studio};
    let score = Score::parse(studio::EVOLUTION).unwrap();
    let (mut output, mut panel) = studio::record(&score, Wave::Saw, 48000, 1, [None; 5]).unwrap();
    let mut buf = [0.; 256];
    let before = CALLS.get();
    for i in 0..500 {
        panel
            .set([Some(180. + i as f64), None, None, Some(219.), None])
            .unwrap();
        output.fill(&mut buf);
    }
    panel.stop();
    output.fill(&mut buf);
    assert_eq!(before, CALLS.get());
    let take = panel.take().unwrap().unwrap();
    let (mut replay, mut screen) = take.replay(44100, 1).unwrap();
    let before = CALLS.get();
    for _ in 0..501 {
        replay.fill(&mut buf);
    }
    assert!(screen.read().finished);
    assert_eq!(before, CALLS.get());
}

#[cfg(feature = "arrangement")]
#[test]
fn no_heap_for_live_reply_queue_or_cancel() {
    use acid_pal::studio::{EVOLUTION, chain::Chain};
    let score = Score::parse(EVOLUTION).unwrap();
    let mut phrase = [score.patterns()[1].steps; 2];
    phrase[0][0] = acid_pal::score::Step::Note {
        pitch: 48,
        accent: true,
        slide: false,
        gate: 6,
    };
    let mut chain = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let before = CALLS.get();
    chain.conduct().unwrap();
    for i in 1..=3 {
        chain.answer(i, &phrase).unwrap();
    }
    assert!(chain.answer(1, &phrase).is_err());
    while chain.bar() < 5 {
        chain.fill(&mut [0.; 256]);
    }
    chain.cancel();
    assert_eq!(chain.next_answer(), None);
    while chain.bar() < 6 {
        chain.fill(&mut [0.; 512]);
    }
    assert_eq!(chain.answering(), None);
    assert_eq!(CALLS.get(), before);
}

#[cfg(feature = "arrangement")]
#[test]
fn live_personality_turns_replies_and_cut_use_no_heap() {
    use acid_pal::{
        score::proposal::Personality::{Hypnotic, PeakTime, Psychedelic},
        studio::{EVOLUTION, chain::Chain},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[7; 16])
        .unwrap();
    let answer = [score.patterns()[1].steps];
    let mut run = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let mut block = [0.; 256];
    let before = CALLS.get();
    run.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    run.answer(1, &answer).unwrap();
    let (_, launch) = run.next_answer().unwrap();
    // 144 BPM is exactly 80,000 frames per bar at 48 kHz.
    for bar in 1..=16 {
        let hold = match bar {
            1..=2 => 130.,
            3..=6 => 600.,
            _ => 140.,
        };
        run.set([Some(hold), None, None, None, None]).unwrap();
        let end = bar * 80_000;
        while run.position() < end {
            assert!(!run.finished());
            let n = (end - run.position()).min(block.len() as u64) as usize;
            run.fill(&mut block[..n]);
            std::hint::black_box(run.evolution_status());
        }
        if run.bar() == launch {
            assert_eq!(run.answering(), Some((1, 0)));
        }
        match bar {
            5 => assert_eq!(run.evolution_status()[2], 2),
            9 => assert_eq!(run.evolution_status()[2], 4),
            13 => {
                assert_eq!(run.evolution_status()[2], 5);
                run.cut_answers();
            }
            14 => assert_eq!(run.evolution_status()[2], 0),
            _ => {}
        }
    }
    assert!(run.finished());
    assert_eq!(CALLS.get(), before);
    assert!(run.take().is_ok());
}

#[cfg(feature = "arrangement")]
#[test]
fn midi_capture_learning_response_and_disconnect_use_no_heap() {
    use acid_pal::{
        score::proposal::Personality::*,
        studio::{EVOLUTION, chain::Chain},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[7; 8])
        .unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    let before = CALLS.get();
    c.midi_mode(1).unwrap();
    let mut block = [0.; 128];
    for i in 0..1876 {
        if i < 500 && i % 40 == 0 {
            c.midi_event(c.position(), 0x90, 38 + (i / 40) as u8, 108)
                .unwrap();
        }
        if i == 501 {
            c.midi_event(c.position(), 0x80, 50, 0).unwrap();
        }
        c.fill(&mut block);
        std::hint::black_box(c.midi_status());
        if i == 625 {
            assert_eq!(c.midi_status()[2], 1);
        }
        if i == 1250 {
            assert_eq!(c.midi_status()[2], 2);
        }
    }
    c.midi_mode(2).unwrap();
    c.midi_mode(0).unwrap();
    assert_eq!(CALLS.get(), before);
}

#[cfg(feature = "arrangement")]
#[test]
fn direct_idle_playing_release_and_replay_use_no_heap() {
    use acid_pal::{
        score::proposal::Personality::*,
        studio::{EVOLUTION, chain::Chain},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[7; 3])
        .unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let mut block = [0.; 128];
    let before = CALLS.get();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(4).unwrap();
    for i in 0..670 {
        match i {
            2 => c.midi_event(c.position(), 0x90, 45, 119).unwrap(),
            3 => c.mix_control(3, Some(444.)).unwrap(),
            8 => c.mix_control(9, Some(1.)).unwrap(),
            17 => c.mix_control(9, None).unwrap(),
            40 => c.midi_event(c.position(), 0x91, 50, 76).unwrap(),
            64 => c.midi_event(c.position(), 0x81, 50, 0).unwrap(),
            90 => c.midi_event(c.position(), 0x90, 45, 0).unwrap(),
            625 => c.midi_event(c.position(), 0x90, 41, 100).unwrap(),
            645 => c.midi_mode(0).unwrap(),
            _ => {}
        }
        c.fill(&mut block);
        std::hint::black_box((c.monitor_key(), c.midi_status(), &block));
    }
    c.stop();
    c.fill(&mut block);
    c.fill(&mut block);
    assert_eq!(CALLS.get(), before);
    let take = c.take().unwrap();
    assert_eq!(take.monitor_count(), 6);
    assert_eq!(take.mix_count(), 3);
    for part in 0..=2 {
        let (mut replay, mut panel) = take.replay_part(48000, 2, part).unwrap();
        let mut stereo = [0.; 2 * 512];
        let before = CALLS.get();
        for _ in (0..panel.frames).step_by(512) {
            replay.fill(&mut stereo);
            std::hint::black_box(&stereo);
        }
        assert!(panel.read().finished);
        assert_eq!(CALLS.get(), before);
    }
}

#[cfg(feature = "arrangement")]
#[test]
fn learning_transposition_and_returning_a_live_figure_use_no_heap() {
    use acid_pal::{
        score::proposal::Personality::*,
        studio::{EVOLUTION, chain::Chain},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[7; 24])
        .unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    let mut block = [0.; 256];
    let before = CALLS.get();
    c.midi_mode(8).unwrap();
    // Two statements two bars apart, then six bars of space. At 144 BPM
    // two complete bars span exactly 625 blocks.
    for i in 0..=2500 {
        if i < 1250 {
            let root = if i < 625 { 38 } else { 50 };
            let event = match i % 625 {
                0 => Some((root, 116)),
                5 => Some((root, 0)),
                39 => Some((root + 7, 80)),
                45 => Some((root + 7, 0)),
                156 => Some((root + 3, 115)),
                162 => Some((root + 3, 0)),
                _ => None,
            };
            if let Some((pitch, velocity)) = event {
                c.midi_event(c.position(), 0x91, pitch, velocity).unwrap();
            }
        }
        c.fill(&mut block);
        std::hint::black_box(c.motif_status());
    }
    assert_eq!(c.motif_status(), [1, 1, 2, 1, 1]);
    assert_eq!(c.development_status(), [1, 0, 0]);
    for _ in 0..2500 {
        c.fill(&mut block);
        std::hint::black_box(c.development_status());
    }
    // Bar 17 is a breakdown. Echo must wait for the next safe entrance.
    assert_eq!(c.development_status(), [1, 0, 0]);
    for _ in 0..1250 {
        c.fill(&mut block);
    }
    assert_eq!(c.development_status(), [1, 1, 1]);
    c.midi_mode(2).unwrap();
    assert_eq!(c.development_status(), [1, 0, 0]);
    assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
    c.midi_mode(0).unwrap();
    assert_eq!(CALLS.get(), before);
}

#[cfg(feature = "arrangement")]
#[test]
fn importing_a_saved_figure_and_launching_it_use_no_heap() {
    use acid_pal::{
        score::{Step, proposal::Personality::*},
        studio::{EVOLUTION, chain::Chain},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[7; 12])
        .unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    let mut row = [Step::Rest; 16];
    for (i, pitch) in [(0, 41), (4, 48), (9, 46)] {
        row[i] = Step::Note {
            pitch,
            gate: 7,
            accent: true,
            slide: false,
        };
    }
    let before = CALLS.get();
    c.midi_mode(8).unwrap();
    assert!(c.remember(1, [Step::Tie; 16]).is_err());
    c.remember(41, row).unwrap();
    assert!(c.remember(2, row).is_err());
    for _ in 0..=2500 {
        c.fill(&mut [0.; 256]);
        std::hint::black_box((c.imported_status(), c.motif_status()));
    }
    assert_eq!(c.motif_status(), [1, 41, 0, 41, 1]);
    c.midi_mode(2).unwrap();
    assert!(!c.imported_status());
    c.midi_mode(0).unwrap();
    assert_eq!(CALLS.get(), before);
}

#[cfg(feature = "arrangement")]
#[test]
fn repertoire_validation_pairing_and_every_role_use_no_heap() {
    use acid_pal::{
        score::proposal::Personality::*,
        studio::{EVOLUTION, chain::Chain},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[7; 26])
        .unwrap();
    let figures = [1, 2, 7, 3].map(|slot| (slot, score.patterns()[slot - 1].steps));
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    let mut roles = 0;
    let before = CALLS.get();
    c.midi_mode(8).unwrap();
    assert!(c.remember_set(&[figures[0]; 2]).is_err());
    c.remember_set(&figures).unwrap();
    while c.bar() < 26 {
        c.fill(&mut [0.; 128]);
        roles |= 1 << c.repertoire_status()[2];
        std::hint::black_box((
            c.imported_status(),
            c.motif_status(),
            c.development_status(),
        ));
    }
    assert_eq!(roles, 0b111111);
    assert_eq!(c.motif_status()[4], 8);
    assert_eq!(c.development_status(), [1, 1, 3]);
    c.midi_mode(0).unwrap();
    assert_eq!(c.repertoire_status(), [0; 4]);
    assert_eq!(CALLS.get(), before);
}

#[cfg(feature = "arrangement")]
#[test]
fn jam_joins_a_pickup_and_answers_without_allocating() {
    use acid_pal::{
        score::proposal::Personality::*,
        studio::{EVOLUTION, chain::Chain},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[7; 3])
        .unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let mut block = [0.; 256];
    let before = CALLS.get();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(8).unwrap();
    for (tick, pitch) in [(15, 36), (19, 38), (23, 39), (27, 41)] {
        let frame = tick * 5000;
        while c.position() < frame {
            c.fill(&mut block);
        }
        c.midi_event(frame, 0x90, pitch, 100).unwrap();
        for _ in 0..8 {
            c.fill(&mut block);
        }
        c.midi_event(frame + 2000, 0x80, pitch, 0).unwrap();
    }
    while c.position() <= 160000 {
        c.fill(&mut block);
    }
    assert_eq!(&c.midi_status()[2..4], &[2, 1]);
    assert_eq!(CALLS.get(), before);
}

#[cfg(feature = "arrangement")]
#[test]
fn shared_motif_capture_and_return_never_allocate_on_the_render_thread() {
    use acid_pal::{
        score::proposal::Personality::*,
        studio::{EVOLUTION, chain::Chain},
    };
    let score = Score::parse(EVOLUTION)
        .unwrap()
        .arrange(0, &[7; 7])
        .unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    let mut block = [0.; 256];
    let before = CALLS.get();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(8).unwrap();
    for (start, tail) in [(0, 41), (160000, 43), (320000, 41)] {
        for (i, pitch) in [36, 38, 39, tail].into_iter().enumerate() {
            let frame = start + i as u64 * 20000;
            while c.position() < frame {
                c.fill(&mut block);
            }
            c.midi_event(frame, 0x90, pitch, 78).unwrap();
            for _ in 0..8 {
                c.fill(&mut block);
            }
            c.midi_event(frame + 2000, 0x80, pitch, 0).unwrap();
        }
    }
    while c.position() <= 400000 {
        c.fill(&mut block);
    }
    assert_eq!(c.shared_status(), [3, 3]);
    c.midi_mode(2).unwrap();
    assert_eq!(c.shared_status(), [0; 2]);
    assert_eq!(CALLS.get(), before);
}
