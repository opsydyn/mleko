#![cfg(feature = "live")]

use acid_pal::{
    Transport,
    clock::Plan,
    midi::{self, Route},
    performance::{Failure, Feed, Performance},
    score::Score,
};

fn plan(rate: u32) -> Plan {
    let score = Score::parse(include_str!("../compositions/ap-001/line.json")).unwrap();
    Plan::new(&score, 2, rate).unwrap().with_evolution_voice()
}

fn notes(clock: bool) -> Feed {
    Feed::Notes {
        route: Route::new("s-1", None, None, true).unwrap(),
        clock,
    }
}

#[test]
fn offsets_keep_every_sample_and_packet_including_late_stop() {
    for (rate, offset, feed) in [
        (44100, -1555, notes(true)),
        (48000, 0, notes(true)),
        (48000, 4097, Feed::ClockOnly),
        (96000, 123, notes(false)),
        (48000, -307, notes(false)),
    ] {
        let p = plan(rate);
        let expected = match feed {
            Feed::ClockOnly => midi::clock_only(&p),
            Feed::Notes { route, clock } => route.sequence(&p, clock),
        };
        let mut reference = vec![0.; p.frames() as usize];
        Transport::new(p).fill(&mut reference, 1);
        let (producer, mut run) =
            Performance::prepare(plan(rate), feed, offset, 512, || false).unwrap();
        assert!(producer.is_none());
        let timing = run.timing();
        assert_eq!(
            timing.midi_start as i64 - timing.audio_start as i64,
            i64::from(offset)
        );
        let mut received = vec![];
        let mut audio = vec![];
        for n in [128, 67, 511, 256, 379].into_iter().cycle() {
            let mut stereo = vec![f32::NAN; n * 2];
            run.period(n as u32, &mut stereo, 2, false, |at, p| {
                assert!((at as usize) < n);
                received.push(((audio.len() + at as usize) as u64, p));
                true
            })
            .unwrap();
            for &[a, b] in stereo.as_chunks::<2>().0 {
                assert_eq!(a, b);
                audio.push(a);
            }
            if run.finished() {
                break;
            }
            assert!(audio.len() < reference.len() + 10000);
        }
        let first = timing.audio_start as usize;
        assert!(audio[..first].iter().all(|&s| s == 0.));
        assert_eq!(audio[first..first + reference.len()], reference);
        assert!(audio[first + reference.len()..].iter().all(|&s| s == 0.));
        assert_eq!(received.len(), expected.len());
        for ((frame, actual), packet) in received.iter().zip(expected) {
            assert_eq!(*actual, packet);
            if packet.bytes() == [0xfa] {
                let pulse = (rate as f64 * 60. / (142. * 24.)).round() as u64;
                assert_eq!(*frame + pulse, timing.midi_start);
            } else {
                assert_eq!(*frame, packet.frame + timing.midi_start);
            }
        }
        if feed.channel().is_none() {
            assert_eq!(received.len(), 386);
            assert!(
                received
                    .iter()
                    .all(|(_, p)| matches!(p.bytes(), [0xfa | 0xf8 | 0xfc]))
            );
        }
    }
}

#[test]
fn abort_during_preroll_has_no_audio_or_deferred_notes() {
    let (_, mut run) =
        Performance::prepare(plan(48000), notes(true), -1200, 256, || false).unwrap();
    let mut pcm = [f32::NAN; 256];
    run.period(256, &mut pcm, 1, false, |at, p| {
        assert_eq!((at, p.bytes()), (0, &[0xfa][..]));
        true
    })
    .unwrap();
    assert_eq!(run.dispatched(), 1);
    for cancel in [true, false] {
        run.period(256, &mut pcm, 1, cancel, |_, _| panic!("unexpected MIDI"))
            .unwrap();
        assert!(run.finished());
        assert!(pcm.iter().all(|&s| s == 0.));
    }
}

#[test]
fn partial_writes_and_queue_depletion_stop_both_outputs() {
    let (_, mut run) = Performance::prepare(plan(48000), notes(false), 0, 256, || false).unwrap();
    let mut pcm = [0.; 256];
    assert_eq!(
        run.period(256, &mut pcm, 1, false, |_, _| false),
        Err(Failure::Write)
    );
    assert_eq!(run.dispatched(), 0);
    run.period(256, &mut pcm, 1, false, |_, _| panic!("stale event"))
        .unwrap();
    assert!(run.finished());
    assert_eq!(pcm[239], 0.);

    let (_stalled, mut run) =
        Performance::prepare(plan(48000), notes(true), 0, 1024, || false).unwrap();
    let mut pcm = [0.; 16384];
    assert_eq!(
        run.period(16384, &mut pcm, 1, false, |_, _| panic!("no audio")),
        Err(Failure::Starved)
    );
    assert!(run.finished());
    assert!(pcm.iter().all(|&s| s == 0.));
}

#[test]
fn midi_only_preserves_the_original_start_order() {
    let plan = plan(48000);
    let route = Route::new("t-8", None, None, false).unwrap();
    let mut run = Performance::midi_only(&plan, route, true);
    let mut expected = route.sequence(&plan, true).into_iter();
    let mut cursor = 0;
    while !run.finished() {
        run.period(512, &mut [], 0, false, |offset, p| {
            assert_eq!(Some(p), expected.next());
            assert_eq!(cursor + u64::from(offset), p.frame);
            true
        })
        .unwrap();
        cursor += 512;
    }
    assert!(expected.next().is_none());
}
