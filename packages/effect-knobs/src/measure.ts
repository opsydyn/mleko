import { Mount } from "effect/ui";
import { Option, Queue, Stream } from "effect";

import { listening } from "./press.ts";

// A fader's travel is a length in pixels, and how many pixels a panel has is the page's
// to know. This is how a view is told: the width of the element it is mounted on, so
// what stands on it can be given a length that fits.

/**
 * The width of `node` in whole pixels: as it stands, and again each time it changes. A
 * width is never told twice running, and where the page cannot say when an element is
 * resized, it is told once.
 */
export const widths = (node: HTMLElement) =>
  Stream.callback<number>((queue) =>
    listening(() => {
      let told: number | undefined;
      const tell = () => {
        const width = Math.round(node.clientWidth);
        const changed = width !== told;
        told = width;
        return changed && Queue.offerUnsafe(queue, width);
      };
      const observer = Option.map(
        Option.fromNullishOr(node.ownerDocument.defaultView?.ResizeObserver),
        (Observer) => new Observer(tell),
      );
      Option.map(observer, (watching) => watching.observe(node));
      tell();
      return () => {
        Option.map(observer, (watching) => watching.disconnect());
      };
    }),
  );

/** The width, in pixels, of the element this is mounted on, whenever it changes. */
export const Measure = Mount.makeStream("Measure", {}, widths);
