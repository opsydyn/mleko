import { Boolean as Bool, Match } from "effect";

import type { MidiMessage } from "./midi.ts";

// MIDI clock: another machine keeping time for this one. It sends 24 ticks to the beat,
// and start, stop and continue. From when the ticks arrive this works out the tempo, and
// from how many have come, which beat it is.

const ticksPerBeat = 24;
// The light is on for the first quarter of each beat.
const litTicks = ticksPerBeat / 4;
// Tempo is taken across the last two beats: long enough to steady a jittery clock,
// short enough to follow a hand on a tempo knob.
const windowTicks = ticksPerBeat * 2;
// Ticks further apart than this are under 10 beats a minute: the clock stopped and came
// back, and the silence between is not tempo.
const silence = 250;

export interface ClockState {
  /** False between a stop and the next start or continue. */
  readonly running: boolean;
  /** Ticks counted while running, since the last start. */
  readonly ticks: number;
  /** Ticks heard since it stopped. */
  readonly idle: number;
  /** When the latest ticks came, in milliseconds, oldest first. */
  readonly times: ReadonlyArray<number>;
}
/** A clock that has heard nothing. Until told to stop it takes a clock to be running. */
export const emptyClock: ClockState = { running: true, ticks: 0, idle: 0, times: [] };

/** What a clock says as it goes: the tempo, the beat, and whether the beat's light is on. */
export interface ClockBeat {
  /** Beats a minute, once two ticks have come. */
  readonly bpm: number | undefined;
  /** Counted from one at the last start. */
  readonly beat: number;
  readonly lit: boolean;
  readonly running: boolean;
}
export interface ClockHeard {
  readonly clock: ClockState;
  /** Told when the light changes, when the transport does, and once a beat while stopped. */
  readonly beat: ClockBeat | undefined;
}

/** The tempo `clock` is keeping, in beats a minute, or none before two ticks have come. */
export const clockTempo = (clock: ClockState): number | undefined => {
  const first = clock.times[0] ?? 0;
  const last = clock.times.at(-1) ?? 0;
  const perTick = (last - first) / (clock.times.length - 1);
  return Bool.match(clock.times.length >= 2 && last > first, {
    onTrue: () => 60000 / (perTick * ticksPerBeat),
    onFalse: () => undefined,
  });
};

const beatAt = (tick: number) => Math.floor(Math.max(0, tick) / ticksPerBeat) + 1;
const told = (clock: ClockState, tick: number, lit: boolean): ClockBeat => ({
  bpm: clockTempo(clock),
  beat: beatAt(tick),
  lit,
  running: clock.running,
});
// The transport changed: say where the clock stands, with the light out.
const stood = (clock: ClockState): ClockHeard => ({
  clock,
  beat: told(clock, clock.ticks - 1, false),
});
const timed = (times: ReadonlyArray<number>, at: number) =>
  Bool.match(at - (times.at(-1) ?? at) > silence, {
    onTrue: () => [at],
    onFalse: () => [...times, at].slice(-(windowTicks + 1)),
  });
// A running tick moves the beat on. The light goes on at the top of the beat and off a
// quarter of the way through; nothing is said in between.
const counted = (clock: ClockState): ClockHeard => {
  const tick = clock.ticks;
  const next = { ...clock, ticks: tick + 1 };
  const within = tick % ticksPerBeat;
  return Bool.match(within === 0 || within === litTicks, {
    onTrue: () => ({ clock: next, beat: told(next, tick, within === 0) }),
    onFalse: () => ({ clock: next, beat: undefined }),
  });
};
// A tick while stopped keeps the tempo and holds the beat, told once a beat's worth.
const idled = (clock: ClockState): ClockHeard => {
  const next = { ...clock, idle: clock.idle + 1 };
  return Bool.match(next.idle % ticksPerBeat === 0, {
    onTrue: () => ({ clock: next, beat: told(next, next.ticks - 1, false) }),
    onFalse: () => ({ clock: next, beat: undefined }),
  });
};
const ticked = (clock: ClockState, at: number): ClockHeard => {
  const heard = { ...clock, times: timed(clock.times, at) };
  return Bool.match(heard.running, {
    onTrue: () => counted(heard),
    onFalse: () => idled(heard),
  });
};

/** `clock` after `message` came at `at` milliseconds, and anything there is to tell. */
export const clockHeard = (clock: ClockState, message: MidiMessage, at: number): ClockHeard =>
  Match.value(message).pipe(
    Match.tag("Clock", () => ticked(clock, at)),
    Match.tag("Start", () => stood({ ...clock, running: true, ticks: 0, idle: 0 })),
    Match.tag("Continue", () => stood({ ...clock, running: true, idle: 0 })),
    Match.tag("Stop", () => stood({ ...clock, running: false, idle: 0 })),
    Match.orElse(() => ({ clock, beat: undefined })),
  );

/** How long a running clock may send nothing, in milliseconds, before it is taken to be gone. */
export const clockSilence = 500;
/**
 * Whether `clock` has gone: it was running, and no tick has come for `since` milliseconds.
 * A stopped clock is not gone, because many machines send no clock while stopped.
 */
export const clockQuiet = (clock: ClockState, since: number) =>
  clock.running && clock.times.length > 0 && since > clockSilence;
