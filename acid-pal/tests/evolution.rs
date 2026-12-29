use acid_pal::{
    Transport,
    clock::{Action, Plan},
    score::{Score, Wave},
};
const SCORE: &str = include_str!("../compositions/ap-001/pressure-evolution.json");

#[test]
fn evolution_uses_the_fitted_timeline_and_explicit_override() {
    let s = Score::parse(SCORE).unwrap();
    assert_eq!((s.bars(), s.bpm()), (36, 144));
    for rate in [44100, 48000, 96000] {
        let plan = || Plan::new(&s, 5, rate).unwrap();
        let fit = plan().with_fitted_voice();
        let evo = plan().with_evolution_voice();
        assert_eq!(fit.frames(), 60 * 5 * u64::from(rate));
        assert_eq!(fit.events(), evo.events());
        let mut slides = 0;
        let mut accents = 0;
        let mut joins = 0;
        for e in evo.events() {
            if let Action::Note { legato, accent, .. } = e.action {
                slides += usize::from(legato);
                accents += usize::from(accent);
                joins += usize::from(legato && accent);
            }
        }
        assert!(slides > 0 && accents > 0 && joins > 0);
        if rate == 48000 {
            println!(
                "per pass slides={} accented={} accented_targets={}",
                slides / 5,
                accents / 5,
                joins / 5
            );
        }
        let render = |f: Plan| {
            let mut samples = vec![0.; rate as usize];
            Transport::new(f.with_wave(Wave::Saw)).fill(&mut samples, 1);
            assert!(samples.iter().all(|n| n.abs() < 1.));
            samples
        };
        assert_ne!(render(evo), render(fit));
        assert_eq!(
            render(plan().with_fitted_voice()),
            render(plan().with_evolution_voice().with_fitted_voice())
        );
    }
}

#[cfg(feature = "player")]
#[test]
fn live_voice_matches_native_with_odd_blocks_and_hands_back_the_controls() {
    use acid_pal::player::Solo;
    let score = Score::parse(SCORE).unwrap();
    for wave in [Wave::Saw, Wave::Square] {
        let mut live = Solo::evolution(wave, 1).unwrap();
        assert_eq!(live.frames(), 2_880_000);
        assert!(live.control(0, Some(f64::NAN)).is_err());
        assert!(live.control(5, None).is_err());
        assert_eq!(live.panel()[0], 136.);
        let mut native = Transport::new(
            Plan::new(&score, 1, 48000)
                .unwrap()
                .with_wave(wave)
                .with_evolution_voice(),
        );
        let mut a = [0.; 113];
        let mut b = [0.; 113];
        for _ in 0..1200 {
            live.fill(&mut a);
            native.fill(&mut b, 1);
            assert_eq!(a, b);
        }
        for (i, value) in [512., 0.77, 0.3, 650., 0.65].into_iter().enumerate() {
            live.control(i, Some(value)).unwrap();
            live.fill(&mut [0.; 240]);
            assert!((live.panel()[i] - value).abs() < 1e-6);
            live.control(i, None).unwrap();
            live.fill(&mut [0.; 240]);
            assert!((live.panel()[i] - value).abs() > 1e-6);
        }
        assert_eq!(live.position(), 1200 * 113 + 5 * 480);
    }
}
