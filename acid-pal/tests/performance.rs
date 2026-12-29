use acid_pal::{
    clock::{Action, Plan},
    midi,
    score::Score,
};

#[test]
fn pressure_runs_for_48_bars_with_articulation_and_an_unswung_clock() {
    let score = Score::parse(include_str!("../compositions/ap-001/pressure.json")).unwrap();
    assert_eq!(score.bars(), 48);
    let plan = Plan::new(&score, 1, 48000).unwrap();
    assert_eq!(plan.frames(), 3894085);
    let mut sweeps = 0;
    let mut accent_count = [0; 48];
    let mut slide_count = [0; 48];
    let mut between_bars = 0;
    for event in plan.events() {
        let bar = (event.tick / 19200) as usize;
        match event.action {
            Action::Sweep { from, to, .. } => {
                assert_ne!(from.cutoff_hz, to.cutoff_hz);
                sweeps += 1;
            }
            Action::Note { accent, legato, .. } => {
                if accent {
                    accent_count[bar] += 1;
                }
                if legato {
                    slide_count[bar] += 1;
                    if event.tick % 19200 == 0 {
                        between_bars += 1;
                    }
                }
            }
            Action::Release => {}
        }
    }
    assert_eq!(sweeps, 48);
    assert_eq!(&accent_count[..4], &[0; 4]);
    assert_eq!(accent_count[28], 6);
    assert!(slide_count[38] > slide_count[0]);
    assert!(between_bars > 0);
    let packets = midi::sequence(&plan, 2, true).unwrap();
    assert_eq!(
        packets.iter().filter(|p| p.bytes() == [0xf8]).count(),
        48 * 96
    );
    assert_eq!(packets.last().unwrap().frame, plan.frames());
}
