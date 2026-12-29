//! Memory listens to the human grid, never to the generated performance.
use super::{SOURCE, Score, Step};
use acid_pal::{
    score::proposal::Personality::*,
    studio::{
        Take,
        chain::{Chain, Cue},
    },
};

const BAR: u64 = 80_000;

fn start(mode: u8, score: Score) -> Chain {
    let mut c = Chain::new(score.clone(), score.wave(), 48000, true).unwrap();
    assert!(c.midi_mode(mode).is_err());
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(mode).unwrap();
    assert!(c.direct());
    assert_eq!(c.space(), matches!(mode, 6 | 8));
    assert_eq!(c.development_status(), [usize::from(mode >= 7), 0, 0]);
    assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
    c
}

fn score() -> Score {
    Score::parse(SOURCE).unwrap().arrange(0, &[7; 14]).unwrap()
}

fn to(c: &mut Chain, frame: u64) {
    let mut block = [0.; 509];
    while c.position() < frame {
        assert!(!c.finished());
        let count = (frame - c.position()).min(block.len() as u64) as usize;
        c.fill(&mut block[..count]);
    }
}

fn teach(c: &mut Chain, shift: u64) {
    // Original on bar 1, detached and transposed up an octave on bar 3.
    // Last note of the original is released at half a swung sixteenth.
    for (frame, pitch, velocity) in [
        (0, 38, 116),
        (10_000, 45, 83),
        (10_500, 38, 0),
        (12_600, 45, 0),
        (40_000, 41, 96),
        (42_600, 41, 0),
        (2 * BAR, 50, 75),
        (2 * BAR + 1200, 50, 0),
        (2 * BAR + 10_000, 57, 108),
        (2 * BAR + 11_200, 57, 0),
        (2 * BAR + 40_000, 53, 67),
        (2 * BAR + 41_200, 53, 0),
    ] {
        to(c, frame + shift);
        c.midi_event(c.position(), 0x91, pitch, velocity).unwrap();
    }
    assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
    to(c, 3 * BAR + 1);
    assert_eq!(c.motif_status(), [1, 1, 2, 0, 0]);
}

fn row(take: &Take, bar: usize) -> [Step; 16] {
    take.score().patterns()[take.score().order()[bar - 1] - 1].steps
}

fn saved_figure() -> [Step; 16] {
    let mut row = [Step::Rest; 16];
    for (step, pitch) in [(0, 50), (2, 57), (8, 53)] {
        row[step] = Step::Note {
            pitch,
            gate: 8,
            accent: step == 0,
            slide: step == 0,
        };
    }
    row[1] = Step::Tie;
    row
}

fn repertoire() -> [(usize, [Step; 16]); 4] {
    let mut reply = saved_figure();
    reply.swap(8, 11);
    let mut light = saved_figure();
    light.swap(8, 6);
    let mut heavy = saved_figure();
    for i in [4, 6, 10, 12, 14] {
        heavy[i] = heavy[8];
    }
    // Lead and reply came from the same bar of two different takes.
    [(9, saved_figure()), (9, reply), (34, heavy), (21, light)]
}

#[test]
fn repertoire_import_is_atomic_and_rejects_revoiced_or_transposed_duplicates() {
    let set = repertoire();
    let mut c = start(8, score());
    for mode in [0, 1, 3, 4] {
        c.midi_mode(mode).unwrap();
        assert!(c.remember_set(&set).is_err());
    }
    c.midi_mode(8).unwrap();
    for bad in [&set[..0], &set[..1], &[set[0]; 5][..]] {
        assert!(c.remember_set(bad).is_err());
    }
    let mut transpose = saved_figure();
    for step in &mut transpose {
        if let Step::Note {
            pitch,
            gate,
            accent,
            ..
        } = step
        {
            *pitch -= 12;
            *gate = 6;
            *accent = !*accent;
        }
    }
    for invalid in [
        (0, set[3].1),
        (257, set[3].1),
        (21, [Step::Tie; 16]),
        (43, saved_figure()),
        (17, transpose),
    ] {
        let mut bad = set;
        bad[3] = invalid;
        assert!(c.remember_set(&bad).is_err());
        assert!(!c.imported_status());
        assert_eq!(c.repertoire_status(), [0; 4]);
        assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
    }
    for (mode, count) in [(5, 2), (6, 3), (7, 4), (8, 4)] {
        c.midi_mode(mode).unwrap();
        c.remember_set(&set[..count]).unwrap();
        assert!(c.remember_set(&set).is_err());
        assert!(c.remember(4, saved_figure()).is_err());
        assert!(c.imported_status());
        assert_eq!(c.repertoire_status(), [count, 1, 0, 0]);
        c.midi_mode(2).unwrap();
        assert!(c.direct() && !c.imported_status());
        assert_eq!(c.space(), matches!(mode, 6 | 8));
        assert_eq!(c.repertoire_status(), [0; 4]);
        c.remember(4, saved_figure()).unwrap();
        assert!(c.remember_set(&set).is_err());
        assert_eq!(c.repertoire_status(), [0; 4]);
    }
    c.stop();
    assert!(c.remember_set(&set).is_err());
}

#[test]
fn repertoire_duet_peak_breakdown_and_return_are_real_recorded_rows() {
    let set = repertoire();
    let backing = Score::parse(SOURCE).unwrap().arrange(0, &[7; 26]).unwrap();
    let mut c = start(8, backing);
    c.remember_set(&set).unwrap();
    // Rank 3 is busier than rank 4. Its peak and the two leads each
    // progress from their own original to their own echo.
    for (bar, status, count, development) in [
        (4, [4, 1, 0, 0], 0, [1, 0, 0]),
        (5, [4, 1, 1, 2], 1, [1, 0, 0]),
        (6, [4, 2, 2, 1], 2, [1, 0, 0]),
        (7, [4, 2, 0, 0], 2, [1, 0, 0]),
        (9, [4, 3, 4, 0], 3, [1, 0, 0]),
        (13, [4, 3, 4, 0], 4, [1, 1, 1]),
        (17, [4, 4, 3, 0], 5, [1, 0, 1]),
        (21, [4, 1, 5, 0], 6, [1, 0, 1]),
        (25, [4, 1, 1, 2], 7, [1, 1, 2]),
        (26, [4, 2, 2, 1], 8, [1, 1, 3]),
    ] {
        to(&mut c, (bar - 1) * BAR + 1);
        let selected = set[status[1] - 1].0;
        let now = if status[2] > 0 { selected } else { 0 };
        assert_eq!(c.repertoire_status(), status, "bar {bar}");
        assert_eq!(c.motif_status(), [1, selected, 0, now, count]);
        assert_eq!(c.development_status(), development);
        assert_eq!(c.midi_status()[2..4], [0, 0]);
        if bar == 17 || bar == 21 {
            assert_eq!(c.evolution_status()[2], if bar == 17 { 4 } else { 5 });
        }
    }
    to(&mut c, 26 * BAR);
    let take = Take::parse(&c.take().unwrap().json().unwrap()).unwrap();
    assert_eq!(take.monitor_count(), 0);
    for (first, echo, original) in [(5, 25, set[0].1), (6, 26, set[1].1), (9, 13, set[2].1)] {
        assert_eq!(row(&take, first), original);
        assert_ne!(row(&take, echo), original);
        assert_eq!(row(&take, echo)[..3], original[..3]);
    }
    let fragment = row(&take, 17);
    assert_eq!(fragment[..2], set[3].1[..2]);
    assert!(matches!(
        fragment[2],
        Step::Note {
            pitch: 57,
            gate: 5,
            slide: false,
            ..
        }
    ));
    assert_eq!(fragment[3..], [Step::Rest; 13]);
    assert_eq!(row(&take, 21), set[0].1);
}

#[test]
fn smaller_repertoires_share_roles_and_ties_preserve_rank() {
    let [lead, reply, heavy, light] = repertoire();
    for (set, n, peak, breakdown) in [
        ([lead, reply, heavy, light], 2, 1, 2),
        ([lead, heavy, light, reply], 3, 2, 3),
        ([heavy, light, lead, reply], 4, 4, 3),
    ] {
        let backing = Score::parse(SOURCE).unwrap().arrange(0, &[7; 17]).unwrap();
        let mut c = start(5, backing);
        c.remember_set(&set[..n]).unwrap();
        for bar in [9, 13] {
            to(&mut c, (bar - 1) * BAR + 1);
            assert_eq!(c.repertoire_status(), [n, peak, 4, 0]);
            assert_eq!(c.development_status(), [0; 3]);
        }
        to(&mut c, 17 * BAR);
        assert_eq!(c.repertoire_status(), [n, breakdown, 3, 0]);
        let take = c.take().unwrap();
        assert_eq!(row(&take, 9), set[peak - 1].1);
        assert_eq!(row(&take, 13), set[peak - 1].1);
        assert_eq!(row(&take, 17)[3..], [Step::Rest; 13]);
    }
}

#[test]
fn a_blocked_repertoire_answer_expires_and_its_variation_waits() {
    for case in ["call", "pickup", "fill", "reserved", "forget"] {
        // Sustained busy input keeps the same personality for the next
        // four-bar phrase unless the player adds a fresh call.
        let backing = Score::parse(SOURCE).unwrap().arrange(0, &[2; 10]).unwrap();
        let mut c = start(8, backing);
        c.remember_set(&repertoire()[..2]).unwrap();
        to(&mut c, 4 * BAR + 1);
        assert_eq!(c.repertoire_status(), [2, 1, 1, 2]);
        match case {
            "fill" => c.queue(Cue::Fill(3)).unwrap(),
            "reserved" => c.answer(1, &[score().patterns()[1].steps]).unwrap(),
            "forget" => c.midi_mode(2).unwrap(),
            _ => {
                if case == "pickup" {
                    to(&mut c, 5 * BAR - 100);
                }
                c.midi_event(c.position(), 0x90, 45, 105).unwrap();
                c.midi_event(c.position(), 0x80, 45, 0).unwrap();
            }
        }
        for bar in 6..=8 {
            to(&mut c, (bar - 1) * BAR + 1);
            assert_eq!(c.repertoire_status()[2..], [0, 0], "{case}");
            assert_eq!(c.motif_status()[3..], [0, usize::from(case != "forget")]);
            if bar == 6 {
                match case {
                    "fill" => assert_eq!(c.pattern(), 3),
                    "reserved" => assert_eq!(c.answering(), Some((1, 0))),
                    "call" => assert_eq!(c.midi_status()[2], 2),
                    "forget" => assert_eq!(c.repertoire_status(), [0; 4]),
                    _ => {}
                }
            }
        }
        if case == "reserved" {
            to(&mut c, 8 * BAR + 1);
            assert_eq!(c.repertoire_status(), [2, 1, 1, 2]);
            assert_eq!(c.development_status(), [1, 1, 1]);
            to(&mut c, 9 * BAR + 1);
            assert_eq!(c.repertoire_status(), [2, 2, 2, 1]);
            assert_eq!(c.development_status(), [1, 0, 1]);
        }
    }
}

#[test]
fn repertoire_needs_two_safe_bars_and_yields_to_a_held_player() {
    for case in ["end", "rest", "landing", "held", "one slot"] {
        let mut backing = score();
        let mut set = repertoire();
        match case {
            "end" => backing = backing.arrange(backing.revision(), &[7; 5]).unwrap(),
            "rest" => {
                backing = backing
                    .arrange(backing.revision(), &[7, 7, 7, 7, 7, 2, 7])
                    .unwrap();
                backing = backing
                    .write_cell(backing.revision(), 2, 1, Step::Rest)
                    .unwrap();
            }
            "landing" => set[0].1.rotate_right(1),
            "one slot" => {
                while backing.patterns().len() < 63 {
                    backing = backing.copy_pattern(backing.revision(), 7).unwrap();
                }
            }
            _ => {}
        }
        let mut c = start(8, backing);
        c.remember_set(&set).unwrap();
        to(&mut c, 2 * BAR + 1);
        match case {
            "landing" => c.queue(Cue::Fill(4)).unwrap(),
            "held" => c.midi_event(c.position(), 0x91, 45, 99).unwrap(),
            _ => {}
        }
        to(&mut c, 4 * BAR + 1);
        assert_eq!(c.repertoire_status(), [4, 1, 0, 0], "{case}");
        assert_eq!(c.motif_status(), [1, 9, 0, 0, 0]);
        if case == "one slot" {
            assert_eq!(c.evolution_status()[3], 2);
        }
        if case != "end" {
            to(&mut c, 5 * BAR + 1);
            assert_eq!(c.motif_status()[4], 0);
        }
    }
}

#[test]
fn a_pair_of_live_statements_replaces_the_entire_repertoire() {
    let mut c = start(8, score());
    let mut set = repertoire();
    set[0].0 = 1;
    c.remember_set(&set).unwrap();
    for bar in [1, 5] {
        for (offset, pitch) in [(0, 38), (10_000, 45), (40_000, 41)] {
            let at = (bar - 1) * BAR + offset;
            to(&mut c, at);
            let note = if bar == 1 { pitch } else { pitch + 12 };
            c.midi_event(at, 0x90, note, 89).unwrap();
            to(&mut c, at + 1000);
            c.midi_event(at + 1000, 0x80, note, 0).unwrap();
        }
        if bar == 1 {
            to(&mut c, 4 * BAR + 1);
            assert_eq!(c.repertoire_status(), [4, 1, 1, 2]);
            assert_eq!(c.motif_status(), [1, 1, 0, 1, 1]);
        }
    }
    to(&mut c, 5 * BAR + 1);
    assert!(!c.imported_status());
    assert_eq!(c.repertoire_status(), [0; 4]);
    assert_eq!(c.motif_status(), [1, 1, 2, 0, 1]);
    assert_eq!(c.midi_status()[2], 2);
    assert!(c.remember_set(&set).is_err());
}

#[test]
fn importing_requires_memory_and_a_complete_standalone_figure() {
    let mut c = start(8, score());
    let row = saved_figure();
    for mode in [0, 1, 3, 4] {
        c.midi_mode(mode).unwrap();
        assert!(c.remember(1, row).is_err());
        assert!(!c.imported_status());
    }
    c.midi_mode(8).unwrap();
    for bar in [0, 257, usize::MAX] {
        assert!(c.remember(bar, row).is_err());
    }
    let note = |pitch, gate, slide| Step::Note {
        pitch,
        gate,
        accent: true,
        slide,
    };
    for (i, invalid) in [
        (0, Step::Tie),
        (7, Step::Tie),
        (2, Step::Rest), // no landing for the opening slide
        (8, Step::Rest), // just two attacks
        (8, note(11, 8, false)),
        (8, note(97, 8, false)),
        (8, note(45, 0, false)),
        (8, note(45, 12, false)),
        (15, note(45, 8, true)),
    ] {
        let mut bad = row;
        bad[i] = invalid;
        assert!(c.remember(41, bad).is_err());
    }
    let mut outgoing = row;
    outgoing[14] = note(45, 8, true);
    outgoing[15] = Step::Tie;
    assert!(c.remember(41, outgoing).is_err());
    assert!(c.remember(41, [note(45, 8, false); 16]).is_err());
    assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
    c.remember(256, row).unwrap();
    assert!(c.remember(2, row).is_err());
    assert!(c.imported_status());
    assert_eq!(c.motif_status(), [1, 256, 0, 0, 0]);
    c.midi_mode(2).unwrap();
    assert!(c.space() && !c.imported_status());
    assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
    c.remember(41, row).unwrap();
    c.midi_mode(0).unwrap();
    assert!(!c.imported_status());
    c.midi_mode(5).unwrap();
    assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
    c.remember(41, row).unwrap();
    c.stop();
    assert!(!c.imported_status());
    assert!(c.remember(41, row).is_err());
}

#[test]
fn imported_return_and_development_do_not_register_as_played_calls() {
    let backing = Score::parse(SOURCE).unwrap().arrange(0, &[7; 24]).unwrap();
    let mut c = start(8, backing);
    c.remember(41, saved_figure()).unwrap();
    to(&mut c, 8 * BAR);
    assert_eq!(c.motif_status(), [1, 41, 0, 0, 0]);
    c.fill(&mut [0.; 1]);
    assert_eq!(c.motif_status(), [1, 41, 0, 41, 1]);
    assert_eq!(c.development_status(), [1, 0, 0]);
    to(&mut c, 20 * BAR + 1);
    assert!(c.imported_status());
    assert_eq!(c.midi_status(), [1, 0, 0, 0, 0, 0, 0, 0]);
    assert_eq!(c.motif_status(), [1, 41, 0, 41, 2]);
    assert_eq!(c.development_status(), [1, 1, 1]);
    c.stop();
    c.fill(&mut [0.; 256]);
    let take = Take::parse(&c.take().unwrap().json().unwrap()).unwrap();
    assert_eq!(take.monitor_count(), 0);
    assert_eq!(row(&take, 9), saved_figure());
    assert_ne!(row(&take, 21), saved_figure());
}

#[test]
fn a_saved_bar_and_a_live_bar_with_the_same_number_have_independent_cycles() {
    let backing = Score::parse(SOURCE).unwrap().arrange(0, &[7; 20]).unwrap();
    let mut c = start(7, backing);
    c.remember(1, saved_figure()).unwrap();
    // The first live statement matches the saved contour one octave down.
    // The import must still own the first launch without a fabricated vote.
    for bar in [1, 11] {
        for (offset, pitch) in [(0, 38), (10_000, 45), (40_000, 41)] {
            let at = (bar - 1) * BAR + offset;
            to(&mut c, at);
            c.midi_event(at, 0x90, pitch, 85).unwrap();
            to(&mut c, at + 1000);
            c.midi_event(at + 1000, 0x80, pitch, 0).unwrap();
        }
        if bar == 1 {
            to(&mut c, 8 * BAR + 1);
            assert!(c.imported_status());
            assert_eq!(c.motif_status(), [1, 1, 0, 1, 1]);
        }
    }
    to(&mut c, 11 * BAR + 1);
    assert!(!c.imported_status());
    assert_eq!(c.motif_status(), [1, 1, 2, 0, 1]);
    assert!(c.remember(41, saved_figure()).is_err());
    to(&mut c, 12 * BAR);
    c.set([Some(190.), None, None, None, None]).unwrap();
    to(&mut c, 15 * BAR + 1);
    c.set([Some(1300.), None, None, None, None]).unwrap();
    to(&mut c, 16 * BAR + 1);
    assert_eq!(c.motif_status(), [1, 1, 2, 1, 2]);
    assert_eq!(c.development_status(), [1, 0, 0]);
    c.stop();
    c.fill(&mut [0.; 256]);
    let take = c.take().unwrap();
    assert_eq!(row(&take, 9), saved_figure());
    let live = row(&take, 17);
    assert!(matches!(
        live[0],
        Step::Note {
            pitch: 38,
            slide: false,
            ..
        }
    ));
    assert_eq!(live[1], Step::Rest);
}

#[test]
fn recall_preserves_the_first_calls_pitch_gate_accent_slide_and_ties() {
    let mut c = start(6, score());
    teach(&mut c, 0);
    to(&mut c, 8 * BAR);
    assert_eq!(c.motif_status(), [1, 1, 2, 0, 0]);
    c.fill(&mut [0.; 1]);
    assert_eq!(c.motif_status(), [1, 1, 2, 1, 1]);
    assert_eq!(c.space_saved(), 0);
    assert_eq!(&c.midi_status()[2..4], &[0, 2]);
    to(&mut c, 9 * BAR + 1);
    assert_eq!(c.motif_status(), [1, 1, 2, 0, 1]);
    assert_eq!(c.midi_status()[3], 2);
    c.stop();
    assert_eq!(c.motif_status(), [0; 5]);
    c.fill(&mut [0.; 256]);
    let take = Take::parse(&c.take().unwrap().json().unwrap()).unwrap();
    let mut expected = [Step::Rest; 16];
    for (step, pitch, gate, accent, slide) in [
        (0, 38, 11, true, true),
        (2, 45, 6, false, false),
        (8, 41, 6, true, false),
    ] {
        expected[step] = Step::Note {
            pitch,
            gate,
            accent,
            slide,
        };
    }
    expected[1] = Step::Tie;
    assert_eq!(row(&take, 9), expected);
    assert_eq!(take.monitor_count(), 12);
}

#[test]
fn a_breakdown_defers_the_motif_until_the_pickup_has_a_safe_landing() {
    let mut c = start(5, score());
    teach(&mut c, 0);
    to(&mut c, 4 * BAR);
    c.set([Some(1500.), None, None, None, None]).unwrap();
    to(&mut c, 6 * BAR);
    c.set([Some(90.), None, None, None, None]).unwrap();
    to(&mut c, 8 * BAR + 1);
    assert_eq!(c.evolution_status()[2], 4);
    assert_eq!(c.motif_status(), [1, 1, 2, 0, 0]);
    to(&mut c, 12 * BAR + 1);
    assert_eq!(c.evolution_status()[2], 5);
    assert_eq!(c.motif_status(), [1, 1, 2, 1, 1]);
    to(&mut c, 14 * BAR);
    let take = c.take().unwrap();
    assert!(matches!(row(&take, 12)[15], Step::Note { slide: true, .. }));
    assert!(matches!(row(&take, 13)[0], Step::Note { pitch: 38, .. }));
}

#[test]
fn fresh_input_manual_control_and_unsafe_landings_win_without_spending_a_return() {
    for case in [
        "call", "pickup", "held", "fill", "reserved", "slide", "full",
    ] {
        let mut backing = score();
        if case == "full" {
            while backing.patterns().len() < 64 {
                backing = backing.copy_pattern(backing.revision(), 7).unwrap();
            }
        }
        let mut c = start(5, backing);
        // A syncopated entrance cannot catch a slide out of pattern 4.
        teach(&mut c, if case == "slide" { 5200 } else { 0 });
        to(&mut c, 6 * BAR + 1);
        match case {
            "held" => c.midi_event(c.position(), 0x90, 42, 95).unwrap(),
            "slide" => c.queue(Cue::Fill(4)).unwrap(),
            _ => {}
        }
        to(&mut c, 7 * BAR + 1);
        match case {
            "call" => {
                c.midi_event(c.position(), 0x90, 39, 127).unwrap();
                c.midi_event(c.position(), 0x90, 39, 0).unwrap();
            }
            "pickup" => {
                to(&mut c, 8 * BAR - 100);
                c.midi_event(c.position(), 0x90, 41, 100).unwrap();
                c.midi_event(c.position(), 0x90, 41, 0).unwrap();
            }
            "fill" => c.queue(Cue::Fill(3)).unwrap(),
            "reserved" => c.answer(1, &[score().patterns()[1].steps]).unwrap(),
            _ => {}
        }
        to(&mut c, 8 * BAR + 1);
        assert_eq!(c.motif_status(), [1, 1, 2, 0, 0], "{case}");
        match case {
            "fill" => assert_eq!(c.pattern(), 3),
            "reserved" => assert_eq!(c.answering(), Some((1, 0))),
            "full" => assert_eq!(c.evolution_status()[3], 2),
            "call" => assert_eq!(c.midi_status()[2], 2),
            _ => {}
        }
    }
}

#[test]
fn forget_keeps_the_route_and_clears_both_forms_of_memory() {
    for mode in [5, 6, 7, 8] {
        let mut c = start(mode, score());
        teach(&mut c, 0);
        assert!(c.midi_mode(9).is_err());
        assert_eq!(c.motif_status(), [1, 1, 2, 0, 0]);
        c.midi_mode(2).unwrap();
        assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
        assert_eq!(c.midi_status()[3], 0);
        assert!(c.direct());
        assert_eq!(c.space(), matches!(mode, 6 | 8));
        assert_eq!(c.development_status(), [usize::from(mode >= 7), 0, 0]);
        to(&mut c, 8 * BAR + 1);
        assert_eq!(c.motif_status(), [1, 0, 0, 0, 0]);
        for mode in [3, 4, 1, 0] {
            c.midi_mode(mode).unwrap();
            assert_eq!(c.motif_status(), [0; 5]);
            assert_eq!(c.development_status(), [0; 3]);
        }
    }
}

#[test]
fn a_manual_fill_defers_the_first_echo_without_spending_it_or_changing_the_hook() {
    let backing = Score::parse(SOURCE).unwrap().arrange(0, &[7; 26]).unwrap();
    let mut c = start(8, backing);
    teach(&mut c, 0);
    to(&mut c, 8 * BAR + 1);
    assert_eq!(c.motif_status(), [1, 1, 2, 1, 1]);
    assert_eq!(c.development_status(), [1, 0, 0]);
    // Hold the build through the second entrance and reserve it manually.
    to(&mut c, 12 * BAR);
    c.set([Some(190.), None, None, None, None]).unwrap();
    to(&mut c, 15 * BAR + 1);
    c.set([Some(1300.), None, None, None, None]).unwrap();
    c.queue(Cue::Fill(3)).unwrap();
    to(&mut c, 16 * BAR + 1);
    assert_eq!(c.evolution_status()[2], 2);
    assert_eq!(c.pattern(), 3);
    assert_eq!(c.motif_status(), [1, 1, 2, 0, 1]);
    assert_eq!(c.development_status(), [1, 0, 0]);
    to(&mut c, 24 * BAR);
    let mut printed = vec![0.; BAR as usize];
    for block in printed.chunks_mut(128) {
        c.fill(block);
    }
    assert_eq!(c.motif_status(), [1, 1, 2, 1, 2]);
    assert_eq!(c.development_status(), [1, 1, 1]);
    c.midi_mode(2).unwrap();
    assert!(c.space());
    assert_eq!(c.development_status(), [1, 0, 0]);
    c.stop();
    c.fill(&mut [0.; 256]);
    assert_eq!(c.development_status(), [0; 3]);
    let take = Take::parse(&c.take().unwrap().json().unwrap()).unwrap();
    let theme = row(&take, 9);
    let echo = row(&take, 25);
    assert_eq!(&theme[..9], &echo[..9]);
    assert!(echo[9..].iter().any(|s| matches!(s, Step::Note { .. })));
    let mut replay = Chain::replay(&take, 48000).unwrap();
    to(&mut replay, 24 * BAR);
    for block in printed.chunks(512) {
        let mut pcm = [0.; 512];
        replay.fill(&mut pcm[..block.len()]);
        assert!(
            pcm.iter()
                .zip(block)
                .all(|(a, b)| a.to_bits() == b.to_bits())
        );
    }
}
