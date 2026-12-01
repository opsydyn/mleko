import type { Orientation, Taper } from "effect-knobs";

export interface Story {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly control: "Knob" | "Fader";
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly rest: number;
  readonly taper: Taper;
  readonly orientation: Orientation;
  readonly length: number;
  readonly unit: "ratio" | "decibels" | "hertz" | "balance";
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
      "A vertical fader with a frosted-glass cap. The cap stays under the pointer, and the lit track shows through it, blurred.",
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
];

export function format(unit: Story["unit"], value: number) {
  switch (unit) {
    case "decibels":
      return (value > 0 ? "+" : "") + value.toFixed(1) + " dB";
    case "hertz":
      return value < 1000 ? value.toFixed(0) + " Hz" : (value / 1000).toFixed(1) + " kHz";
    case "ratio":
      return Math.round(value * 100) + "%";
    case "balance": {
      const amount = Math.round(Math.abs(value) * 100);
      return amount === 0 ? "Centre" : (value < 0 ? "A " : "B ") + amount + "%";
    }
  }
}
