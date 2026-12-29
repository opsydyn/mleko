use super::{SOURCE, Score};
use acid_pal::{
    score::proposal::Personality::*,
    studio::{Take, chain::Chain},
};
use serde_json::{Value, json};

const RATE: u32 = 48000;
const FRAMES: usize = 160000;

fn new() -> Chain {
    let s = Score::parse(SOURCE).unwrap().arrange(0, &[7, 7]).unwrap();
    let mut c = Chain::new(s.clone(), s.wave(), RATE, true).unwrap();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(3).unwrap();
    c
}

fn print(c: &mut Chain, audio: &mut [f32], end: usize) {
    for part in audio[c.position() as usize..end].chunks_mut(128) {
        c.fill(part);
    }
}

fn replay(t: &Take, part: usize) -> Vec<f32> {
    let (mut out, mut panel) = t.replay_part(RATE, 1, part).unwrap();
    let mut samples = vec![0.; t.frames() as usize];
    for chunk in samples.chunks_mut(509) {
        out.fill(chunk);
    }
    assert!(panel.read().finished);
    samples
}

fn exact(c: &mut Chain, audio: &[f32]) -> Take {
    let t = Take::parse(&c.take().unwrap().json().unwrap()).unwrap();
    let saved = replay(&t, 0);
    assert_eq!(audio.len(), saved.len());
    assert_eq!(
        audio
            .iter()
            .zip(saved)
            .position(|(a, b)| a.to_bits() != b.to_bits()),
        None
    );
    t
}

#[test]
fn solos_mutes_and_trims_ramp_without_rewriting_either_instrument() {
    let mut c = new();
    let mut pcm = vec![0.; FRAMES];
    c.mix_control(10, Some(1.)).unwrap();
    c.midi_event(0, 0x90, 40, 116).unwrap();
    print(&mut c, &mut pcm, 8234);
    c.mix_control(10, None).unwrap();
    c.mix_control(9, Some(1.)).unwrap();
    print(&mut c, &mut pcm, 16007);
    c.mix_control(7, Some(1.)).unwrap(); // mute wins over solo
    print(&mut c, &mut pcm, 22001);
    c.mix_control(7, None).unwrap();
    c.mix_control(10, Some(1.)).unwrap(); // both soloed
    print(&mut c, &mut pcm, 27002);
    c.mix_control(8, Some(1.)).unwrap();
    c.mix_control(5, Some(0.5)).unwrap();
    print(&mut c, &mut pcm, 32003);
    c.mix_control(8, None).unwrap();
    c.mix_control(9, None).unwrap();
    c.mix_control(6, Some(0.25)).unwrap();
    c.midi_event(32003, 0x90, 48, 78).unwrap();
    print(&mut c, &mut pcm, FRAMES);
    let t = exact(&mut c, &pcm);
    let a = replay(&t, 1);
    let p = replay(&t, 2);
    assert_eq!(&pcm[..8234], &p[..8234]);
    assert_eq!(&pcm[8474..16007], &a[8474..16007]);
    assert!(pcm[16007..16247].iter().any(|v| *v != 0.));
    assert!(pcm[16247..22001].iter().all(|v| *v == 0.));
    for i in 22241..27002 {
        assert!((pcm[i] - (0.46 * a[i] + 0.54 * p[i])).abs() < 1e-6);
    }
    for i in 27242..32003 {
        assert_eq!(pcm[i], 0.5 * a[i]);
    }
    for i in 32243..FRAMES {
        assert_eq!(pcm[i], 0.25 * p[i]);
    }
}

#[test]
fn independent_patch_is_audible_and_automation_survives_replay_override_and_punch() {
    let mut c = new();
    let mut pcm = vec![0.; FRAMES];
    let defaults = c.mix_values();
    for (i, value) in [1666., 0.89, 0.32, 500., 0.90]
        .into_iter()
        .enumerate()
        .rev()
    {
        c.mix_control(i, Some(value)).unwrap();
    }
    // Coalesced before the first quantum, with a simultaneous MIDI attack.
    c.mix_control(0, Some(1313.)).unwrap();
    c.midi_event(0, 0x90, 50, 120).unwrap();
    print(&mut c, &mut pcm, 12103);
    c.mix_control(0, Some(340.)).unwrap();
    c.mix_control(5, Some(0.75)).unwrap();
    print(&mut c, &mut pcm, FRAMES);
    let t = exact(&mut c, &pcm);
    assert_eq!(t.mix_count(), 7);
    let mut doc: Value = serde_json::from_str(&t.json().unwrap()).unwrap();
    let mix = doc.as_object_mut().unwrap().remove("mix").unwrap();
    assert_eq!(mix[0], json!({"frame":0,"index":0,"value":1313.}));
    let earlier = Take::parse(&doc.to_string()).unwrap();
    assert_eq!(earlier.mix_count(), 0);
    assert!(!earlier.json().unwrap().contains("\"mix\""));
    assert_eq!(replay(&t, 1), replay(&earlier, 1));
    assert_ne!(replay(&t, 2), replay(&earlier, 2));

    let mut r = Chain::replay(&t, RATE).unwrap();
    assert_eq!(r.mix_values(), defaults);
    r.mix_control(0, Some(1010.)).unwrap();
    r.fill(&mut [0.; 15000]);
    assert_eq!(r.mix_values()[0], 1010.);
    r.mix_control(0, None).unwrap();
    assert_eq!(r.mix_values()[0], 340.);
    let mut punch = Chain::punch(&t, 1, 1, 0).unwrap();
    assert!(punch.mix_control(0, Some(450.)).is_err());
    punch.punch_move(0, Some(1650.)).unwrap();
    print(&mut punch, &mut pcm, FRAMES);
    let edited = exact(&mut punch, &pcm);
    assert_eq!(replay(&t, 2), replay(&edited, 2));
    assert_ne!(replay(&t, 1), replay(&edited, 1));
}

#[test]
fn bad_lanes_and_corrupt_mixer_tracks_fail_closed() {
    let mut c = new();
    for (i, v) in [
        (0, 39.),
        (1, 1.1),
        (3, 1501.),
        (5, -0.1),
        (6, f64::NAN),
        (7, 0.5),
        (11, 1.),
    ] {
        assert!(c.mix_control(i, Some(v)).is_err());
    }
    assert!(c.mix_control(11, None).is_err());
    c.mix_control(7, Some(1.)).unwrap();
    let mut pcm = vec![0.; 1240];
    print(&mut c, &mut pcm, 1000);
    c.mix_control(7, None).unwrap();
    c.stop();
    assert!(c.mix_control(7, Some(1.)).is_err());
    print(&mut c, &mut pcm, 1240);
    let t = exact(&mut c, &pcm);
    let doc: Value = serde_json::from_str(&t.json().unwrap()).unwrap();
    for (k, v) in [
        ("index", json!(11)),
        ("value", json!(2)),
        ("frame", json!(1001)),
        ("frame", json!(0)),
    ] {
        let mut copy = doc.clone();
        copy["mix"][1][k] = v;
        assert!(Take::parse(&copy.to_string()).is_err());
    }
}

#[test]
fn overflow_never_saves_a_partial_mix() {
    let mut c = new();
    for i in 0..=16384 {
        c.mix_control(5, Some((i % 2) as f64)).unwrap();
        c.fill(&mut [0.; 1]);
    }
    c.stop();
    c.fill(&mut [0.; 512]);
    assert!(c.take().is_err());
}
