//! Player patch, two level trims and non-destructive mute/solo routing.
//! Live overrides ride above the running take. Only the merged targets of a
//! recording reach the write log, at most once per lane and render frame.
use super::{Error, Recorder};
use crate::{control, studio::monitor::Monitor};
use serde::{Deserialize, Serialize};

pub(super) const CAPACITY: usize = 16_384;
pub(super) const DEFAULTS: [f64; 11] = [520., 0.74, 0.58, 215., 0.78, 1., 1., 0., 0., 0., 0.];

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Change {
    pub(super) frame: u64,
    index: usize,
    value: f64,
}

fn validate_value(index: usize, value: f64) -> Result<(), Error> {
    match index {
        0..5 => control::validated(index, Some(value), 48_000).map(|_| ()),
        5 | 6 if (0.0..=1.).contains(&value) => Ok(()),
        7..=10 if matches!(value, 0. | 1.) => Ok(()),
        _ => Err(Error::Range("invalid mixer setting")),
    }
}

pub(super) fn validate(changes: &[Change], stop: Option<u64>, end: u64) -> Result<(), Error> {
    if changes.len() > CAPACITY {
        return Err(Error::Range("too many mixer changes"));
    }
    let mut previous = None;
    for c in changes {
        validate_value(c.index, c.value)?;
        let key = (c.frame, c.index);
        if c.frame >= end
            || stop.is_some_and(|at| c.frame > at)
            || previous.is_some_and(|k| key <= k)
        {
            return Err(Error::Range("mixer change time or order"));
        }
        previous = Some(key);
    }
    Ok(())
}

pub(in crate::studio) struct Mixer {
    changes: Vec<Change>,
    cursor: usize,
    underlying: [f64; 11],
    manual: [Option<f64>; 11],
    applied: [f64; 11],
    dirty: bool,
}

impl Mixer {
    pub(super) fn new() -> Self {
        Self {
            changes: Vec::new(),
            cursor: 0,
            underlying: DEFAULTS,
            manual: [None; 11],
            applied: DEFAULTS,
            dirty: false,
        }
    }

    pub(super) fn load(&mut self, changes: Vec<Change>) {
        self.changes = changes;
    }

    #[cfg(feature = "arrangement")]
    pub(in crate::studio) fn set(&mut self, index: usize, value: Option<f64>) -> Result<(), Error> {
        let slot = self
            .manual
            .get_mut(index)
            .ok_or(Error::Range("mixer lane"))?;
        if let Some(v) = value {
            validate_value(index, v)?;
        }
        *slot = value;
        self.dirty = true;
        Ok(())
    }

    pub(in crate::studio) fn values(&self) -> [f64; 11] {
        std::array::from_fn(|i| self.manual[i].unwrap_or(self.underlying[i]))
    }

    pub(in crate::studio) fn played(&self) -> usize {
        self.cursor
    }

    pub(super) fn cancel_future(&mut self) {
        self.cursor = self.changes.len();
    }

    pub(super) fn next(&self) -> u64 {
        self.changes.get(self.cursor).map_or(u64::MAX, |c| c.frame)
    }

    pub(super) fn advance(
        &mut self,
        frame: u64,
        voice: &mut Monitor,
        mut recorder: Option<&mut Recorder>,
    ) {
        while let Some(c) = self.changes.get(self.cursor)
            && c.frame <= frame
        {
            self.underlying[c.index] = c.value;
            self.cursor += 1;
            self.dirty = true;
        }
        if !self.dirty {
            return;
        }
        let next = self.values();
        for (index, &value) in next.iter().enumerate() {
            if self.applied[index] == value {
                continue;
            }
            if index < 5 {
                voice.control(index, value);
            }
            if let Some(data) = recorder.as_deref_mut().and_then(|r| r.data.as_mut()) {
                let log = &mut data.take.document.mix;
                if log.len() < CAPACITY {
                    log.push(Change {
                        frame,
                        index,
                        value,
                    });
                } else {
                    data.overflow = true;
                }
            }
        }
        if next[5..] != self.applied[5..] {
            let [a, b, mute_a, mute_b, solo_a, solo_b] = next[5..] else {
                unreachable!()
            };
            let both = solo_a == solo_b;
            let astra = mute_a == 0. && (both || solo_a != 0.);
            let player = mute_b == 0. && (both || solo_b != 0.);
            voice.route(
                if astra { a } else { 0. },
                if player { b } else { 0. },
                frame,
            );
        }
        self.applied = next;
        self.dirty = false;
    }
}
