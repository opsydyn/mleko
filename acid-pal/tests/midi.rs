use acid_pal::{clock::Plan, midi::sequence, score::Score};
const LINE: &str = include_str!("../compositions/ap-001/line.json");

#[test]
fn straight_clock_over_swung_notes() {
    let p = Plan::new(&Score::parse(LINE).unwrap(), 4, 44100).unwrap();
    assert!(sequence(&p, 0, true).is_err());
    assert!(sequence(&p, 17, true).is_err());
    let packets = sequence(&p, 2, true).unwrap();
    assert_eq!(packets[0].bytes(), [0xfa]);
    assert_eq!(packets[1].bytes(), [0xf8]);
    assert_eq!(packets[2].bytes(), [0x91, 38, 120]);
    assert_eq!(packets.last().unwrap().bytes(), [0xfc]);
    let clocks: Vec<_> = packets.iter().filter(|p| p.bytes() == [0xf8]).collect();
    assert_eq!(clocks.len(), 8 * 96);
    for (n, p) in clocks.iter().enumerate() {
        assert!((p.at.as_secs_f64() - n as f64 * 60.0 / (142.0 * 24.)).abs() <= 5.001e-10);
    }
    let notes = sequence(&p, 2, false).unwrap();
    assert!(notes.iter().all(|p| p.bytes().len() == 3));
    assert_eq!(notes[3].bytes(), [0x91, 41, 78]);
    assert_eq!(notes[4].bytes(), [0x81, 38, 0]);
    assert_eq!(notes[3].at, notes[4].at);
    let mut held = [false; 128];
    for p in notes {
        let key = p.bytes()[1] as usize;
        let on = p.bytes()[0] == 0x91;
        assert_ne!(held[key], on);
        held[key] = on;
    }
    assert!(!held.contains(&true));
}

#[test]
fn same_pitch_slide_is_one_held_midi_note() {
    let same = LINE.replacen("\"pitch\":41", "\"pitch\":38", 1);
    let p = Plan::new(&Score::parse(&same).unwrap(), 1, 48000).unwrap();
    let notes = sequence(&p, 16, false).unwrap();
    assert_eq!(notes[2].bytes(), [0x9f, 38, 78]);
    assert_eq!(notes[3].bytes(), [0x8f, 38, 0]);
    assert_eq!(notes[3].at.as_nanos(), 398_239_437);
}
