#![cfg(feature = "player")]

use acid_pal::player::Player;

#[test]
fn compare_sweep_changes_accent_shape_without_moving_the_reference() {
    for (index, expected) in [(0, 0.190), (2, 0.206)] {
        let mut filters = Player::new().unwrap();
        let mut voice = Player::new().unwrap();
        voice.compare_accent(true);
        for bar in [0, 28] {
            for p in [&mut filters, &mut voice] {
                p.cue(bar).unwrap();
                p.play(true);
            }
            let mut deviation = 0f64;
            for _ in 0..32000 {
                let reference = filters.stems()[index + 1];
                let pair = voice.stems();
                assert_eq!(reference, pair[index]);
                let untrimmed = pair[index + 1] as f64 * 10_f64.powf(expected / 20.);
                deviation += (untrimmed - f64::from(reference)).powi(2);
                assert!(untrimmed.abs() < 1.);
            }
            if bar == 0 {
                assert!(deviation < 1e-9);
            } else {
                assert!(deviation > 0.01);
            }
            for p in [&mut filters, &mut voice] {
                p.play(false);
                p.fill(&mut [0.; 256]);
            }
        }
    }
}

use acid_pal::player::{CAPACITY, Mode, Move, Repeat};

#[test]
fn sample_clock_record_and_replay_across_odd_sized_blocks() {
    let mut p = Player::new().unwrap();
    p.cue(16).unwrap();
    p.set_repeat(Repeat::TwoBars);
    p.set(1, Some(0.87)).unwrap();
    p.compare_accent(true);
    p.record();
    let start = p.position();
    let n = ((18.0_f64 * 240. * 48_000. / 142.).round() as u32 - start) as usize;
    let mut capture = vec![0.; n];
    let mut pos = 0;
    for (offset, knob, target) in [
        (11, 0, 800.),
        (11, 0, 300.),
        (96, 3, 125.),
        (1100, 1, -1.),
        (8377, 2, 0.55),
        (9131, 4, 0.03),
        (10430, 0, -1.),
    ] {
        p.fill(&mut capture[pos..offset]);
        p.set(knob, (target != -1.).then_some(target)).unwrap();
        pos = offset;
    }
    p.fill(&mut capture[pos..]);
    assert_eq!(p.mode(), Mode::Replay);
    assert_eq!(p.position(), start);
    assert_eq!(p.take_frames(), n as u32);
    assert_eq!(p.moves().len(), 6);
    assert_eq!(p.moves()[0].frame, start + 11);
    assert_eq!(p.moves()[0].value, Some(300.));
    let mut result = vec![0.; n];
    for block in result.chunks_mut(509) {
        p.fill(block);
    }
    assert!(capture == result);
    let mut imported = Player::new().unwrap();
    imported.compare_accent(true);
    imported
        .load_take(
            16,
            n as u32,
            [None, Some(0.87), None, None, None],
            p.moves(),
        )
        .unwrap();
    assert!(imported.replay());
    for block in result.chunks_mut(256) {
        imported.fill(block);
    }
    assert!(capture == result);
    assert!(!imported.running());
}

#[test]
fn manual_override_is_per_lane_and_bad_import_does_not_replace_take() {
    let mut p = Player::new().unwrap();
    assert!(!p.replay());
    let movements = [
        Move {
            frame: 512,
            index: 0,
            value: Some(510.),
        },
        Move {
            frame: 512,
            index: 1,
            value: Some(0.81),
        },
    ];
    p.load_take(0, 1450, [None; 5], &movements).unwrap();
    for bad in [
        Move {
            frame: 1450,
            ..movements[0]
        },
        Move {
            index: 8,
            ..movements[0]
        },
        Move {
            value: Some(f64::NAN),
            ..movements[0]
        },
    ] {
        assert!(p.load_take(0, 1450, [None; 5], &[bad]).is_err());
    }
    assert!(p.replay());
    p.set(0, Some(700.)).unwrap();
    p.fill(&mut [0.; 900]);
    assert_eq!(p.panel()[0], 700.);
    assert_eq!(p.panel()[1], 0.81);
    p.fill(&mut [0.; 600]);
    assert_eq!(p.position(), 1450);
    assert!(!p.running());
    assert!(p.replay());
    p.fill(&mut [0.; 900]);
    assert_eq!(p.panel()[0], 510.);
}

#[test]
fn take_storage_is_bounded_and_stop_preserves_an_early_finish() {
    let mut p = Player::new().unwrap();
    p.record();
    for i in 0..=CAPACITY {
        p.set(i % 5, None).unwrap();
        p.fill(&mut [0.]);
    }
    assert_eq!(p.mode(), Mode::Live);
    assert_eq!(p.moves().len(), CAPACITY);
    p.play(false);
    p.cue(0).unwrap();
    p.fill(&mut [0.; 300]);
    p.record();
    p.fill(&mut [0.; 3000]);
    p.play(false);
    p.fill(&mut [0.; 300]);
    assert_eq!(p.take_frames(), 3000);
    assert!(p.replay());
    p.fill(&mut [0.; 3000]);
    assert!(!p.running());
}

#[test]
fn live_step_changes_are_local_to_the_scratch_bar() {
    let mut p = Player::new().unwrap();
    assert!(p.edit_bar(48).is_err());
    for (i, pitch, gate) in [(0, -1, 5), (16, 45, 6), (4, 97, 6), (5, 30, 12)] {
        assert!(p.edit_cell(i, pitch, false, false, gate).is_err());
    }
    p.edit_bar(0).unwrap();
    p.play(true);
    let mut buffer = [0.; 128];
    p.fill(&mut buffer);
    assert_eq!(buffer, [0.; 128]);
    p.edit_cell(1, 42, true, true, 7).unwrap();
    p.edit_cell(2, 0, false, false, 7).unwrap();
    p.edit_cell(3, 40, true, false, 7).unwrap();
    p.edit_cell(4, -1, false, false, 7).unwrap();
    p.fill(&mut [0.; 5145]);
    assert_eq!(p.step_index(), 0);
    p.fill(&mut buffer);
    assert_eq!(p.step_index(), 1);
    assert!(buffer.iter().any(|v| v.abs() > 0.0001));
    p.fill(&mut vec![0.; 81127 - 5401]);
    assert!(p.running());
    assert_eq!(p.position(), 0);
    p.play(false);
    p.cue(0).unwrap();
    p.fill(&mut [0.; 512]);
    let mut reference = Player::new().unwrap();
    p.play(true);
    reference.play(true);
    let mut expected = [0.; 128];
    reference.fill(&mut expected);
    p.fill(&mut buffer);
    assert_eq!(buffer, expected);
}

#[test]
fn fitted_bank_follows_every_native_note_and_the_direct_reference() {
    use acid_pal::{
        Transport,
        clock::Plan,
        player::PRESSURE,
        score::{Score, Wave},
    };
    let score = Score::parse(PRESSURE).unwrap();
    let mut pair = Player::fitted_comparison().unwrap();
    pair.play(true);
    let plan = || Plan::new(&score, 1, 48000).unwrap();
    let mut voices = [
        Transport::new(plan()),
        Transport::new(plan().with_fitted_voice()),
        Transport::new(plan().with_wave(Wave::Square)),
        Transport::new(plan().with_wave(Wave::Square).with_fitted_voice()),
    ];
    let gain = [-0.641, -1.471, -1.950, -2.269].map(|v| 10_f64.powf(v / 20.) as f32);
    // Include plain, accented and sliding phrases. Full WAVs are checked in Wasm.
    for _ in 0..(plan().frames() / 6) {
        let expected = std::array::from_fn(|i| {
            let mut pcm = [0.];
            voices[i].fill(&mut pcm, 1);
            pcm[0] * gain[i]
        });
        assert_eq!(pair.stems(), expected);
    }
}

/// Compare all four stems including edits on both sides of a checkpoint,
/// odd block lengths, pauses and a loop exit that runs beyond the buffer.
#[test]
fn fitted_loop_matches_fresh_filters_after_overrides() {
    let mut cached = Player::fitted_loops().unwrap();
    let mut reference = Player::fitted_comparison().unwrap();
    let downbeat = |bar| (bar as f64 * 240. * 48000. / 142.).round() as u32;
    let n = downbeat(30) - downbeat(28);
    let compare = |a: &mut Player, b: &mut Player, count: u32| {
        for _ in 0..count {
            assert_eq!(a.stems().map(f32::to_bits), b.stems().map(f32::to_bits));
        }
        assert_eq!(a.position(), b.position());
        assert_eq!(a.panel(), b.panel());
        assert_eq!(a.running(), b.running());
    };
    for player in [&mut cached, &mut reference] {
        player.cue(28).unwrap();
        player.set_repeat(Repeat::TwoBars);
        player.play(true);
    }
    compare(&mut cached, &mut reference, n);
    assert_eq!(cached.reused_frames(), 0);
    compare(&mut cached, &mut reference, n);
    assert_eq!(cached.reused_frames(), u64::from(n));

    for (lane, value, offset) in [
        (0, 5800., 127),
        (1, 1., 128),
        (2, 0.9, 129),
        (3, 1100., 80639),
        (4, 0.1, n - 3),
    ] {
        let start = cached.reused_frames();
        compare(&mut cached, &mut reference, offset);
        for player in [&mut cached, &mut reference] {
            player.set(lane, Some(value)).unwrap();
        }
        compare(&mut cached, &mut reference, n - offset);
        assert_eq!(cached.reused_frames() - start, u64::from(offset));
        // Rebuild from the new held position, including any ramp across a seam.
        compare(&mut cached, &mut reference, n * 2);
    }
    compare(&mut cached, &mut reference, 2017);
    for player in [&mut cached, &mut reference] {
        player.play(false);
    }
    compare(&mut cached, &mut reference, 519);
    for player in [&mut cached, &mut reference] {
        player.set_repeat(Repeat::Off);
        player.play(true);
    }
    compare(&mut cached, &mut reference, n + 256);
    assert!(cached.position() > downbeat(30));
    for player in [&mut cached, &mut reference] {
        player.cue(36).unwrap();
        player.set_repeat(Repeat::TwoBars);
    }
    compare(
        &mut cached,
        &mut reference,
        240 + downbeat(38) - downbeat(36) + 257,
    );
    for player in [&mut cached, &mut reference] {
        player.edit_cell(0, 45, true, true, 7).unwrap();
        player.edit_bar(36).unwrap();
    }
    compare(&mut cached, &mut reference, 240);
    let hits = cached.reused_frames();
    compare(&mut cached, &mut reference, n + 34);
    assert_eq!(cached.reused_frames(), hits);
}

#[test]
fn same_bar_import_rechecks_automation_and_prefix_length() {
    let mut a = Player::fitted_loops().unwrap();
    let mut b = Player::fitted_comparison().unwrap();
    let mut left = [0.; 113];
    let mut right = left;
    // Longer after a partial cached checkpoint, then divergent and then shorter.
    for (n, change) in [(787, 355), (1555, 355), (1555, 383), (900, 381)] {
        for p in [&mut a, &mut b] {
            p.load_take(
                0,
                n,
                [None; 5],
                &[
                    Move {
                        frame: change,
                        index: 1,
                        value: Some(0.99),
                    },
                    Move {
                        frame: change + 67,
                        index: 1,
                        value: None,
                    },
                ],
            )
            .unwrap();
            p.set_repeat(Repeat::TwoBars);
            assert!(p.replay());
        }
        let start = a.reused_frames();
        for block in 0..52 {
            for p in [&mut a, &mut b] {
                if block % 6 == 2 {
                    p.select(block % 4 == 2, block % 3 != 0);
                }
                if block == 50 {
                    p.play(false);
                }
            }
            a.fill(&mut left);
            b.fill(&mut right);
            assert_eq!(left.map(f32::to_bits), right.map(f32::to_bits));
            assert_eq!(a.position(), b.position());
            assert_eq!(a.panel(), b.panel());
        }
        assert!(a.reused_frames() - start > 2500);
        a.fill(&mut left);
        b.fill(&mut right);
        assert_eq!(left, right);
    }
}
