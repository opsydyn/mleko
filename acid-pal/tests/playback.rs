#![cfg(feature = "live")]
use acid_pal::{Transport, clock::Plan, playback, score::Score};

fn plan() -> Plan {
    let score = Score::parse(include_str!("../compositions/ap-001/line.json")).unwrap();
    Plan::new(&score, 1, 48000).unwrap()
}

#[test]
fn queued_audio_matches_direct_render_even_at_wrap_and_end() {
    for channels in [1, 2, 6] {
        let mut direct = Transport::new(plan());
        let (mut renderer, mut output) = playback::prepare(plan());
        for frames in [17, 128, 509, 256, 512, 1024, 67].into_iter().cycle() {
            let mut expected = vec![1.; frames * channels];
            let mut actual = expected.clone();
            direct.fill(&mut expected, channels);
            output.fill(&mut actual, channels, false).unwrap();
            assert_eq!(actual, expected);
            assert_eq!(output.finished(), direct.finished());
            if output.finished() {
                break;
            }
            renderer.refill();
        }
    }
}

#[test]
fn prefetched_samples_never_delay_stop() {
    let (_, mut output) = playback::prepare(plan());
    let mut samples = [0.; 128];
    output.fill(&mut samples, 1, false).unwrap();
    output.fill(&mut samples, 1, true).unwrap();
    assert!(!output.finished());
    output.fill(&mut samples, 1, true).unwrap();
    assert!(output.finished());
    assert!(samples[..111].iter().any(|&x| x != 0.));
    assert!(samples[111..].iter().all(|&x| x == 0.));
}

#[test]
fn stalled_renderer_fails_silent_instead_of_replaying_late() {
    let (_renderer, mut output) = playback::prepare(plan());
    let mut samples = [1.; 1024];
    for _ in 0..8 {
        output.fill(&mut samples, 1, false).unwrap();
    }
    assert!(output.fill(&mut samples, 1, false).is_err());
    assert!(output.finished());
    assert!(samples.iter().all(|&x| x == 0.));
}

#[test]
fn small_periods_preserve_audio_through_render_thread_stalls() {
    // Simulate a 100 ms deschedule of the producer every 200 ms. The device
    // still consumes on time. This isolates queue reserve from driver jitter.
    for period in [128, 256, 512] {
        let mut direct = Transport::new(plan());
        let (mut renderer, mut output) = playback::prepare(plan());
        let mut expected = vec![0.; period];
        let mut actual = vec![0.; period];
        while !output.finished() {
            if direct.position() % 9600 < 4800 {
                renderer.refill();
            }
            direct.fill(&mut expected, 1);
            output.fill(&mut actual, 1, false).unwrap();
            assert_eq!(actual, expected);
        }
        assert!(direct.finished());
    }
}

#[test]
fn small_device_periods_are_independent_of_the_producer() {
    for period in [128, 256, 512] {
        let (renderer, mut output) =
            playback::prepare_device(plan().with_fitted_voice(), Some(period), false, || false)
                .unwrap();
        assert!(renderer.is_none());
        let mut direct = Transport::new(plan().with_fitted_voice());
        let mut actual = vec![1.; period as usize * 2];
        let mut expected = actual.clone();
        while !output.finished() {
            direct.fill(&mut expected, 2);
            output.fill(&mut actual, 2, false).unwrap();
            assert_eq!(actual, expected);
        }
        assert!(direct.finished());
    }
}

#[test]
fn preparation_is_bounded_and_stop_uses_the_device_head() {
    for (period, stream) in [(None, false), (Some(1024), false), (Some(256), true)] {
        assert!(
            playback::prepare_device(plan(), period, stream, || false)
                .unwrap()
                .0
                .is_some()
        );
    }
    let s = Score::parse(include_str!("../compositions/ap-001/line.json")).unwrap();
    let long = Plan::new(&s, 64, 96000).unwrap();
    assert!(long.frames() > playback::MAX_RESIDENT_FRAMES as u64);
    assert!(
        playback::prepare_device(long, Some(512), false, || false)
            .unwrap()
            .0
            .is_some()
    );
    let mut batches = 0;
    assert!(
        playback::prepare_device(plan(), Some(256), false, || {
            batches += 1;
            batches == 3
        })
        .is_none()
    );
    let (_, mut output) = playback::prepare_device(plan(), Some(256), false, || false).unwrap();
    let mut samples = [0.; 256];
    output.fill(&mut samples, 1, false).unwrap();
    output.fill(&mut samples, 1, true).unwrap();
    assert!(output.finished());
    assert!(samples[..239].iter().any(|x| x.abs() > 0.));
    assert!(samples[239..].iter().all(|x| *x == 0.));
}
