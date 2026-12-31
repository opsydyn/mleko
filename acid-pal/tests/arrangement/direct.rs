//! Direct keeps the human performance on the render clock while Astra
//! interprets the incoming timestamps on the swung sequence grid.
use super::{SOURCE, Score, Step};
use acid_pal::{
    score::proposal::Personality::*,
    studio::{Take, chain::Chain},
};
use serde_json::{Value, json};

const RATE: u32 = 48_000;
const BAR: usize = 80_000;

fn start() -> Chain {
    let score = Score::parse(SOURCE).unwrap().arrange(0, &[7; 3]).unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), RATE, true).unwrap();
    assert!(c.midi_mode(3).is_err());
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(3).unwrap();
    assert!(c.direct());
    c
}

fn play(c: &mut Chain, audio: &mut [f32], end: usize) {
    for block in audio[c.position() as usize..end].chunks_mut(128) {
        c.fill(block);
    }
    assert_eq!(c.position() as usize, end);
}

fn check_replay(c: &mut Chain, live: &[f32]) -> Take {
    let saved = c.take().unwrap().json().unwrap();
    let take = Take::parse(&saved).unwrap();
    assert_eq!(take.frames() as usize, live.len());
    let mut replay = Chain::replay(&take, RATE).unwrap();
    assert!(replay.midi_mode(3).is_err());
    let mut got = vec![0.; live.len()];
    for block in got.chunks_mut(509) {
        replay.fill(block);
    }
    assert!(replay.finished());
    let mismatch = got
        .iter()
        .zip(live)
        .position(|(a, b)| a.to_bits() != b.to_bits());
    assert_eq!(mismatch, None, "first different replay frame");
    take
}

fn part(take: &Take, part: usize) -> Vec<f32> {
    let (mut output, mut panel) = take.replay_part(RATE, 1, part).unwrap();
    let mut audio = vec![0.; panel.frames as usize];
    for block in audio.chunks_mut(512) {
        output.fill(block);
    }
    assert!(panel.read().finished);
    audio
}

#[test]
fn jam_moves_the_emphasis_with_the_player_and_replays_both_replies() {
    let passes = [1, 2].map(|emphasis| {
        let mut c = start();
        c.midi_mode(8).unwrap(); // Jam with Astra: Direct, Space, Memory and Develop.
        let mut live = vec![0.; 3 * BAR];
        for (n, pitch) in [36, 43, 51, 39].into_iter().enumerate() {
            let at = n * BAR / 4;
            play(&mut c, &mut live, at);
            let velocity = if n == emphasis { 96 } else { 95 };
            c.midi_event(c.position(), 0x90, pitch, velocity).unwrap();
            play(&mut c, &mut live, at + 2600);
            c.midi_event(c.position(), 0x80, pitch, 0).unwrap();
        }
        play(&mut c, &mut live, BAR + 1);
        assert_eq!(c.midi_status()[2], 2);
        play(&mut c, &mut live, 3 * BAR);
        let take = check_replay(&mut c, &live);
        let score = take.score();
        let answer = score.patterns()[score.order()[1] - 1].steps;
        let attacks: Vec<_> = answer
            .iter()
            .enumerate()
            .filter_map(|(i, step)| match step {
                Step::Note { pitch, accent, .. } => Some((i + 1, *pitch, *accent)),
                _ => None,
            })
            .collect();
        (attacks, part(&take, 1))
    });
    let [(second, a), (third, b)] = passes;
    assert_ne!(second, third);
    assert_eq!(
        second,
        [
            (2, 36, false),
            (6, 43, true),
            (10, 51, false),
            (14, 39, false)
        ]
    );
    assert_eq!(
        third,
        [
            (2, 36, false),
            (6, 43, false),
            (10, 51, true),
            (14, 39, false)
        ]
    );
    assert!(
        a[..BAR] == b[..BAR],
        "Astra changed before hearing the call"
    );
    assert!(
        a[BAR..2 * BAR] != b[BAR..2 * BAR],
        "Astra's replies sound identical"
    );
}

#[test]
fn direct_plays_off_grid_and_astra_answers_on_the_next_downbeat() {
    let mut c = start();
    let mut live = vec![0.; 3 * BAR];
    // 2550 is just before the swung midpoint (2600), while the actual
    // render cursor has passed it. The signature should still be step 1.
    let attack = 2707;
    play(&mut c, &mut live, attack);
    c.midi_event(2550, 0x91, 53, 96).unwrap();
    play(&mut c, &mut live, 4001);
    c.set([Some(1380.), Some(0.9), None, None, None]).unwrap();
    play(&mut c, &mut live, 7007);
    c.midi_event(6800, 0x81, 53, 41).unwrap();
    play(&mut c, &mut live, BAR + 1);
    assert_eq!(&c.midi_status()[2..6], &[2, 1, 1, 100]);
    play(&mut c, &mut live, 2 * BAR + 17);
    assert_eq!(c.midi_status()[2], 0);
    // No answer slot remains, but the final bar is still playable.
    c.midi_event(c.position(), 0x90, 48, 90).unwrap();
    assert_eq!(c.monitor_key(), 48);
    assert_eq!(c.midi_status()[1], 0);
    play(&mut c, &mut live, 3 * BAR);
    assert_eq!(live.last(), Some(&0.));
    assert_eq!(c.monitor_key(), 0);
    let take = check_replay(&mut c, &live);
    assert_eq!(take.monitor_count(), 3);
    let answer = &take.score().patterns()[take.score().order()[1] - 1].steps;
    assert!(
        answer
            .iter()
            .filter(|s| matches!(s, Step::Note { pitch: 53, .. }))
            .count()
            > 1
    );

    let player = part(&take, 2);
    let astra = part(&take, 1);
    assert!(player[..attack].iter().all(|&s| s == 0.));
    assert!(player[attack..attack + 128].iter().any(|&s| s.abs() > 1e-6));
    assert_eq!(&live[..attack], &astra[..attack]);
    assert_eq!(&live[10_000..2 * BAR], &astra[10_000..2 * BAR]);
    for i in 3000..7007 {
        assert!((live[i] - (0.46 * astra[i] + 0.54 * player[i])).abs() < 1e-6);
    }
    assert!(take.replay_part(RATE, 1, 3).is_err());
    // Removing the monitor log yields a legacy take. Its full mix must be
    // the original backing track, including the performer's knob changes.
    let mut doc: Value = serde_json::from_str(&take.json().unwrap()).unwrap();
    assert_eq!(doc["monitor"][0]["frame"], attack);
    doc.as_object_mut().unwrap().remove("monitor");
    let legacy = Take::parse(&doc.to_string()).unwrap();
    assert_eq!(legacy.monitor_count(), 0);
    assert!(astra == part(&legacy, 0));
}

#[test]
fn stale_attacks_are_silent_but_late_releases_reach_the_player() {
    let mut c = start();
    c.fill(&mut vec![0.; BAR + 1024]);
    assert!(c.midi_event(100, 0x90, 41, 74).is_err());
    assert_eq!(c.monitor_key(), 0);
    let now = c.position();
    c.midi_event(now, 0x92, 40, 80).unwrap();
    assert!(c.midi_event(now - 1, 0x90, 45, 127).is_err());
    assert!(c.midi_event(now + 1, 0x90, 44, 127).is_err());
    assert_eq!(c.monitor_key(), 40);
    c.fill(&mut [0.; 128]);
    assert!(c.midi_event(now - 2, 0x92, 40, 0).is_err());
    assert_eq!(c.monitor_key(), 0);
    assert_eq!(c.midi_status()[7], 4);
    c.fill(&mut [0.; 3072]);
    c.stop();
    c.fill(&mut [0.; 512]);
    assert_eq!(c.take().unwrap().monitor_count(), 2);
}

#[test]
fn forget_reroute_cut_and_stop_release_keys_and_replay_the_fade() {
    let mut c = start();
    let mut live = vec![0.; 8000 + 240];
    for (i, mode) in [2, 1, 0].into_iter().enumerate() {
        c.midi_event(c.position(), 0x90, 41, 88).unwrap();
        play(&mut c, &mut live, 1000 * (i + 1));
        c.midi_mode(mode).unwrap();
        assert_eq!(c.monitor_key(), 0);
        assert_eq!(c.direct(), mode == 2);
        assert_eq!(c.midi_status()[1], 0);
        if mode == 1 {
            c.midi_event(c.position(), 0x90, 55, 97).unwrap();
            assert_eq!(c.monitor_key(), 0);
        }
        if !c.direct() {
            c.midi_mode(3).unwrap();
        }
    }
    c.midi_event(c.position(), 0x90, 45, 90).unwrap();
    play(&mut c, &mut live, 5000);
    c.cut_answers();
    assert!(!c.direct());
    assert_eq!(c.monitor_key(), 0);
    c.evolve([Industrial, Hypnotic, PeakTime]).unwrap();
    c.midi_mode(3).unwrap();
    c.midi_event(c.position(), 0x90, 48, 110).unwrap();
    play(&mut c, &mut live, 8000);
    c.stop();
    assert_eq!(c.monitor_key(), 0);
    assert!(c.midi_event(c.position(), 0x90, 48, 110).is_err());
    play(&mut c, &mut live, 8240);
    assert_eq!(live.last(), Some(&0.));
    let take = check_replay(&mut c, &live);
    assert_eq!(take.stop_frame(), Some(8000));
    assert_eq!(take.monitor_count(), 10);
    let player = part(&take, 2);
    assert!(player[8000..8100].iter().any(|s| s.abs() > 0.001));
    assert_eq!(player.last(), Some(&0.));
}

#[test]
fn a_burst_reserves_one_all_off_and_the_take_rejects_invalid_monitor_data() {
    let mut c = start();
    for pitch in 12..76 {
        c.midi_event(0, 0x9f, pitch, 127).unwrap();
    }
    assert_eq!(c.monitor_key(), 75);
    assert!(c.midi_event(0, 0x9f, 76, 90).is_err());
    assert!(c.midi_event(0, 0x9f, 77, 90).is_err());
    assert_eq!(c.monitor_key(), 0);
    c.fill(&mut [0.; 128]);
    c.midi_event(128, 0x90, 96, 96).unwrap();
    c.fill(&mut [0.; 128]);
    c.stop();
    c.fill(&mut [0.; 512]);
    let saved = c.take().unwrap().json().unwrap();
    assert_eq!(Take::parse(&saved).unwrap().monitor_count(), 67);
    let doc: Value = serde_json::from_str(&saved).unwrap();
    assert_eq!(
        doc["monitor"][64],
        json!({"frame":0, "status":0, "pitch":0, "velocity":0})
    );
    for (i, key, value) in [
        (0, "status", 0xb0),
        (0, "pitch", 11),
        (0, "velocity", 128),
        (0, "frame", 1),
        (64, "pitch", 12),
        (66, "frame", 257),
    ] {
        let mut invalid = doc.clone();
        invalid["monitor"][i][key] = json!(value);
        assert!(Take::parse(&invalid.to_string()).is_err());
    }
    let mut crowded = doc.clone();
    crowded["monitor"][64] = doc["monitor"][0].clone();
    assert!(Take::parse(&crowded.to_string()).is_err());
}

#[test]
fn overflow_cannot_publish_a_partial_performance() {
    let mut c = start();
    for frame in 0..=16_384 {
        c.midi_event(frame, 0x90, 42, 90).unwrap();
        c.fill(&mut [0.]);
    }
    c.stop();
    c.fill(&mut [0.; 512]);
    assert!(c.finished());
    assert!(c.take().is_err());
}

#[test]
fn punching_a_lane_keeps_the_performer_and_resampling_preserves_onset_time() {
    let mut live = vec![0.; 3 * BAR];
    let mut c = start();
    play(&mut c, &mut live, 4800);
    c.midi_event(4600, 0x90, 51, 112).unwrap();
    play(&mut c, &mut live, BAR + 1200);
    c.midi_event(c.position(), 0x80, 51, 0).unwrap();
    play(&mut c, &mut live, 3 * BAR);
    let take = check_replay(&mut c, &live);

    let mut punch = Chain::punch(&take, 1, 2, 0).unwrap();
    punch.punch_move(0, Some(1900.)).unwrap();
    let mut heard = vec![0.; 3 * BAR];
    play(&mut punch, &mut heard, 3 * BAR);
    let edited = check_replay(&mut punch, &heard);
    assert_ne!(live, heard);
    assert_eq!(part(&edited, 2), part(&take, 2));
    assert_eq!(edited.monitor_count(), 2);
    for rate in [44100, 96000] {
        let (mut solo, _panel) = edited.replay_part(rate, 2, 2).unwrap();
        let mut audio = vec![0.; (rate / 10 + 128) as usize * 2];
        solo.fill(&mut audio);
        let first = audio
            .as_chunks::<2>()
            .0
            .iter()
            .position(|s| s[0] != 0.)
            .unwrap();
        assert!((rate / 10..rate / 10 + 128).contains(&(first as u32)));
        assert!(audio.as_chunks::<2>().0.iter().all(|s| s[0] == s[1]));
    }
}

// The Mac fixture starts A just before the bar line and S D F after it.
#[test]
fn jam_hears_one_phrase_either_side_of_the_downbeat() {
    for first in [16, 15, 14] {
        let mut c = start();
        c.midi_mode(8).unwrap();
        let mut live = vec![0.; 3 * BAR];
        for (n, pitch) in [36, 38, 39, 41].into_iter().enumerate() {
            let at = (first + 4 * n) * BAR / 16;
            if n == 1 && first < 16 {
                play(&mut c, &mut live, BAR + 1);
                assert_eq!(&c.midi_status()[2..4], &[0, 0], "listen before learning");
            }
            play(&mut c, &mut live, at);
            c.midi_event(c.position(), 0x90, pitch, if n == 1 { 116 } else { 78 })
                .unwrap();
            assert_eq!(c.monitor_key(), pitch);
            play(&mut c, &mut live, at + 2100);
            c.midi_event(c.position(), 0x80, pitch, 0).unwrap();
        }
        play(&mut c, &mut live, 2 * BAR + 1);
        assert_eq!(&c.midi_status()[2..4], &[2, 1]);
        play(&mut c, &mut live, 3 * BAR);
        let take = check_replay(&mut c, &live);
        assert_eq!(take.monitor_count(), 8);
        let score = take.score();
        let row = |bar: usize| score.patterns()[score.order()[bar - 1] - 1].steps;
        if first < 16 {
            assert_eq!(row(2), [Step::Rest; 16], "no premature solo on the pickup");
        }
        let notes: Vec<_> = row(3)
            .into_iter()
            .filter_map(|step| match step {
                Step::Note { pitch, accent, .. } => Some((pitch, accent)),
                _ => None,
            })
            .collect();
        assert_eq!(
            notes,
            [(36, false), (38, true), (39, false), (41, false)],
            "first {first}"
        );
    }
}

#[test]
fn jam_yields_to_a_new_downbeat_instead_of_answering_over_it() {
    let mut c = start();
    c.midi_mode(8).unwrap();
    let mut live = vec![0.; 3 * BAR];
    for (at, pitch) in [(0, 36), (20000, 38), (40000, 41), (BAR - 800, 55)] {
        play(&mut c, &mut live, at);
        c.midi_event(c.position(), 0x90, pitch, 100).unwrap();
        play(&mut c, &mut live, at + 500);
        c.midi_event(c.position(), 0x80, pitch, 0).unwrap();
    }
    play(&mut c, &mut live, BAR + 1);
    assert_eq!(&c.midi_status()[1..4], &[1, 0, 1]);
    play(&mut c, &mut live, 3 * BAR);
    let take = check_replay(&mut c, &live);
    let score = take.score();
    let row = |i: usize| score.patterns()[score.order()[i] - 1].steps;
    assert_eq!(row(1), [Step::Rest; 16]);
    assert!(
        row(2)
            .iter()
            .any(|s| matches!(s, Step::Note { pitch: 55, .. }))
    );
    assert!(
        row(2)
            .iter()
            .all(|s| !matches!(s, Step::Note{pitch,..} if *pitch != 55))
    );
}

fn tap(c: &mut Chain, audio: &mut [f32], at: usize, pitch: u8) {
    play(c, audio, at);
    c.midi_event(c.position(), 0x90, pitch, 78).unwrap();
    play(c, audio, at + 500);
    c.midi_event(c.position(), 0x80, pitch, 0).unwrap();
}

#[test]
fn jam_yields_even_on_the_last_playable_downbeat() {
    for mode in [4, 8] {
        let mut c = start();
        c.midi_mode(mode).unwrap();
        let mut live = vec![0.; 3 * BAR];
        tap(&mut c, &mut live, BAR + 12000, 36);
        tap(&mut c, &mut live, 2 * BAR - 800, 55);
        play(&mut c, &mut live, 2 * BAR + 1);
        assert_eq!(&c.midi_status()[1..4], &[0, 0, 1]);
        play(&mut c, &mut live, 3 * BAR);
        let take = check_replay(&mut c, &live);
        let score = take.score();
        assert_eq!(
            score.patterns()[score.order()[2] - 1].steps,
            [Step::Rest; 16]
        );
    }
}

#[test]
fn jam_never_attaches_a_stale_pickup_to_a_new_idea() {
    use acid_pal::studio::chain::Cue;
    for case in [
        "gap",
        "overflow before",
        "overflow after",
        "forget",
        "fill",
        "repeat",
        "long",
    ] {
        let mut c = start();
        c.midi_mode(8).unwrap();
        let mut live = vec![0.; 3 * BAR];
        tap(&mut c, &mut live, BAR - 5000, 36);
        match case {
            "overflow before" => c.midi_overflow(),
            "fill" => c.queue(Cue::Fill(3)).unwrap(),
            _ => {}
        }
        play(&mut c, &mut live, BAR + 1);
        match case {
            "overflow after" => c.midi_overflow(),
            "forget" => c.midi_mode(2).unwrap(),
            _ => {}
        }
        let offset = match case {
            "gap" => 6,
            "repeat" => 15,
            _ => 3,
        };
        tap(&mut c, &mut live, BAR + offset * 5000, 48);
        if case == "long" {
            tap(&mut c, &mut live, 2 * BAR - 5000, 50);
        }
        play(&mut c, &mut live, 2 * BAR + 1);
        assert_eq!(c.midi_status()[2], 2, "{case}");
        play(&mut c, &mut live, 3 * BAR);
        let take = c.take().unwrap();
        let score = take.score();
        if case == "fill" {
            assert_eq!(score.order()[1], 3);
        }
        let answer = &score.patterns()[score.order()[2] - 1].steps;
        assert!(
            answer
                .iter()
                .any(|s| matches!(s, Step::Note { pitch: 48, .. })),
            "{case}"
        );
        assert!(
            answer
                .iter()
                .all(|s| !matches!(s, Step::Note { pitch: 36, .. })),
            "{case}"
        );
    }
}

#[test]
fn jam_distinguishes_a_released_pickup_from_a_slide_into_the_downbeat() {
    for overlap in [false, true] {
        let mut c = start();
        c.midi_mode(8).unwrap();
        let mut live = vec![0.; 3 * BAR];
        play(&mut c, &mut live, BAR - 5000);
        c.midi_event(c.position(), 0x90, 36, 105).unwrap();
        play(&mut c, &mut live, BAR);
        if !overlap {
            c.midi_event(c.position(), 0x80, 36, 0).unwrap();
        }
        play(&mut c, &mut live, BAR + 200);
        c.midi_event(c.position(), 0x90, 38, 78).unwrap();
        if overlap {
            c.midi_event(c.position(), 0x80, 36, 0).unwrap();
        }
        play(&mut c, &mut live, BAR + 2200);
        c.midi_event(c.position(), 0x80, 38, 0).unwrap();
        play(&mut c, &mut live, 2 * BAR + 1);
        assert_eq!(&c.midi_status()[2..4], &[2, 1]);
        assert_eq!(c.midi_status()[6], if overlap { 50 } else { 0 });
        play(&mut c, &mut live, 3 * BAR);
        check_replay(&mut c, &live);
    }
}

// Countercurrent's opening exchange. The player changes Astra's fourth
// attack on bar 3, then brings back the original idea on bar 5.
fn shared_pass(mode: u8, edit: [u8; 4], repeat: [u8; 4]) -> Take {
    let score = Score::parse(SOURCE).unwrap().arrange(0, &[7; 7]).unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), RATE, true).unwrap();
    c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
    c.midi_mode(mode).unwrap();
    let mut live = vec![0.; 7 * BAR];
    for (bar, notes) in [(0, [36, 38, 39, 41]), (2, edit), (4, repeat)] {
        for (beat, pitch) in notes.into_iter().enumerate() {
            tap(&mut c, &mut live, bar * BAR + beat * BAR / 4, pitch);
        }
    }
    play(&mut c, &mut live, 7 * BAR);
    check_replay(&mut c, &live)
}

fn notes(take: &Take, bar: usize) -> Vec<u8> {
    let score = take.score();
    let row = &score.patterns()[score.order()[bar - 1] - 1].steps;
    row.iter()
        .filter_map(|s| match *s {
            Step::Note { pitch, .. } => Some(pitch),
            _ => None,
        })
        .collect()
}

#[test]
fn shared_ending_returns_with_the_original_call_after_a_personality_change() {
    let source = [36, 38, 39, 41];
    let edited = [36, 38, 39, 43];
    let take = shared_pass(8, edited, source);
    let plain = shared_pass(6, edited, source);
    assert_eq!(notes(&take, 2), source);
    assert_eq!(notes(&plain, 2), source);
    let mut expected = notes(&plain, 6);
    let target = expected
        .iter_mut()
        .find(|p| **p % 12 == 41 % 12)
        .expect("original ending");
    *target += 2;
    assert_eq!(
        notes(&take, 6),
        expected,
        "carry the player's G through Astra's change of register"
    );
    assert_eq!(take.monitor_count(), 24);
}

#[test]
fn shared_ending_requires_a_real_answer_and_a_matching_human_turn() {
    use acid_pal::studio::chain::Cue;
    for scenario in [
        "plain",
        "transposed",
        "pickup",
        "exact echo",
        "changed opening",
        "late",
        "rhythm",
        "fill",
        "blocked repeat",
        "overflow",
        "forget",
        "space off",
        "develop off",
    ] {
        let score = Score::parse(SOURCE).unwrap().arrange(0, &[7; 7]).unwrap();
        let mut c = Chain::new(score.clone(), score.wave(), RATE, true).unwrap();
        c.evolve([Hypnotic, Psychedelic, PeakTime]).unwrap();
        c.midi_mode(match scenario {
            "space off" => 7,
            "develop off" => 6,
            _ => 8,
        })
        .unwrap();
        let mut audio = vec![0.; 7 * BAR];
        for (i, pitch) in [36, 38, 39, 41].into_iter().enumerate() {
            tap(&mut c, &mut audio, i * BAR / 4, pitch);
        }
        if scenario == "fill" {
            c.queue(Cue::Fill(3)).unwrap();
        }
        play(&mut c, &mut audio, BAR + 1);
        if scenario == "overflow" {
            c.midi_overflow();
        }
        let mut answer = [36, 38, 39, 43];
        let mut at = 2 * BAR;
        match scenario {
            "exact echo" => answer[3] = 41,
            "changed opening" => answer[1] = 40,
            "late" => at += BAR,
            "pickup" => at -= BAR / 16,
            "transposed" => {
                answer = answer.map(|p| p + 7);
                at += BAR / 16;
            }
            _ => {}
        }
        for (i, pitch) in answer.into_iter().enumerate() {
            let offset = if scenario == "rhythm" && i == 1 {
                BAR / 8
            } else {
                i * BAR / 4
            };
            tap(&mut c, &mut audio, at + offset, pitch);
        }
        play(
            &mut c,
            &mut audio,
            if scenario == "late" {
                4 * BAR + 1
            } else {
                3 * BAR + 1
            },
        );
        let learned = matches!(
            scenario,
            "plain" | "transposed" | "pickup" | "blocked repeat" | "forget"
        );
        assert_eq!(
            c.shared_status(),
            [if learned { 3 } else { 0 }, 0],
            "{scenario}"
        );
        if scenario == "forget" {
            c.midi_mode(2).unwrap();
        }
        if scenario == "late" {
            continue;
        }
        assert_eq!(
            c.motif_status()[2],
            if scenario == "exact echo" { 2 } else { 0 },
            "human votes only, {scenario}"
        );
        let transpose = if scenario == "transposed" { 5 } else { 0 };
        for (i, pitch) in [36, 38, 39, 41].into_iter().enumerate() {
            tap(&mut c, &mut audio, 4 * BAR + i * BAR / 4, pitch + transpose);
        }
        if scenario == "blocked repeat" {
            c.queue(Cue::Fill(3)).unwrap();
        }
        play(&mut c, &mut audio, 5 * BAR + 1);
        let edit = if learned && scenario != "forget" {
            3
        } else {
            0
        };
        assert_eq!(
            c.shared_status(),
            [
                edit,
                if scenario == "blocked repeat" {
                    0
                } else {
                    edit
                }
            ],
            "{scenario}"
        );
        play(&mut c, &mut audio, 6 * BAR + 1);
        assert_eq!(c.shared_status()[1], 0);
        play(&mut c, &mut audio, 7 * BAR);
        let take = c.take().unwrap();
        if scenario == "blocked repeat" {
            assert_eq!(take.score().order()[5], 3);
        } else if edit != 0 {
            assert!(
                notes(&take, 6)
                    .iter()
                    .any(|&p| p % 12 == (43 + transpose) % 12),
                "{scenario}"
            );
        }
    }
}

#[test]
fn shared_motifs_follow_the_answer_as_played_instead_of_the_input_grid() {
    use acid_pal::studio::chain::bridge;
    let score = Score::parse(SOURCE).unwrap().arrange(0, &[7; 5]).unwrap();
    let mut c = Chain::new(score.clone(), score.wave(), RATE, true).unwrap();
    c.evolve([Psychedelic, Hypnotic, PeakTime]).unwrap();
    c.midi_mode(8).unwrap();
    let mut live = vec![0.; 5 * BAR];
    for (beat, pitch) in [36, 38, 39, 41].into_iter().enumerate() {
        tap(&mut c, &mut live, beat * BAR / 4, pitch);
    }
    play(&mut c, &mut live, BAR + 1);
    let mut packet = [0.; 90];
    bridge::snapshot(&mut c, &mut packet);
    let mut answer: Vec<_> = packet[32..48]
        .iter()
        .enumerate()
        .filter_map(|(tick, &step)| (step > 1.).then_some((tick, step as u16 as u8)))
        .collect();
    assert_eq!(answer.len(), 5, "Psychedelic plays an extra note");
    assert_eq!(answer[0].1, 48, "the pickup has moved up an octave");
    answer.last_mut().unwrap().1 += 2;
    for (tick, pitch) in answer {
        tap(&mut c, &mut live, 2 * BAR + tick * BAR / 16, pitch);
    }
    play(&mut c, &mut live, 3 * BAR + 1);
    bridge::snapshot(&mut c, &mut packet);
    assert_eq!(&packet[30..32], &[3., 0.]);
    assert_eq!(c.motif_status()[2], 0);
    play(&mut c, &mut live, 5 * BAR);
    check_replay(&mut c, &live);
}
