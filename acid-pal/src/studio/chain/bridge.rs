//! Shared, allocation-free transport protocol for the AudioWorklet and CPAL.
//! Each host owns the lifetime of its Chain and its packet scratch space.
use super::{Chain, Cue, Holds, Step};

pub fn cue(c: &mut Chain, mode: u8, pattern: usize) -> bool {
    match mode {
        0 => {
            c.cancel();
            true
        }
        1 => c.queue(Cue::Fill(pattern)).is_ok(),
        2 => c.queue(Cue::Latch(pattern)).is_ok(),
        3 => c.queue(Cue::Return).is_ok(),
        5 => c.conduct().is_ok(),
        6 => {
            use crate::score::proposal::Personality::*;
            let mut route = [Hypnotic; 3];
            for (entry, digit) in
                route
                    .iter_mut()
                    .zip([pattern / 100, pattern / 10 % 10, pattern % 10])
            {
                *entry = match digit {
                    1 => Hypnotic,
                    2 => Industrial,
                    3 => Psychedelic,
                    4 => PeakTime,
                    _ => return false,
                };
            }
            c.evolve(route).is_ok()
        }
        4 => {
            c.cut_answers();
            true
        }
        _ => false,
    }
}

pub fn controls(c: &mut Chain, holds: &mut Holds, targets: &[f64; 16], mut dirty: u32) {
    if dirty != 0 {
        let mut held = *holds;
        let mut changed = false;
        while dirty != 0 {
            let i = dirty.trailing_zeros() as usize;
            dirty &= dirty - 1;
            let Some(&v) = targets.get(i) else { break };
            let value = (v != -1.).then_some(v);
            if i >= 5 {
                let _ = c.mix_control(i - 5, value);
            } else if c.punch_status().is_some() {
                let _ = c.punch_move(i, value);
            } else if crate::control::validated(i, value, c.panel.rate).is_ok() {
                held[i] = value;
                changed = true;
            }
        }
        if changed && c.set(held).is_ok() {
            *holds = held;
        }
    }
}

pub fn snapshot(c: &mut Chain, out: &mut [f64; 90]) {
    // One immutable set of panel and learned values per poll. Read the
    // peak once, even if the transfer returns late to the display.
    out[..5].copy_from_slice(&c.values());
    for (i, value) in out.iter_mut().enumerate().take(24).skip(5) {
        *value = stat(c, i);
    }
    out[24..29].copy_from_slice(&c.evolution_status().map(|v| v as f64));
    out[29] = f64::from(c.human_fill);
    out[30..32].copy_from_slice(&c.shared_status().map(|v| v as f64));
    if c.evolved.is_some() {
        for (i, value) in out.iter_mut().enumerate().take(48).skip(32) {
            *value = stat(c, i);
        }
    } else {
        out[32..48].fill(0.);
    }
    out[48..56].copy_from_slice(&c.midi_status().map(|v| v as f64));
    out[56] = f64::from(c.direct());
    out[57] = f64::from(c.monitor_key());
    // 58..64 are filled by the audio host.
    out[64..75].copy_from_slice(&c.mix_values());
    out[75] = f64::from(c.space());
    out[76] = c.space_saved() as f64;
    out[77..82].copy_from_slice(&c.motif_status().map(|v| v as f64));
    out[82..85].copy_from_slice(&c.development_status().map(|v| v as f64));
    out[85] = f64::from(c.imported_status());
    out[86..90].copy_from_slice(&c.repertoire_status().map(|v| v as f64));
}

pub fn stat(c: &mut Chain, key: usize) -> f64 {
    match key {
        0..=4 => c.values()[key],
        5 => c.bar() as f64,
        6 => c.step() as f64,
        7 => c.pattern() as f64,
        8 => c.latched().unwrap_or(0) as f64,
        9 => match c.pending() {
            None => 0.,
            Some(Cue::Return) => -1.,
            Some(Cue::Fill(p)) => p as f64,
            Some(Cue::Latch(p)) => (p + 64) as f64,
        },
        10 => c.moves() as f64,
        11 => f64::from(c.finished()),
        12 => c.frames() as f64,
        13 => c.position() as f64,
        14 => f64::from(c.output.meter.overflow),
        15 => f64::from(c.take_peak()),
        18 => c.answering().map_or(0., |(slot, _)| slot as f64),
        19 => c.answering().map_or(0., |(_, offset)| offset as f64),
        20 => c.next_answer().map_or(0., |(slot, _)| slot as f64),
        21 => c.next_answer().map_or(0., |(_, bar)| bar as f64),
        22 => c.answer_count() as f64,
        23 => c.conductor_phase() as f64,
        24..=28 => c.evolution_status()[key - 24] as f64,
        29 => f64::from(c.human_fill),
        30..=31 => c.shared_status()[key - 30] as f64,
        56 => f64::from(c.direct()),
        57 => f64::from(c.monitor_key()),
        75 => f64::from(c.space()),
        76 => c.space_saved() as f64,
        77..=81 => c.motif_status()[key - 77] as f64,
        82..=84 => c.development_status()[key - 82] as f64,
        85 => f64::from(c.imported_status()),
        86..=89 => c.repertoire_status()[key - 86] as f64,
        48..=55 => c.midi_status()[key - 48] as f64,
        32..=47 => {
            let cell = c.evolved.as_ref().map_or(Step::Rest, |row| row[key - 32]);
            match cell {
                Step::Rest => 0.,
                Step::Tie => 1.,
                Step::Note {
                    pitch,
                    gate,
                    accent,
                    slide,
                } => f64::from(
                    u16::from(pitch)
                        | u16::from(gate) << 8
                        | u16::from(accent) << 12
                        | u16::from(slide) << 13,
                ),
            }
        }
        16 => c.punch_status().map_or(0., |(moves, _)| moves as f64),
        17 => f64::from(c.punch_status().is_some_and(|(_, complete)| complete)),
        _ => 0.,
    }
}

fn decode_row(input: &[u16; 16]) -> Option<[Step; 16]> {
    let mut row = [Step::Rest; 16];
    for (step, &v) in row.iter_mut().zip(input) {
        *step = match v {
            0 => Step::Rest,
            1 => Step::Tie,
            2..=16383 => Step::Note {
                pitch: v as u8,
                gate: ((v >> 8) & 15) as u8,
                accent: v & 4096 != 0,
                slide: v & 8192 != 0,
            },
            _ => return None,
        }
    }
    Some(row)
}

/// A single favourite uses its original source bar. For sets the host packs
/// one source number per figure after the sixteen-step rows.
pub fn remember(c: &mut Chain, input: &[u16; 128], len: usize, source: usize) -> bool {
    if !(1..=4).contains(&len) {
        return false;
    }
    let mut figures = [(0, [Step::Rest; 16]); 4];
    let rows = input.as_chunks::<16>().0;
    for (i, cells) in rows[..len].iter().enumerate() {
        let Some(row) = decode_row(cells) else {
            return false;
        };
        figures[i] = (usize::from(input[16 * len + i]), row);
    }
    if len == 1 {
        c.remember(source, figures[0].1).is_ok()
    } else {
        c.remember_set(&figures[..len]).is_ok()
    }
}

pub fn answer(c: &mut Chain, slot: u8, input: &[u16; 128], len: usize) -> bool {
    if !(1..=8).contains(&len) {
        return false;
    }
    let mut bars = [[Step::Rest; 16]; 8];
    for (row, cells) in bars[..len].iter_mut().zip(input.as_chunks::<16>().0) {
        let Some(decoded) = decode_row(cells) else {
            return false;
        };
        *row = decoded;
    }
    c.answer(slot, &bars[..len]).is_ok()
}
