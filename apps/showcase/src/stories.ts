import type { Orientation, Taper } from "@opsydyn/effect-knobs";

export interface Story {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly control:
    | "Knob"
    | "Fader"
    | "Jog"
    | "Pads"
    | "Kill"
    | "Lcd"
    | "Steps"
    | "Program"
    | "Selector"
    | "Toggle"
    | "Button"
    | "Waveform"
    | "Meter"
    | "Jack"
    | "Slot"
    | "Library";
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly rest: number;
  readonly taper: Taper;
  readonly orientation: Orientation;
  readonly length: number;
  readonly unit: "ratio" | "decibels" | "hertz" | "balance" | "turns" | "velocity" | "percent";
  readonly usage: string;
}

export const stories: ReadonlyArray<Story> = [
  {
    slug: "knob",
    title: "Knob",
    summary:
      "A rotary control. The grip and indicator turn under lighting that stays put, the ring lights from the rest point, and a detent catches the knob there.",
    control: "Knob",
    label: "Gain",
    min: -12,
    max: 12,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "decibels",
    usage: `Knob(h, {
  props: {
    label: "Gain",
    valueText: "+3.0 dB",
    value: model.gain,
    min: -12,
    max: 12,
    rest: 0,
    taper: "Linear",
  },
  onEmit: ({ value }) => Message.TurnedGain({ value }),
})`,
  },
  {
    slug: "filter",
    title: "Filter knob",
    summary:
      "The same knob on a Log taper, so each octave takes the same amount of turn. It rests fully open.",
    control: "Knob",
    label: "Filter",
    min: 20,
    max: 20000,
    rest: 20000,
    taper: "Log",
    orientation: "Vertical",
    length: 0,
    unit: "hertz",
    usage: `Knob(h, {
  props: {
    label: "Filter",
    valueText: "1.2 kHz",
    value: model.cutoff,
    min: 20,
    max: 20000,
    rest: 20000,
    taper: "Log",
  },
  onEmit: ({ value }) => Message.TurnedFilter({ value }),
})`,
  },
  {
    slug: "fader",
    title: "Channel fader",
    summary:
      "A vertical fader with a frosted-glass cap. The cap stays under the pointer, and the lit track shows through it, blurred. Give it figures and it prints them beside its track, each level with its value; levelFigures makes a level's, in decibels below full.",
    control: "Fader",
    label: "Channel A",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 240,
    unit: "ratio",
    usage: `Fader(h, {
  props: {
    label: "Channel A",
    valueText: "72%",
    value: model.level,
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 240,
    // Optional: printed beside the track.
    figures: levelFigures([0, 6, 12, 20]),
  },
  onEmit: ({ value }) => Message.MovedFader({ value }),
})`,
  },
  {
    slug: "crossfader",
    title: "Crossfader",
    summary:
      "The fader laid flat. It rests in the centre, lights toward whichever deck it favours, and catches on the midpoint.",
    control: "Fader",
    label: "Crossfader",
    min: -1,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Horizontal",
    length: 280,
    unit: "balance",
    usage: `Fader(h, {
  props: {
    label: "Crossfader",
    valueText: "A 40%",
    value: model.balance,
    min: -1,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Horizontal",
    length: 280,
  },
  onEmit: ({ value }) => Message.MovedCrossfader({ value }),
})`,
  },
  {
    slug: "jog",
    title: "Jog wheel",
    summary:
      "An endless platter. Drag it round its centre and it follows your hand; flick it and it coasts to a stop; put a hand back on it and it stops dead. It reports turns, not a value. Its rim can show a segment, a needle or a halo, and its face can be machined or a turntable's silver platter, either following a track's position when given one. A tonearm can lie over it, its stylus moving in across the record as the track plays.",
    control: "Jog",
    label: "Deck A jog",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "turns",
    usage: `JogWheel(h, {
  props: {
    label: "Deck A jog",
    valueText: "1:23.4",
    // All optional. A machined platter with a segment of light unless given.
    ring: "Halo", // "Segment" | "Needle" | "Halo"
    surface: "Turntable", // "Machined" | "Turntable"
    turns: model.position / 1.8, // the track's position, at 33⅓ rpm
    lit: model.playing,
    arm: {
      progress: model.position / model.duration, // parked off the record unless given
      shape: "S", // "S" | "Straight"
      finish: "Silver", // "Silver" | "Black" | "Gold"
      lamp: model.playing,
    },
  },
  onEmit: (event) =>
    event._tag === "Turned"
      ? Message.Scrubbed({ turns: event.turns })
      : Message.TouchedPlatter({ held: event.held }),
})`,
  },
  {
    slug: "pads",
    title: "Performance pads",
    summary:
      "Backlit rubber pads. Each reports how hard it was struck, when it has been held, and when it is let go; what a pad is lit for is up to you. Here a strike sets a cue and holding a pad clears it.",
    control: "Pads",
    label: "Cue pads",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "velocity",
    usage: `Pad(h, {
  key: cue.id,
  props: {
    label: "Cue 1",
    status: cue.set ? "set" : "empty",
    color: "#3aa0ff",
    lit: cue.set,
  },
  onEmit: (event) =>
    event._tag === "Struck"
      ? Message.TriggeredCue({ id: cue.id, velocity: event.velocity })
      : event._tag === "Held"
        ? Message.ClearedCue({ id: cue.id })
        : Message.ReleasedCue({ id: cue.id }),
})`,
  },
  {
    slug: "kill",
    title: "Kill switch",
    summary:
      "A red kill switch under an opaque guard. Opening the guard never fires it: that takes a second press. Momentary, the kill lasts only while the switch is held. Latching, one press throws it and it stays thrown until pressed again or the guard is closed on it. Left alone and not thrown, the guard closes itself.",
    control: "Kill",
    label: "Kill audio",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `KillSwitch(h, {
  props: { label: "Kill audio" },
  onEmit: (event) =>
    event._tag === "Killed"
      ? Message.CutAudio({ cut: event.killed })
      : Message.GuardMoved({ open: event.armed }),
})`,
  },
  {
    slug: "jack",
    title: "Jack",
    summary:
      "A jack socket and its plug. Pressing it asks for the plug in or out; whether anything is connected is yours to say. While you wait for an answer, as when a browser asks permission to listen, the plug rests at the mouth of the socket. It seats with a click, and a lamp shows signal arriving.",
    control: "Jack",
    label: "Line in",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `Jack(h, {
  props: {
    label: "Line in",
    connected: model.input._tag === "Live",
    pending: model.input._tag === "Asking",
    device: model.deviceName,
    signal: model.level,
    feedback: true,
  },
  onEmit: ({ plugged }) =>
    plugged ? Message.RequestedInput() : Message.ReleasedInput(),
})`,
  },
  {
    slug: "display",
    title: "LCD display",
    summary:
      "A pane of readouts in lit segments, with the faint ghost of the unlit ones behind. Here it shows a deck's tempo; it takes any captions and values, so the same pane serves a clock, a level or a key. Turn the knob to change the pitch.",
    control: "Lcd",
    label: "Deck A",
    min: -8,
    max: 8,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "percent",
    usage: `Lcd(h, {
  label: "Deck A",
  ink: "#ffb347",
  readouts: [
    { caption: "BPM", value: model.bpm.toFixed(1), digits: 4, size: "Large" },
    { caption: "Pitch", value: "+2.4", digits: 3, unit: "%" },
    { caption: "Time", value: "1:23.4" },
  ],
})`,
  },
  {
    slug: "steps",
    title: "Step row",
    summary:
      "Sixteen step keys, each with a lamp above it, grouped in fours by colour. A key switches its step on or off, and a white flash marks where playback is. The row reports which key was pressed; the pattern and the clock are yours.",
    control: "Steps",
    label: "Bass drum",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `StepRow(h, {
  props: {
    label: "Bass drum",
    steps: model.pattern,
    playing: model.playhead,
  },
  onEmit: ({ index, on }) => Message.SetStep({ index, on }),
})`,
  },
  {
    slug: "program",
    title: "Program memory",
    summary:
      "A synth's program memory: ten numbered keys, each with a lamp, under a glowing display that names the program in play. A key asks for its program; which programs there are, and which is in play, are yours. With none from memory in play, the display can name one loaded from elsewhere. Where a panel has no room for ten keys a finger can find, ProgramSkip steps through the same memory with two: back and on, round from the last program to the first.",
    control: "Program",
    label: "Milk A programs",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Horizontal",
    length: 0,
    unit: "ratio",
    usage: `ProgramMemory(h, {
  props: {
    label: "Milk A programs",
    names: presets.map((preset) => preset.name),
    selected: model.program,
    columns: 5,
  },
  onEmit: ({ index }) => Message.LoadProgram({ index }),
})

// Two keys in place of ten, on a panel that names the program itself. On one too
// narrow even for that, \`figure\` lights the program over the keys: its number, and its
// name, which travels where the display is too short for it.
ProgramSkip(h, {
  props: {
    label: "Milk A programs",
    names: presets.map((preset) => preset.name),
    selected: model.program,
    figure: true,
  },
  onEmit: ({ index }) => Message.LoadProgram({ index }),
})`,
  },
  {
    slug: "selector",
    title: "Rotary selector",
    summary:
      "A knob that clicks between named positions, with the names printed round it. It has no in-between: it rests on one option or the next. Drag it, use the arrow keys, or press a name.",
    control: "Selector",
    label: "Instrument",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `Selector(h, {
  props: {
    label: "Instrument",
    options: ["BD", "SD", "LT", "MT"],
    value: model.instrument,
  },
  onEmit: ({ value }) => Message.ChoseInstrument({ value }),
})`,
  },
  {
    slug: "toggle",
    title: "Toggle switch",
    summary:
      "A slide switch with two or more positions, lying flat or standing up. A tap throws it to the next position; a drag takes it where you leave it.",
    control: "Toggle",
    label: "Variation",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `Toggle(h, {
  props: {
    label: "Variation",
    options: ["A", "AB", "B"],
    value: model.variation,
    orientation: "Horizontal",
  },
  onEmit: ({ value }) => Message.ChoseVariation({ value }),
})`,
  },
  {
    slug: "button",
    title: "Push button",
    summary:
      "A big transport button: a brushed metal face in a ring of light, in any colour. It reports a press and a release; whether the ring is lit, dark or breathing is yours to say. Here Cue lights while held, and Play latches. As a Key it is a rectangular function key with a lamp along its top: Sync latches, and Eject is out of use.",
    control: "Button",
    label: "Transport",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `PushButton(h, {
  props: {
    label: "Play or pause",
    legend: "PLAY",
    ring: "#39e06a",
    lit: model.playing,
    pulse: !model.playing,
  },
  onEmit: (event) =>
    event._tag === "Pressed" ? Message.ToggledPlay() : undefined,
})

PushButton(h, {
  props: {
    label: "Sync",
    legend: "SYNC",
    shape: "Key",
    ring: "#3aa0ff",
    lit: model.synced,
    // A latching key is heard as pressed while it is on.
    on: model.synced,
    disabled: !model.loaded,
  },
  onEmit: (event) =>
    event._tag === "Pressed" ? Message.ToggledSync() : undefined,
})`,
  },
  {
    slug: "slot",
    title: "Slot",
    summary:
      "Where files go in, the way a deck takes a disc or a console a cartridge. Press the slot to open the picker, or bring a file over it and its mouth lights to take it. What it holds is yours to say, and it draws it: a disc's edge spinning in the mouth while it reads, a cartridge standing in its port, a status lamp and a readout. Here the disc slot takes audio files and the port takes .milk presets; anything else is refused.",
    control: "Slot",
    label: "Load track",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `Slot(h, {
  props: {
    label: "Load track for deck A",
    legend: "LOAD TRACK",
    media: "Disc",
    accept: [".mp3", "audio/mpeg"],
    // What it holds is yours to say: Empty, Reading, Loaded or Failed.
    status: model.reading
      ? SlotStatus.Reading({ step: "decoding" })
      : model.track
        ? SlotStatus.Loaded({ name: model.track })
        : SlotStatus.Empty(),
    accent: "#3aa0ff",
  },
  // Chosen in the picker or dropped on the slot: checking them is yours too.
  onEmit: ({ files }) => Message.ChoseTrack({ files }),
})

Slot(h, {
  props: {
    label: "Load preset",
    legend: "LOAD",
    media: "Cartridge",
    accept: [".milk"],
    status: model.preset
      ? SlotStatus.Loaded({ name: model.preset })
      : SlotStatus.Empty(),
  },
  onEmit: ({ files }) => Message.ChosePreset({ files }),
})`,
  },
  {
    slug: "library",
    title: "Entry and track list",
    summary:
      "The two controls a player's library browser is made of. An entry is a window to type into: a caption printed above a recessed display, what is typed lit in it, and Enter to act on it. It brings the keyboard and the browser's help that suit what it takes: words, a secret, a web address or a search. A track list shows tracks on a display, one to a line with a dimmer second line, and each line is a key: press it, or Tab to it and press Enter, to ask for that track. The track you hold is lit. Here typing searches a small made-up library as you go.",
    control: "Library",
    label: "Search the library",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `Entry(h, {
  props: {
    label: "Search the library",
    legend: "SEARCH",
    // What is typed is yours to keep and pass back.
    value: model.search,
    kind: "Search",
    placeholder: "Title, artist or album",
  },
  // Changed as each key is typed, Submitted on Enter.
  onEmit: (event) =>
    event._tag === "Submitted"
      ? Message.Searched({ query: event.value })
      : Message.Typed({ query: event.value }),
})

TrackList(h, {
  props: {
    label: "Search results",
    rows: model.results.map((track) => ({
      id: track.id,
      title: track.title,
      detail: track.artist + " · " + track.album,
    })),
    empty: model.searching ? "Searching" : "No matches",
    // The track you hold, lit in the list.
    current: model.loaded,
  },
  onEmit: ({ id }) => Message.Chose({ id }),
})`,
  },
  {
    slug: "waveform",
    title: "Waveform",
    summary:
      "A track's loudness drawn end to end, the part already played lit, with a playhead you can drag. It is a seek bar: press or drag anywhere to ask for that place. Given a beat grid it draws the track's beats over it as a DJ counts them: a tick for each beat, a line for each bar, a brighter one every four bars and a flagged one at each phrase. Lines that would stand closer than 6px are left out, so a whole track shows its phrases and a short loop every beat. Given marks, the places kept in a track such as its hot cues, it stands each on the bar as a hairline under a tab in the mark's own colour. Marks closer together than a tab is wide hang their tabs in steps, each a little under the one before, so every colour shows however narrow the bar. The shape is drawn with foldkit-viz.",
    control: "Waveform",
    label: "Track position",
    min: 0,
    max: 1,
    rest: 0,
    taper: "Linear",
    orientation: "Vertical",
    length: 0,
    unit: "ratio",
    usage: `const { low, high } = envelope(samples, 240);

Waveform(h, {
  props: {
    label: "Track position",
    valueText: "0:12 of 0:40",
    low,
    high,
    progress: model.position / model.duration,
    // Optional. The beat as it was followed through the track, in seconds.
    grid: { beats: gridBeats([{ from: 0, bpm: 126, beat: 0.21 }], model.duration) },
    // Optional. Places kept in the track, each from 0 to 1, in the colour of its pad.
    marks: [{ at: model.cue / model.duration, color: "#ff6265" }],
  },
  onEmit: ({ position }) => Message.Sought({ position }),
})`,
  },
  {
    slug: "meter",
    title: "Level meter",
    summary:
      "A ladder of lamps that climbs with the signal, green through amber to red, on a decibel scale so each segment is the same step in loudness. A held peak marks the highest it reached, the top lamp is an over lamp that latches when the signal reaches full scale, and MeterScale prints its figures beside it, each where that level lights the ladder to. It only displays: the level is yours to supply. Pull the fader down to see it follow.",
    control: "Meter",
    label: "Level",
    min: 0,
    max: 1,
    rest: 1,
    taper: "Linear",
    orientation: "Vertical",
    length: 180,
    unit: "ratio",
    usage: `Meter(h, {
  label: "Left",
  level: model.left,
  peak: model.leftPeak.level,
  over: model.leftOver.lit,
  segments: 16,
  orientation: "Vertical",
})

// The scale, printed beside it:
MeterScale(h, { orientation: "Vertical" })

// Once a frame, keep the held peak and the over lamp. The lamp is kept by the
// loudest sample since the last frame, not the level drawn:
holdPeak(model.leftPeak, model.left, delta)
holdOver(model.leftOver, loudest, delta)`,
  },
];

export function format(unit: Story["unit"], value: number) {
  switch (unit) {
    case "decibels":
      return (value > 0 ? "+" : "") + value.toFixed(1) + " dB";
    case "hertz":
      return value < 1000 ? value.toFixed(0) + " Hz" : (value / 1000).toFixed(1) + " kHz";
    case "percent":
      return (value > 0 ? "+" : "") + value.toFixed(1) + "%";
    case "velocity":
      return value === 0 ? "Strike a pad" : "Velocity " + value.toFixed(2);
    case "turns":
      return (value > 0 ? "+" : "") + value.toFixed(2) + " turns";
    case "ratio":
      return Math.round(value * 100) + "%";
    case "balance": {
      const amount = Math.round(Math.abs(value) * 100);
      return amount === 0 ? "Centre" : (value < 0 ? "A " : "B ") + amount + "%";
    }
  }
}
