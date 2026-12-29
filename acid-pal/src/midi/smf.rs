//! Standard MIDI File type 0. Write musical ticks directly, never rounded frames.
use super::{PPQN, Route};
use crate::{
    clock::{BAR, Plan},
    score::{Error, Score},
};

// A v1 plan has at most 256 bars, comfortably inside a four-byte VLQ.
fn delta(bytes: &mut Vec<u8>, ticks: u64) {
    debug_assert!(ticks < 1 << 28);
    for shift in [21, 14, 7] {
        if ticks >= 1 << shift {
            bytes.push(((ticks >> shift) as u8 & 0x7f) | 0x80);
        }
    }
    bytes.push(ticks as u8 & 0x7f);
}

impl Route {
    pub fn smf(self, plan: &Plan) -> Vec<u8> {
        self.write_smf(plan, std::iter::empty())
    }

    /// Add locator events to the file, never to the live packet stream.
    pub fn score_smf(self, score: &Score, loops: usize) -> Result<Vec<u8>, Error> {
        let plan = Plan::new(score, loops, 48000)?;
        let markers = (0..loops).flat_map(|pass| {
            score.sections().iter().map(move |s| {
                let bar = pass * score.bars() + s.first - 1;
                (bar as u64 * BAR, s.name.as_str())
            })
        });
        Ok(self.write_smf(&plan, markers))
    }

    fn write_smf<'a>(self, plan: &Plan, markers: impl Iterator<Item = (u64, &'a str)>) -> Vec<u8> {
        let mut bytes = b"MThd\0\0\0\x06\0\0\0\x01".to_vec();
        bytes.extend(PPQN.to_be_bytes());
        bytes.extend(b"MTrk\0\0\0\0");
        let start = bytes.len();
        let bpm = u32::from(plan.bpm());
        let tempo = (60_000_000 + bpm / 2) / bpm;
        bytes.extend([0, 0xff, 0x51, 3]);
        bytes.extend(&tempo.to_be_bytes()[1..]);
        bytes.extend([0, 0xff, 0x58, 4, 4, 2, 24, 8]);
        let mut markers = markers.peekable();
        let mut write_markers = |until: u64, bytes: &mut Vec<u8>, mut last: u64| {
            while let Some((tick, name)) = markers.next_if(|(tick, _)| *tick <= until) {
                delta(bytes, tick - last);
                bytes.extend([0xff, 0x06]);
                delta(bytes, name.len() as u64);
                bytes.extend(name.as_bytes());
                last = tick;
            }
            last
        };
        let mut last = 0;
        for p in self.sequence(plan, false) {
            last = write_markers(p.tick, &mut bytes, last);
            delta(&mut bytes, p.tick - last);
            bytes.extend(p.bytes());
            last = p.tick;
        }
        // Preserve trailing rests and complete silent bars when looped in a DAW.
        last = write_markers(plan.ticks(), &mut bytes, last);
        delta(&mut bytes, plan.ticks() - last);
        bytes.extend([0xff, 0x2f, 0]);
        let size = (bytes.len() - start) as u32;
        bytes[start - 4..start].copy_from_slice(&size.to_be_bytes());
        bytes
    }
}
