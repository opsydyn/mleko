use acid_pal::{Transport, clock::Plan, score::Score};
use serde_json::{Value, json};

const LINE: &str = include_str!("../compositions/ap-001/line.json");

fn render(text: &str, rate: u32, block: usize) -> Vec<f32> {
    let plan = Plan::new(&Score::parse(text).unwrap(), 1, rate).unwrap();
    let mut out = vec![0.; plan.frames() as usize];
    let mut player = Transport::new(plan);
    for chunk in out.chunks_mut(block) {
        player.fill(chunk, 1);
    }
    assert!(player.finished());
    let mut tail = [1.; 32];
    player.fill(&mut tail, 2);
    assert_eq!(tail, [0.; 32]);
    assert!(out.iter().all(|x| x.is_finite() && x.abs() < 1.0));
    out
}

fn rms(x: &[f32]) -> f64 {
    (x.iter().map(|&v| f64::from(v).powi(2)).sum::<f64>() / x.len() as f64).sqrt()
}

#[test]
fn render_is_independent_of_block_size() {
    let pcm = render(LINE, 48000, 128);
    assert_eq!(pcm.len(), 162254);
    assert_eq!(pcm, render(LINE, 48000, 509));
    // 250 ms windows from the reference at 48 kHz. Absolute 2e-5 allows
    // rounding differences well below 0.01 dB in these windows.
    // Coupled ladder and fixed return trim, see ADR 0006.
    let golden = [
        0.11741280, 0.10303043, 0.14785419, 0.13592421, 0.07784985, 0.11649633, 0.11170299,
        0.10055761, 0.11112599, 0.14546890, 0.07212956, 0.14208156, 0.10341463, 0.11490562,
    ];
    assert_eq!(pcm.chunks(12000).len(), golden.len());
    for (window, reference) in pcm.chunks(12000).zip(golden) {
        assert!((rms(window) - reference).abs() < 2e-5);
    }
}

#[test]
fn all_rests_and_leading_silence() {
    let mut doc: Value = serde_json::from_str(LINE).unwrap();
    doc["patterns"] = json!([{"cutoff_hz":100,"steps":vec!["rest";16]}]);
    assert!(
        render(&doc.to_string(), 44100, 200)
            .iter()
            .all(|x| *x == 0.)
    );
    doc["patterns"][0]["steps"][1] = json!({"note":{"pitch":45}});
    let pcm = render(&doc.to_string(), 44100, 200);
    let start = (44100. * 15. * 1.08 / 142.0_f64).round() as usize;
    assert!(pcm[..start].iter().all(|x| *x == 0.));
    assert!(rms(&pcm[start..start + 1000]) > 0.01);
}

#[test]
fn corner_patches_are_finite_and_unclipped() {
    for wave in ["saw", "square"] {
        for hz in [40, 6000] {
            let text = LINE
                .replace("saw", wave)
                .replace("115", &hz.to_string())
                .replace("0.89", "1.0")
                .replace("0.48", "1.0")
                .replace("0.71", "1.0")
                .replace("0.82", "1.0");
            render(&text, 44100, 256);
        }
    }
}

#[test]
fn stop_cancels_a_slide_and_silences_both_channels() {
    let plan = Plan::new(&Score::parse(LINE).unwrap(), 1, 48000).unwrap();
    let mut t = Transport::new(plan);
    // During step three, just before the linked fourth step.
    t.fill(&mut [0.; 16300], 1);
    t.stop();
    let mut block = [0.; 1024];
    t.fill(&mut block, 2);
    assert!(t.finished());
    assert_eq!(t.position(), 16540);
    assert!(rms(&block[..256]) > 0.01);
    assert!(block[478..].iter().all(|&v| v == 0.));
    assert!(
        block
            .as_chunks::<2>()
            .0
            .iter()
            .all(|stereo| stereo[0] == stereo[1])
    );
}

#[test]
fn articulation_changes_the_render() {
    let normal = LINE.replacen("\"accent\":true", "\"accent\":false", 1);
    let flat = render(&normal, 48000, 128);
    let line = render(LINE, 48000, 128);
    assert!(rms(&line[..1200]) > rms(&flat[..1200]));
    let dry = render(
        &LINE.replacen("\"slide\":true", "\"slide\":false", 1),
        48000,
        128,
    );
    assert!(rms(&line[14500..15500]) > rms(&dry[14500..15500]) * 2.);
}

#[test]
fn fitted_performance_preserves_the_clock_across_block_sizes() {
    let score = Score::parse(LINE).unwrap();
    let plan = || Plan::new(&score, 1, 48000).unwrap();
    assert_eq!(plan().events(), plan().with_fitted_voice().events());
    let render_fit = |block: usize| {
        let mut voice = Transport::new(plan().with_fitted_voice());
        let mut pcm = vec![0.; plan().frames() as usize];
        for part in pcm.chunks_mut(block) {
            voice.fill(part, 1);
        }
        assert!(voice.finished());
        assert!(pcm.iter().all(|x| x.is_finite() && x.abs() < 1.));
        pcm
    };
    let pcm = render_fit(127);
    assert_eq!(pcm, render_fit(512));
    assert!(rms(&pcm) > 0.01);
    assert!(pcm != render(LINE, 48000, 512));
}
