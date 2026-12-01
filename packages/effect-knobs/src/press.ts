import { Array as Arr, Boolean as Bool, Effect, Option, Queue, Stream } from "effect";

import { attempt, primary } from "./decide.ts";

// A press read from the element itself, for controls that need to know where the
// element is on screen, how hard it was pressed, or the path the pointer took.
export type Press<A, M = never> =
  | { readonly _tag: "Down"; readonly value: A }
  | { readonly _tag: "Move"; readonly value: M }
  | { readonly _tag: "Up" };

// How a control follows the pointer during a press. `move` hears every movement the
// browser has, including those it merged into one event; `take` hands over what has
// built up since it was last asked, at most once a frame.
export interface Follow<M> {
  move(event: PointerEvent): void;
  take(): M | undefined;
}

/**
 * Listeners on the page for as long as a stream is read: `attach` adds them and
 * returns what removes them.
 */
export const listening = (attach: () => () => void) => {
  const attached = Effect.sync(attach);
  return Effect.acquireRelease(attached, (detach) => Effect.sync(detach));
};

// The press, its movement and its release travel down one stream, so they always
// arrive in order. Were the release heard separately, a quick tap could deliver it
// before the press and leave the control held for good.
export const presses = <A, M = never>(
  node: HTMLElement,
  read: (event: PointerEvent, box: DOMRect) => A,
  follow?: Follow<M>,
) =>
  Stream.callback<Press<A, M>>((queue) =>
    listening(() => {
      let pressed = false;
      let frame: number | undefined;
      const cancelFrame = () => Option.map(Option.fromUndefinedOr(frame), cancelAnimationFrame);
      const flush = () => {
        frame = undefined;
        Option.map(Option.fromUndefinedOr(follow?.take()), (value) =>
          Queue.offerUnsafe(queue, { _tag: "Move", value }),
        );
      };
      const press = (event: PointerEvent) => {
        pressed = true;
        Queue.offerUnsafe(queue, {
          _tag: "Down",
          value: read(event, node.getBoundingClientRect()),
        });
        // A pointer that is already gone cannot be captured; the press still
        // stands and ends when the pointer is released over the element.
        attempt(() => node.setPointerCapture(event.pointerId));
      };
      const down = (event: PointerEvent) =>
        Option.map(Option.fromUndefinedOr(primary(event.button, event)), press);
      const trace = (event: PointerEvent, path: Follow<M>) => {
        // A browser hands over one movement per frame and keeps the rest inside it.
        Arr.match(event.getCoalescedEvents?.() ?? [], {
          onEmpty: () => [event],
          onNonEmpty: (parts) => parts,
        }).forEach((part) => path.move(part));
        frame ??= requestAnimationFrame(flush);
      };
      const move = (event: PointerEvent) =>
        Bool.match(pressed, {
          onFalse: () => undefined,
          onTrue: () => Option.map(Option.fromUndefinedOr(follow), (path) => trace(event, path)),
        });
      const release = () => {
        pressed = false;
        cancelFrame();
        // Whatever the hand did last goes out before the release.
        flush();
        Queue.offerUnsafe(queue, { _tag: "Up" });
      };
      const up = () => Bool.match(pressed, { onFalse: () => undefined, onTrue: release });
      node.addEventListener("pointerdown", down);
      node.addEventListener("pointermove", move);
      node.addEventListener("pointerup", up);
      node.addEventListener("pointercancel", up);
      return () => {
        cancelFrame();
        node.removeEventListener("pointerdown", down);
        node.removeEventListener("pointermove", move);
        node.removeEventListener("pointerup", up);
        node.removeEventListener("pointercancel", up);
      };
    }),
  );
