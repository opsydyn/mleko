#![cfg(feature = "studio")]
use acid_pal::{
    Transport,
    clock::Plan,
    score::{Score, Wave},
    studio::{EVOLUTION, prepare},
};

const LINE: &str = include_str!("../compositions/ap-001/line.json");

#[test]
fn raw_output_matches_the_native_voice_independent_of_period_and_rate() {
    for (input, rate, period, wave) in [
        (LINE, 44100, 256, Wave::Square),
        (EVOLUTION, 48000, 512, Wave::Saw),
        (LINE, 96000, 511, Wave::Saw),
    ] {
        let score = Score::parse(input).unwrap();
        let (mut output, mut panel) = prepare(&score, wave, rate, 2, [None; 5]).unwrap();
        let plan = Plan::new(&score, 1, rate)
            .unwrap()
            .with_wave(wave)
            .with_evolution_voice();
        let mut reference = Transport::new(plan);
        let mut stereo = vec![0.; period * 2];
        let mut mono = vec![0.; period];
        while !reference.finished() {
            output.fill(&mut stereo);
            for block in mono.chunks_mut(128) {
                reference.fill(block, 1);
            }
            for (pair, sample) in stereo.as_chunks::<2>().0.iter().zip(&mono) {
                assert_eq!(pair, &[*sample; 2]);
            }
            let m = panel.read();
            assert_eq!(m.frame, reference.position());
            assert_eq!(m.finished, reference.finished());
        }
        assert_eq!(panel.position().bar, score.bars());
        assert_eq!(panel.position().step, 16);
        output.fill(&mut stereo);
        assert!(stereo.iter().all(|&x| x == 0.));
    }
}

#[test]
fn meters_cannot_block_stop_when_the_window_is_stalled() {
    let score = Score::parse(LINE).unwrap();
    let (mut output, mut panel) = prepare(&score, Wave::Saw, 48000, 4, [None; 5]).unwrap();
    let mut buf = [0.; 4 * 256];
    for _ in 0..200 {
        output.fill(&mut buf);
        assert!(
            buf.as_chunks::<4>()
                .0
                .iter()
                .all(|p| p[0] == p[1] && p[2..] == [0., 0.])
        );
    }
    panel.stop();
    output.fill(&mut buf);
    let m = panel.read();
    assert!(m.finished && m.peak > 0.);
    assert_eq!(m.frame, 200 * 256 + 240);
    assert_eq!(m.callbacks, 201);
    assert!(buf[239 * 4..].iter().all(|&x| x == 0.));
}

#[test]
fn device_rate_ramps_return_to_the_moving_score_and_invalid_edits_are_atomic() {
    let score = Score::parse(EVOLUTION).unwrap();
    let (mut output, mut panel) = prepare(&score, Wave::Saw, 96000, 1, [None; 5]).unwrap();
    let (mut auto, mut base) = prepare(&score, Wave::Saw, 96000, 1, [None; 5]).unwrap();
    let desired = [1600., 0.72, 0.9, 225., 0.8];
    panel.set(desired.map(Some)).unwrap();
    assert!(panel.set([None, None, None, None, Some(f64::NAN)]).is_err());
    output.fill(&mut [0.; 479]);
    assert_ne!(panel.read().values[0], desired[0]);
    output.fill(&mut [0.; 1]);
    for (value, target) in panel.read().values.into_iter().zip(desired) {
        assert!((value - target).abs() < 1e-8);
    }
    panel.set([None; 5]).unwrap();
    output.fill(&mut [0.; 481]);
    auto.fill(&mut [0.; 961]);
    assert_eq!(panel.read().values, base.read().values);
}

#[test]
fn automatic_decay_can_be_held_at_either_endpoint() {
    let mut line: serde_json::Value = serde_json::from_str(LINE).unwrap();
    for ms in [60, 1500] {
        line["patch"]["decay_ms"] = ms.into();
        let score = Score::parse(&line.to_string()).unwrap();
        for rate in [44100, 48000, 96000] {
            let (mut output, mut panel) = prepare(&score, Wave::Saw, rate, 1, [None; 5]).unwrap();
            // AUTO captures the exact displayed source even before playback.
            for _ in 0..2 {
                let value = panel.last_read().values[3];
                assert!((value - f64::from(ms)).abs() < 1e-7);
                panel.set([None, None, None, Some(value), None]).unwrap();
                output.fill(&mut [0.; 512]);
                panel.read();
            }
        }
    }
}

#[test]
fn step_highlight_uses_the_swing_boundary_and_the_performance_order() {
    let score = Score::parse(EVOLUTION).unwrap();
    let (mut output, mut panel) = prepare(&score, Wave::Saw, 48000, 1, [None; 5]).unwrap();
    assert_eq!(panel.position().pattern, 13);
    output.fill(&mut [0.; 5200]);
    panel.read();
    assert_eq!(panel.position().step, 1);
    output.fill(&mut [0.; 1]);
    panel.read();
    assert_eq!(panel.position().step, 2);
}

#[test]
fn step_editor_preserves_locks_revision_bounds_and_slide_rules() {
    use acid_pal::score::Step;
    let mut line: serde_json::Value = serde_json::from_str(LINE).unwrap();
    let score = Score::parse(LINE).unwrap();
    let slide = Step::Note {
        pitch: 45,
        gate: 7,
        accent: true,
        slide: true,
    };
    assert!(score.replace_step(0, 1, 1, slide).is_err());
    assert!(score.replace_step(0, 1, 0, Step::Rest).is_err());
    assert!(score.replace_step(1, 1, 1, Step::Rest).is_err());
    assert!(score.replace_step(0, 1, 17, Step::Rest).is_err());
    assert!(score.replace_step(0, 0, 1, Step::Rest).is_err());
    let edited = score.replace_step(0, 1, 2, slide).unwrap();
    assert_eq!(edited.revision(), 1);
    assert_eq!(score.patterns()[0].steps[1], Step::Rest);
    assert_eq!(edited.patterns()[0].steps[1], slide);
    line["locked"] = true.into();
    let locked = Score::parse(&line.to_string()).unwrap();
    assert!(locked.replace_step(0, 1, 2, slide).is_err());
}
