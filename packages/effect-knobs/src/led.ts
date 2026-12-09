import type { Html } from "effect/ui/html";
import { Var } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool } from "effect";

import { given } from "./decide.ts";
import { Lamp, lampInk } from "./lamp.ts";

/**
 * An indicator lamp: a round `Lamp`, on or off, red unless `color` says otherwise. Sized by
 * the text around it: set `font-size` on a parent to scale it. With a `label` it is
 * announced as that label and whether it is on; without one it is decoration.
 */
export const Led = <M>(
  h: Html.H<M>,
  options: {
    readonly on: boolean;
    /** The lit colour, as any CSS colour. Prefer a `Lamp` in one of the shared colours. */
    readonly color?: string | undefined;
    readonly label?: string | undefined;
  },
) =>
  Lamp(h, {
    kind: "Round",
    colour: "Red",
    level: Bool.match(options.on, { onTrue: () => 1, onFalse: () => 0 }),
    label: options.label,
  }).pipe(css(given(options.color, (colour) => Var.bind(lampInk, colour))));
