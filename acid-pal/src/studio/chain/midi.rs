//! Capture calls on the swung grid. Direct plays live on a separate voice,
//! Exchange plays the captured row on the following downbeat.
mod recall;
mod shared;
mod space;
mod style;
use super::{Chain, Error, Step};
use recall::Memory;
use space::Space;
use style::Style;

type Row = [Step; 16];

#[derive(Clone, Copy)]
struct Hit {
    channel: u8,
    pitch: u8,
    accent: bool,
    off: Option<u64>,
}

// Keep the performed grid for Space and the conductor. Only the answer and
// motif learning use the phrase in chronological order.
pub(super) struct Call {
    pub(super) played: Row,
    phrase: Phrase,
}

enum Phrase {
    Pickup([Option<Hit>; 2]),
    Complete(Row),
}

#[derive(Default)]
pub(super) struct Exchange {
    // The extra cell catches early downbeats, including an event delivered
    // exactly at the boundary before advance() consumes the preceding bar.
    hits: [Option<Hit>; 17],
    // Two sixteenths of look-behind, consumed on the very next downbeat.
    pickup: [Option<Hit>; 2],
    early_downbeat: bool,
    direct: bool,
    space: Option<Space>,
    memory: Option<Memory>,
    shared: Option<shared::Shared>,
    active: Option<usize>,
    last_frame: u64,
    style: Style,
    pending: Option<Row>,
    role: usize,
    dropped: usize,
}

impl Exchange {
    fn row(hits: &[Option<Hit>], ticks: &[u64]) -> Row {
        let mut row = [Step::Rest; 16];
        let mut next = 16;
        // Monophonic last-note priority. Overlapping attacks slide, released
        // notes get a gate on their final tied cell. Never leave the bar tied.
        for i in (0..16).rev() {
            let Some(hit) = hits[i] else {
                continue;
            };
            let slide = hit.off.is_none() && next < 16;
            let end = hit.off.unwrap_or(ticks[next]).min(ticks[next]);
            let last = ticks[i..next]
                .partition_point(|&at| at < end)
                .saturating_sub(1)
                + i;
            let len = ticks[last + 1] - ticks[last];
            let gate = ((end.saturating_sub(ticks[last]) * 12 + len / 2) / len).clamp(1, 11);
            row[i] = Step::Note {
                pitch: hit.pitch,
                accent: hit.accent,
                gate: gate as u8,
                slide,
            };
            row[i + 1..=last].fill(Step::Tie);
            next = i;
        }
        row
    }

    fn finish(&mut self, ticks: &[u64], start: usize) -> Option<Call> {
        let mut hits = std::mem::take(&mut self.hits);
        self.hits[0] = hits[16].take();
        self.active = self.active.filter(|&i| i == 16).map(|_| 0);
        let pickup = std::mem::take(&mut self.pickup);
        let first = hits.iter().position(Option::is_some)?;
        let played = Self::row(&hits, &ticks[start..]);
        let phrase = if self.space.is_none() {
            Phrase::Complete(played)
        } else if first >= 14 && pickup.iter().all(Option::is_none) {
            // One late entrance buys a breath. A consecutive late stab
            // establishes a pulse instead of silencing Astra indefinitely.
            Phrase::Pickup([hits[14], hits[15]])
        } else {
            // Reuse the real swung boundaries, including a release or slide
            // across the seam. A gap over six steps or another attack beyond
            // the source window starts a separate idea. Never drop an attack.
            let width = if pickup[0].is_some() { 2 } else { 1 };
            let distance = if pickup[1].is_some() { 1 } else { 2 };
            if pickup.iter().any(Option::is_some)
                && distance + first <= 6
                && hits[16 - width..16].iter().all(Option::is_none)
            {
                hits.copy_within(..16 - width, width);
                hits[..width].copy_from_slice(&pickup[2 - width..]);
                Phrase::Complete(Self::row(&hits, &ticks[start - width..]))
            } else {
                Phrase::Complete(played)
            }
        };
        Some(Call { played, phrase })
    }
}

impl Chain {
    pub fn direct(&self) -> bool {
        self.midi.as_ref().is_some_and(|m| m.direct)
    }

    pub fn space(&self) -> bool {
        self.midi.as_ref().is_some_and(|m| m.space.is_some())
    }

    /// Enabled, favourite source bar, supporting calls, source bar quoted
    /// now, and completed launches. Bars are one-based, zero means none.
    pub fn motif_status(&self) -> [usize; 5] {
        self.midi
            .as_ref()
            .and_then(|m| m.memory.as_ref())
            .map_or([0; 5], Memory::status)
    }

    /// Install one selected figure after arming Memory. An explicit Forget
    /// or a new input session clears it along with the learned calls.
    pub fn remember(&mut self, source_bar: usize, row: [Step; 16]) -> Result<(), Error> {
        self.armed_memory()?.remember(source_bar, row)
    }

    /// Install two to four distinct figures together. Labels may repeat
    /// across takes. The first two lead and reply. Activity assigns the
    /// other two to breakdowns and peaks.
    pub fn remember_set(&mut self, figures: &[(usize, [Step; 16])]) -> Result<(), Error> {
        self.armed_memory()?.remember_set(figures)
    }

    fn armed_memory(&mut self) -> Result<&mut Memory, Error> {
        if self.finished() || self.bar() >= self.base.len() {
            return Err(Error::Range("no remaining downbeat"));
        }
        self.midi
            .as_mut()
            .and_then(|m| m.memory.as_mut())
            .ok_or(Error::Range("arm Memory before loading a favourite"))
    }

    /// Set size, selected slot, role (idle, call, answer, breakdown, peak,
    /// return) and partner slot. Slots start at one. Zero means absent.
    pub fn repertoire_status(&self) -> [usize; 4] {
        self.midi
            .as_ref()
            .and_then(|m| m.memory.as_ref())
            .map_or([0; 4], Memory::repertoire_status)
    }

    /// True while the active favourite comes from the selected recording.
    pub fn imported_status(&self) -> bool {
        self.midi
            .as_ref()
            .and_then(|m| m.memory.as_ref())
            .is_some_and(Memory::imported)
    }

    /// Enabled, active variation (0 none/literal, 1 echo, 2 glide, 3 octave)
    /// and total variations placed in this input session.
    pub fn development_status(&self) -> [usize; 3] {
        self.midi
            .as_ref()
            .and_then(|m| m.memory.as_ref())
            .map_or([0; 3], Memory::development_status)
    }

    /// Occupied sixteenths (attacks and ties) removed from this bar's Direct
    /// reply, or from the written row during a sustained hold. Zero on skips.
    pub fn space_saved(&self) -> usize {
        self.midi
            .as_ref()
            .and_then(|m| m.space.as_ref())
            .map_or(0, |s| s.saved)
    }

    /// Latest player edit and the edit used by the current reply.
    /// Both are one-based performance bars. Zero means none.
    pub fn shared_status(&self) -> [usize; 2] {
        self.midi
            .as_ref()
            .and_then(|m| m.shared.as_ref())
            .map_or([0; 2], shared::Shared::status)
    }

    pub fn monitor_key(&self) -> u8 {
        if self.finished() {
            0
        } else {
            self.output.duet.key()
        }
    }

    fn all_off(&mut self) {
        if self.direct() {
            self.output
                .duet
                .event(self.position(), 0, 0, 0, self.output.recorder.as_mut());
        }
    }

    pub(super) fn disconnect_midi(&mut self) {
        self.all_off();
        self.midi = None;
    }

    /// A host lost input events. Release the voice and end the current
    /// gesture without discarding the player's saved or learned material.
    pub fn midi_overflow(&mut self) {
        self.all_off();
        let frame = self.position();
        if let Some(m) = &mut self.midi {
            m.dropped = m.dropped.saturating_add(1);
            m.pickup = [None; 2];
            if let Some(shared) = &mut m.shared {
                shared.interrupt();
            }
            // An incomplete late entrance must not re-arm at the boundary.
            if m.space.is_some() && m.hits[..14].iter().all(Option::is_none) {
                m.hits[14..16].fill(None);
            }
            if let Some(i) = m.active.take()
                && let Some(hit) = &mut m.hits[i]
            {
                hit.off = Some(frame);
            }
            if let Some(space) = &mut m.space {
                space.release();
            }
        }
    }

    /// 0 disconnect, 1 exchange, 2 forget without rerouting, 3 direct,
    /// 4 direct with space, 5 direct with memory, 6 direct with both.
    /// 7 and 8 develop remembered figures on routes 5 and 6 respectively.
    pub fn midi_mode(&mut self, mode: u8) -> Result<(), Error> {
        if mode == 0 {
            self.disconnect_midi();
            return Ok(());
        }
        if !self.evolving()
            || self.finished()
            || self.bar() >= self.base.len()
            || !matches!(mode, 1..=8)
            || mode == 2 && self.midi.is_none()
        {
            return Err(Error::Range("arm Live Evolve before MIDI"));
        }
        // The output clock can trail the render cursor by several quanta.
        // The adapter fences old sessions before this point. Apply the usual
        // grid test even to the first event after Arm or Forget.
        let space = matches!(mode, 4 | 6 | 8) || mode == 2 && self.space();
        let memory = matches!(mode, 5..=8)
            || mode == 2 && self.midi.as_ref().is_some_and(|m| m.memory.is_some());
        let develop = matches!(mode, 7 | 8) || mode == 2 && self.development_status()[0] != 0;
        let direct = mode >= 3 || mode == 2 && self.direct();
        self.disconnect_midi();
        self.midi = Some(Exchange {
            direct,
            space: space.then(Space::default),
            memory: memory.then(|| Memory::new(develop)),
            shared: (space && develop).then(shared::Shared::default),
            ..Default::default()
        });
        Ok(())
    }

    /// A frame is the timestamp of the input in this pass, never a request
    /// to move the playhead. Late packets cannot rewrite a committed bar.
    pub fn midi_event(
        &mut self,
        frame: u64,
        status: u8,
        pitch: u8,
        velocity: u8,
    ) -> Result<(), Error> {
        let position = self.position();
        let finished = self.finished();
        let Some(m) = &mut self.midi else {
            return Err(Error::Range("MIDI input is off"));
        };
        let attack = status >> 4 == 9 && velocity > 0;
        if !matches!(status >> 4, 8 | 9)
            || !(12..=96).contains(&pitch)
            || velocity > 127
            || frame < m.last_frame && attack
            || frame > position
            || finished
        {
            m.dropped = m.dropped.saturating_add(1);
            return Err(Error::Range("invalid or stale MIDI note"));
        }
        let ticks = &self.panel.boundaries;
        let left = ticks.partition_point(|&t| t <= frame).saturating_sub(1);
        let right = ticks.get(left + 1).copied().unwrap_or(self.panel.frames);
        let tick = left + usize::from(frame - ticks[left] >= right - frame);
        let start = 16 * self.bar;
        if attack
            && (tick < start || tick > start + 16 || !m.direct && tick / 16 + 1 >= self.base.len())
        {
            m.dropped = m.dropped.saturating_add(1);
            return Err(Error::Range("MIDI call has no playable downbeat"));
        }
        // A late release must always reach the real voice, even when it can
        // no longer affect a compiled answer. The audio cursor never rewinds.
        if m.direct {
            let accepted = self.output.duet.event(
                position,
                status,
                pitch,
                velocity,
                self.output.recorder.as_mut(),
            );
            // A later pickup can already be held at the next downbeat.
            // Record the gap even on a stale release or burst reset.
            if let Some(space) = &mut m.space
                && self.output.duet.key() == 0
            {
                space.release();
            }
            if !accepted {
                m.dropped = m.dropped.saturating_add(1);
                return Err(Error::Range("monitor input burst"));
            }
        }
        if frame < m.last_frame {
            m.dropped = m.dropped.saturating_add(1);
            return Err(Error::Range("stale MIDI timestamp"));
        }
        m.last_frame = frame;
        let channel = status & 15;
        if !attack {
            // A release before the continuation belongs to the pickup.
            // Once a new attack arrives the old legato decision is final.
            if m.hits.iter().all(Option::is_none)
                && let Some(hit) = m.pickup.iter_mut().rev().flatten().next()
                && hit.off.is_none()
                && (hit.channel, hit.pitch) == (channel, pitch)
            {
                hit.off = Some(frame);
            }
            if let Some(i) = m.active
                && let Some(hit) = &mut m.hits[i]
                && (hit.channel, hit.pitch) == (channel, pitch)
            {
                hit.off = Some(frame);
                m.active = None;
            }
            return Ok(());
        }
        // Even a released pickup announces the player on the next downbeat.
        // This includes the final bar, whose notes need no answering grid.
        if tick == start + 16 {
            m.early_downbeat = true;
        }
        // The player can keep performing through the last bar in Direct.
        if m.direct && tick / 16 + 1 >= self.base.len() {
            return Ok(());
        }
        let i = tick - start;
        if m.hits[i].is_some() {
            m.dropped = m.dropped.saturating_add(1);
        }
        m.hits[i] = Some(Hit {
            channel,
            pitch,
            accent: velocity >= 96,
            off: None,
        });
        m.active = Some(i);
        Ok(())
    }

    /// Armed, captured attacks, sounding role (1 call, 2 reply, 3 skipped),
    /// learned calls, signature step, accent %, legato %, dropped inputs.
    pub fn midi_status(&self) -> [usize; 8] {
        let Some(m) = &self.midi else { return [0; 8] };
        let [bars, pulse, accent, legato] = m.style.stats();
        [
            1,
            m.hits.iter().flatten().count(),
            m.role,
            bars,
            pulse,
            accent,
            legato,
            m.dropped,
        ]
    }

    pub(super) fn close_call(&mut self) -> Option<Call> {
        let m = self.midi.as_mut()?;
        let start = self.bar * 16;
        let call = m.finish(&self.panel.boundaries, start);
        if let (Some(shared), Some(memory)) = (&mut m.shared, &m.memory) {
            shared.listen(self.bar + 1, call.as_ref(), memory);
        }
        let call = call?;
        if let Phrase::Complete(row) = &call.phrase {
            m.style.learn(row);
            if let Some(memory) = &mut m.memory {
                memory.learn(self.bar + 1, row);
            }
        }
        Some(call)
    }

    pub(super) fn exchange_bar(&mut self, call: Option<Call>, legato: bool) {
        let Some(voice) = self.live_personality() else {
            return;
        };
        let reason = self.evolution_status()[2];
        let Some(m) = &mut self.midi else { return };
        m.role = 0;
        let held = self.output.duet.key() != 0;
        let sustained = m.space.as_mut().is_some_and(|s| s.downbeat(held));
        if let Some(memory) = &mut m.memory {
            memory.downbeat();
        }
        let early = std::mem::take(&mut m.early_downbeat);
        let mut recalled = None;
        let mut partner = None;
        let mut saved = 0;
        let pending = m.pending.take();
        // Commit a breath through the usual safety checks. Merely skipping
        // a reply would let Live Evolve fill the bar underneath the player.
        let mut waiting = [None; 2];
        let mut turn = None;
        let mut listen = || {
            let written = &self.score.patterns()[self.order[self.bar] - 1].steps;
            saved = space::occupied(written).count_ones() as usize;
            ([Step::Rest; 16], 0)
        };
        let (steps, role) = if let Some(call) = call {
            match call.phrase {
                Phrase::Pickup(hits) => {
                    waiting = hits;
                    listen()
                }
                Phrase::Complete(row) if !m.direct => (row, 1),
                Phrase::Complete(_) if early && m.space.is_some() => listen(),
                Phrase::Complete(row) => {
                    let (mut reply, sources) = m.style.response_over(&row, &call.played, voice);
                    if let Some(space) = &mut m.space {
                        saved = space.shape(&call.played, &mut reply);
                    }
                    if let Some(shared) = &m.shared {
                        turn = Some(shared.propose(self.bar + 1, &row, &mut reply, &sources));
                    }
                    (reply, 2)
                }
            }
        } else if let Some(row) = pending {
            (m.style.response(&row, voice), 2)
        } else if sustained {
            listen()
        } else if !held
            && !early
            && let Some(memory) = &m.memory
            && let Some((source, steps)) = memory.due(self.bar + 1, reason, voice)
            && matches!(
                self.score.patterns()[self.order[self.bar] - 1].steps[0],
                Step::Note { .. }
            )
        {
            // Preserve written breaths. Only advance the motif after the
            // checks below give reservations and manual cues priority.
            recalled = Some(source);
            partner = memory.partner(source, voice);
            (steps, 0)
        } else {
            return;
        };
        // No delayed surprises. A fill, scheduled reply, unsafe entrance or
        // exhausted bank consumes this turn without queuing another one.
        if role != 0 {
            m.role = 3;
        }
        if self.human_fill
            || self.playing.is_some()
            || legato && !matches!(steps[0], Step::Note { .. })
            || crate::score::validate_steps(&steps, self.bar).is_err()
        {
            return;
        }
        // Only ask a question if the next bar can hold its answer. A new
        // human gesture can still interrupt between the two downbeats.
        if partner.is_some()
            && (self.answers[0].is_some()
                || self.order.get(self.bar + 1).is_none_or(|&slot| {
                    !matches!(self.score.patterns()[slot - 1].steps[0], Step::Note { .. })
                }))
        {
            return;
        }
        let fits = match partner {
            Some(answer) => self.room_for(&[steps, answer]),
            None => self.slot(&steps).is_some() || self.room_for(&[steps]),
        };
        if !fits {
            self.bank_limited = true;
            return;
        }
        let m = self.midi.as_mut().expect("armed above");
        m.role = role;
        m.pickup = waiting;
        if let (Some(shared), Some(turn)) = (&mut m.shared, turn) {
            shared.commit(turn);
        }
        if let Some(recalled) = recalled
            && let Some(memory) = &mut m.memory
        {
            memory.launched(self.bar + 1, recalled);
        }
        if let Some(space) = &mut m.space {
            space.saved = saved;
        }
        if role == 1 {
            m.pending = Some(steps);
        }
        self.evolved = Some(steps);
    }
}
