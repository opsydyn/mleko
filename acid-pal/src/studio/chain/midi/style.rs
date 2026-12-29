//! Eight human calls, expressed as sixteenth-note patterns. No audio, MIDI
//! device identity or pitches survive here after an exchange.
use crate::score::{Step, proposal::Personality};

type Row = [Step; 16];

#[derive(Default, Clone, Copy)]
struct Pulse {
    attacks: u16,
    accents: u16,
    legato: u16,
    gates: usize,
}

impl Pulse {
    fn read(row: &Row) -> Self {
        let mut pulse = Self::default();
        for (i, step) in row.iter().enumerate() {
            if let Step::Note {
                accent,
                slide,
                gate,
                ..
            } = *step
            {
                pulse.attacks |= 1 << i;
                pulse.accents |= u16::from(accent) << i;
                let connected = slide || row.get(i + 1) == Some(&Step::Tie);
                pulse.legato |= u16::from(connected) << i;
                pulse.gates += usize::from(gate);
            }
        }
        pulse
    }
}

#[derive(Default)]
pub(super) struct Style {
    bars: [Pulse; 8],
    next: usize,
}

impl Style {
    pub(super) fn learn(&mut self, call: &Row) {
        let pulse = Pulse::read(call);
        if pulse.attacks != 0 {
            self.bars[self.next] = pulse;
            self.next = (self.next + 1) % self.bars.len();
        }
    }

    pub(super) fn stats(&self) -> [usize; 4] {
        let mut weight = [0; 16];
        let (mut bars, mut hits, mut accents, mut legato) = (0, 0, 0, 0);
        for b in self.bars {
            bars += usize::from(b.attacks != 0);
            hits += b.attacks.count_ones() as usize;
            accents += b.accents.count_ones() as usize;
            legato += b.legato.count_ones() as usize;
            for (i, w) in weight.iter_mut().enumerate() {
                // An extra attack beats even eight accent votes.
                *w += 9 * ((b.attacks >> i) & 1) + ((b.accents >> i) & 1);
            }
        }
        if hits == 0 {
            return [0; 4];
        }
        let step = (0..16).rev().max_by_key(|&i| weight[i]).unwrap();
        [bars, step + 1, 100 * accents / hits, 100 * legato / hits]
    }

    pub(super) fn response(&self, call: &Row, voice: Personality) -> Row {
        use Personality::*;
        let mut row = [Step::Rest; 16];
        let pulse = Pulse::read(call);
        if pulse.attacks == 0 {
            return row;
        }
        // Follow the player's attack spacing, keeping each style's gesture
        // intact. Shorten replies to a crowded call. All offsets are cyclic.
        let relative = pulse.attacks.rotate_right(pulse.attacks.trailing_zeros());
        let interval = (relative & !1).trailing_zeros();
        let gap = if (2..=6).contains(&interval) {
            interval
        } else {
            4
        };
        let pair = 1 | 1u16 << gap;
        let busy = pulse.attacks.count_ones() >= 9;
        let (shape, gate, phase) = match voice {
            Hypnotic => (if busy { pair } else { pair | pair << 8 }, 10, 0),
            Industrial => (if busy { 0x49 } else { 0x4949 }, 2, 0), // 3 + 3 + 2
            Psychedelic => (3 | 1 << gap | if busy { 0 } else { pair << 8 }, 10, 3),
            PeakTime => (3 | if busy { 3 << 8 } else { 3 << gap | 3 << 8 }, 5, 2),
        };
        let [bars, anchor, accents, legato] = self.stats();
        let start = self.placement(call, shape, phase, voice, if bars > 1 { anchor } else { 0 });
        let attacks = shape.rotate_left(start);
        let mut pitches = call
            .iter()
            .filter_map(|step| match step {
                Step::Note { pitch, .. } => Some(*pitch),
                _ => None,
            })
            .cycle()
            .peekable();
        let count: usize = self
            .bars
            .iter()
            .map(|b| b.attacks.count_ones() as usize)
            .sum();
        let mean_gate = self.bars.iter().map(|b| b.gates).sum::<usize>() / count.max(1);
        let gate = ((2 * gate + mean_gate + 1) / 3) as u8;

        let mut n = 0;
        for offset in 0..16 {
            if shape & (1 << offset) == 0 {
                continue;
            }
            let i = (start as usize + offset) % 16;
            let mut pitch = pitches.next().expect("there is a sounding call");
            let octave = |p| if p <= 84 { p + 12 } else { p - 12 };
            match voice {
                Industrial if pitch >= 48 => pitch -= 12,
                // An octave already in the call should glide between the
                // played notes. Raising its pickup would flatten the slide.
                Psychedelic if n == 0 && pitches.peek() != Some(&octave(pitch)) => {
                    pitch = octave(pitch);
                }
                PeakTime if n % 2 == 1 => pitch = octave(pitch),
                _ => {}
            }
            let strong = match voice {
                Hypnotic => n == 0 && accents > 0,
                Industrial | PeakTime => n % 2 == 0,
                Psychedelic => n == 1,
            };
            let accent = strong || ((n + 1) * accents / 100 > n * accents / 100);
            let next = i < 15 && attacks & (1 << (i + 1)) != 0;
            let connected = legato >= 40 && n % 2 == 0;
            let slide = next && (connected || (voice == Psychedelic && n == 0));
            row[i] = Step::Note {
                pitch,
                gate,
                accent,
                slide,
            };
            if connected && !next && i < 15 && voice != Industrial {
                row[i + 1] = Step::Tie;
            }
            n += 1;
        }
        if row == *call
            && let Step::Note { accent, .. } = &mut row[start as usize]
        {
            *accent = !*accent;
        }
        row
    }

    fn placement(
        &self,
        call: &Row,
        shape: u16,
        phase: u32,
        voice: Personality,
        anchor: usize,
    ) -> u32 {
        let mut rests = 0u16;
        for (i, cell) in call.iter().enumerate() {
            if *cell == Step::Rest {
                rests |= 1 << i;
            }
        }
        // First seek the player's rests. Repeated onsets in earlier bars
        // pull the response towards a familiar pulse among similar choices.
        let score = |offset: &u32| {
            let attacks = shape.rotate_left(*offset);
            let gaps = (attacks & rests).count_ones();
            let repeats: u32 = self
                .bars
                .iter()
                .map(|b| (b.attacks & attacks).count_ones())
                .sum();
            let anchor_hit = *offset + 1 == anchor as u32;
            12 * gaps + repeats + 4 * u32::from(anchor_hit) + u32::from(*offset % 4 == phase)
        };
        (0..16)
            .rev()
            .filter(|&i| voice != Personality::Psychedelic || i != 15)
            .max_by_key(score)
            .unwrap()
    }
}

#[cfg(test)]
mod tests {
    use super::{Personality::*, Pulse, Row, Step, Style};
    use crate::score::{Pattern, validate_steps};

    fn note(pitch: u8, accent: bool, gate: u8) -> Step {
        Step::Note {
            pitch,
            gate,
            accent,
            slide: false,
        }
    }

    fn quarter_notes() -> Row {
        let mut bar = [Step::Rest; 16];
        for (i, p) in [36, 43, 51, 39].into_iter().enumerate() {
            bar[i * 4] = note(p, false, 6);
        }
        bar
    }

    #[test]
    fn same_call_after_two_grooves_moves_the_reply_into_different_gaps() {
        let call = quarter_notes();
        for offset in [1, 2] {
            let mut player = [Step::Rest; 16];
            player[offset] = note(42, false, 3);
            let mut style = Style::default();
            for _ in 0..7 {
                style.learn(&player);
            }
            style.learn(&call);
            let reply = style.response(&call, Hypnotic);
            assert_eq!(style.stats(), [8, offset + 1, 0, 0]);
            assert_eq!(Pulse::read(&reply).attacks, 0x1111 << offset);
            for (i, pitch) in [36, 43, 51, 39].into_iter().enumerate() {
                assert_eq!(reply[4 * i + offset], note(pitch, false, 8));
            }
        }
    }

    #[test]
    fn articulation_changes_with_human_history_and_ages_out_after_eight_calls() {
        let mut style = Style::default();
        let call = quarter_notes();
        style.learn(&[Step::Rest; 16]);
        assert_eq!(style.stats(), [0; 4]);
        let mut long = [Step::Rest; 16];
        long[1] = note(30, false, 10);
        long[2] = Step::Tie;
        long[6] = note(54, true, 11);
        if let Step::Note { slide, .. } = &mut long[6] {
            *slide = true;
        }
        long[7] = note(42, true, 10);
        for _ in 0..7 {
            style.learn(&long);
        }
        assert_eq!(style.stats(), [7, 7, 66, 66]);
        style.learn(&call);
        let learned = style.response(&call, Hypnotic);
        let pulse = Pulse::read(&learned);
        assert_ne!(pulse.accents, 0);
        assert_ne!(pulse.legato, 0);
        for _ in 0..7 {
            style.learn(&call);
        }
        assert_eq!(style.stats(), [8, 1, 0, 0]);
        let fresh = Pulse::read(&style.response(&call, Hypnotic));
        assert_eq!((fresh.accents, fresh.legato), (0, 0));
        assert!(fresh.gates < pulse.gates);
    }

    #[test]
    fn an_octave_call_keeps_the_motion_in_a_psychedelic_pickup() {
        let mut call = quarter_notes();
        call[4] = note(48, false, 3);
        let mut style = Style::default();
        style.learn(&call);
        let answer = style.response(&call, Psychedelic);
        assert!(answer.windows(2).any(|w| matches!(
            w,
            [
                Step::Note {
                    pitch: 36,
                    slide: true,
                    ..
                },
                Step::Note { pitch: 48, .. },
            ]
        )));
    }

    #[test]
    fn every_sixteenth_note_attack_mask_has_a_valid_nonliteral_reply() {
        let mut style = Style::default();
        for mask in 1..=u16::MAX {
            let call = std::array::from_fn(|i| {
                if mask & (1 << i) != 0 {
                    note(36, i % 4 == 0, 6)
                } else {
                    Step::Rest
                }
            });
            style.learn(&call);
            for voice in [Hypnotic, Industrial, Psychedelic, PeakTime] {
                let answer = style.response(&call, voice);
                validate_steps(&answer, 0).unwrap();
                assert_ne!(answer, call);
                let pattern = Pattern {
                    steps: answer,
                    cutoff_hz: 100,
                };
                assert!(pattern.outgoing_slide().is_none());
            }
        }
    }

    #[test]
    fn all_four_voices_answer_sparse_and_dense_playing_with_safe_exits() {
        let mut style = Style::default();
        let mut sparse = [Step::Rest; 16];
        sparse[15] = note(96, true, 11);
        let dense = std::array::from_fn(|i| note(if i % 2 == 0 { 12 } else { 96 }, true, 2));
        for (call, counts) in [(sparse, [4, 6, 5, 6]), (dense, [2, 3, 3, 4])] {
            style.learn(&call);
            let voices = [Hypnotic, Industrial, Psychedelic, PeakTime];
            let replies = voices.map(|voice| style.response(&call, voice));
            for (i, answer) in replies.into_iter().enumerate() {
                validate_steps(&answer, 0).unwrap();
                let pattern = Pattern {
                    steps: answer,
                    cutoff_hz: 100,
                };
                assert!(pattern.outgoing_slide().is_none());
                assert_eq!(answer, style.response(&call, voices[i]));
                assert_ne!(answer, call);
                assert!(!replies[..i].contains(&answer));
                let pulse = Pulse::read(&answer);
                assert_eq!(pulse.attacks.count_ones(), counts[i]);
                if voices[i] == Psychedelic {
                    assert_ne!(pulse.legato, 0);
                }
            }
        }
        assert_eq!(style.stats()[0], 2, "replies never become evidence");
        assert_eq!(
            style.response(&[Step::Rest; 16], PeakTime),
            [Step::Rest; 16]
        );
    }
}
