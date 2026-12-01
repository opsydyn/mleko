import type { Html } from "@effect/ui/html";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";

// The lamp's colour when lit. Red unless the caller says otherwise, as most are.
const ink = Var.string("led-ink", { fallback: "#ff3b30" });

const lamp = Style.make({
  display: "inline-block",
  // Sized by the text around it: set `font-size` on a parent to scale the lamp.
  width: "1em",
  height: "1em",
  borderRadius: "50%",
  flex: "none",
  // Unlit, a lamp still shows a trace of its colour through the lens.
  background: `color-mix(in srgb, ${ink} 20%, #0b0b0c)`,
  boxShadow: "inset 0 1px 1.5px rgb(0 0 0 / 0.85), 0 0.5px 0 rgb(255 255 255 / 0.16)",
}).pipe(
  Style.when(When.motionSafe, { transition: "background 40ms linear, box-shadow 40ms linear" }),
  Style.when(When.data("lit"), {
    background: `radial-gradient(circle at 40% 34%, #ffffff, ${ink} 46%, color-mix(in srgb, ${ink} 62%, #000000))`,
    boxShadow: `0 0 0.7em ${ink}, 0 0 0.2em ${ink}, inset 0 0.5px 0.5px rgb(255 255 255 / 0.6)`,
  }),
);

/**
 * An indicator lamp. With a `label` it is announced as that label and whether it is on;
 * without one it is decoration beside something that already says so.
 */
export const Led = <M>(
  h: Html.H<M>,
  options: {
    readonly on: boolean;
    /** The lit colour, as any CSS colour. */
    readonly color?: string | undefined;
    readonly label?: string | undefined;
  },
) => {
  const named =
    options.label === undefined
      ? h.span.attr("aria-hidden", "true")
      : h.span.attrs({
          role: "img",
          "aria-label": `${options.label}, ${options.on ? "on" : "off"}`,
        });
  return named
    .attr("data-lit", options.on ? "" : undefined)
    .pipe(css(lamp, options.color === undefined ? undefined : Var.bind(ink, options.color)));
};
