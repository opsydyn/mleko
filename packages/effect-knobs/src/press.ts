import { Effect, Queue, Stream } from "effect";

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

// The press, its movement and its release travel down one stream, so they always
// arrive in order. Were the release heard separately, a quick tap could deliver it
// before the press and leave the control held for good.
export const presses = <A, M = never>(
  node: HTMLElement,
  read: (event: PointerEvent, box: DOMRect) => A,
  follow?: Follow<M>,
) =>
  Stream.callback<Press<A, M>>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let pressed = false;
        let frame: number | undefined;
        const flush = () => {
          frame = undefined;
          const value = follow?.take();
          if (value !== undefined) Queue.offerUnsafe(queue, { _tag: "Move", value });
        };
        const down = (event: PointerEvent) => {
          if (event.button !== 0) return;
          pressed = true;
          Queue.offerUnsafe(queue, {
            _tag: "Down",
            value: read(event, node.getBoundingClientRect()),
          });
          // A pointer that is already gone cannot be captured; the press still
          // stands and ends when the pointer is released over the element.
          try {
            node.setPointerCapture(event.pointerId);
          } catch {}
        };
        const move = (event: PointerEvent) => {
          if (!pressed || !follow) return;
          // A browser hands over one movement per frame and keeps the rest inside it.
          const parts = event.getCoalescedEvents?.() ?? [];
          for (const part of parts.length > 0 ? parts : [event]) follow.move(part);
          frame ??= requestAnimationFrame(flush);
        };
        const up = () => {
          if (!pressed) return;
          pressed = false;
          if (frame !== undefined) cancelAnimationFrame(frame);
          // Whatever the hand did last goes out before the release.
          flush();
          Queue.offerUnsafe(queue, { _tag: "Up" });
        };
        node.addEventListener("pointerdown", down);
        node.addEventListener("pointermove", move);
        node.addEventListener("pointerup", up);
        node.addEventListener("pointercancel", up);
        return () => {
          if (frame !== undefined) cancelAnimationFrame(frame);
          node.removeEventListener("pointerdown", down);
          node.removeEventListener("pointermove", move);
          node.removeEventListener("pointerup", up);
          node.removeEventListener("pointercancel", up);
        };
      }),
      (remove) => Effect.sync(remove),
    ),
  );
