//! The native player follows the same recorded targets as the worklet.
use acid_pal::{Transport, clock::Plan, score::Score};

const DOCUMENT: &str = r#"{"format":"acid-pal/steps-take/1","order":[3],"take":{
    "format":"acid-pal/pressure/1","rate":48000,"bar":1,"frames":96000,
    "initial":[310,null,0.42,null,null],
    "moves":[[71,0,737],[1371,1,0.88],[5591,2,null],[11340,3,125],[23999,4,0.69],[50000,0,null]]}}"#;

fn probe() -> Score {
    Score::parse(include_str!("../tools/probe.json")).unwrap()
}

#[test]
fn automation_has_a_finite_absolute_clock_and_deterministic_ramps() {
    let score = probe();
    let short = DOCUMENT.replace("96000", "72001");
    for rate in [44100, 48000, 96000] {
        let plan = || Plan::new(&score, 2, rate).unwrap();
        let moved = || plan().with_motion(DOCUMENT).unwrap();
        let n = 4 * rate as usize;
        let mut reference = vec![0.; n];
        Transport::new(moved()).fill(&mut reference, 1);
        assert_eq!(reference[n - 1], 0.);
        let mut actual = vec![0.; n];
        let mut transport = Transport::new(moved());
        for chunk in actual.chunks_mut(113) {
            transport.fill(chunk, 1);
        }
        assert!(transport.finished());
        assert_eq!(reference, actual);
        Transport::new(plan()).fill(&mut actual, 1);
        for offset in [0, n / 2] {
            assert_ne!(
                reference[offset..offset + 2048],
                actual[offset..offset + 2048]
            );
        }
        assert!(plan().with_motion(&short).is_err());
        let clipped = Plan::new(&score, 1, rate)
            .unwrap()
            .with_motion(&short)
            .unwrap();
        assert_eq!(clipped.frames(), (72001 * u64::from(rate) + 24000) / 48000);
    }
}

#[test]
fn invalid_files_are_rejected_before_playback_and_last_target_wins() {
    let score = probe();
    let load = |s: &str| Plan::new(&score, 1, 48000).unwrap().with_motion(s);
    for (from, to) in [
        ("96000", "96001"),
        ("96000", "0"),
        ("48000", "44100"),
        ("[3]", "[3,2]"),
        ("[3]", "[9]"),
        ("737", "99000"),
        ("0.69", "1.01"),
        ("1,0.88", "5,0.88"),
        ("1371", "65"),
        ("50000", "96000"),
        ("steps-take/1", "steps-take/3"),
        ("pressure/1", "pressure/2"),
        ("310", "null,null"),
    ] {
        assert!(load(&DOCUMENT.replace(from, to)).is_err(), "{from} -> {to}");
    }
    let repeated = DOCUMENT.replace("[71,0,737]", &"[71,0,737],".repeat(32768));
    assert!(load(&repeated.replace(",,", ",")).is_err());
    let duplicate = DOCUMENT.replace("[71,0,737]", "[71,0,420],[71,0,737]");
    let render = |s: &str| {
        let mut out = [0.; 1024];
        Transport::new(load(s).unwrap()).fill(&mut out, 1);
        out
    };
    assert_eq!(render(DOCUMENT), render(&duplicate));
}

#[cfg(feature = "player")]
#[test]
fn both_native_voices_match_the_live_players_five_lanes_and_auto() {
    use acid_pal::player::{Move, Player};
    let score = probe();
    let changes = [
        (71, 0, Some(737.)),
        (1371, 1, Some(0.88)),
        (5591, 2, None),
        (11340, 3, Some(125.)),
        (23999, 4, Some(0.69)),
        (50000, 0, None),
    ]
    .map(|(frame, index, value)| Move {
        frame,
        index,
        value,
    });
    let mut player = Player::fitted_from_score(&score).unwrap();
    player
        .load_take(
            0,
            96000,
            [Some(310.), None, Some(0.42), None, None],
            &changes,
        )
        .unwrap();
    assert!(player.replay());
    let live: Vec<_> = (0..96000).map(|_| player.stems()).collect();
    for (index, db) in [-0.641, -1.471].into_iter().enumerate() {
        let plan = Plan::new(&score, 1, 48000)
            .unwrap()
            .with_motion(DOCUMENT)
            .unwrap();
        let mut transport = Transport::new(if index == 0 {
            plan
        } else {
            plan.with_fitted_voice()
        });
        let mut out = vec![0.; 96000];
        transport.fill(&mut out, 1);
        let trim = 10_f64.powf(db / 20.) as f32;
        for (i, sample) in out.iter().enumerate() {
            assert!(
                (sample * trim - live[i][index]).abs() < 2.0 * f32::EPSILON,
                "frame {i}, voice {index}"
            );
        }
    }
}
