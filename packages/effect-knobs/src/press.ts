import { Effect, Queue, Stream } from "effect";

// A press read from the element itself, for controls that need to know where the
// element is on screen or how hard it was pressed.
export type Press<A> = { readonly _tag: "Down"; readonly value: A } | { readonly _tag: "Up" };

// The press and its release travel down one stream, so they always arrive in order.
// Were the release heard separately, a quick tap could deliver it before the press
// and leave the control held for good.
export const presses = <A>(node: HTMLElement, read: (event: PointerEvent, box: DOMRect) => A) =>
  Stream.callback<Press<A>>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const down = (event: PointerEvent) => {
          if (event.button !== 0) return;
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
        const up = () => Queue.offerUnsafe(queue, { _tag: "Up" });
        node.addEventListener("pointerdown", down);
        node.addEventListener("pointerup", up);
        node.addEventListener("pointercancel", up);
        return () => {
          node.removeEventListener("pointerdown", down);
          node.removeEventListener("pointerup", up);
          node.removeEventListener("pointercancel", up);
        };
      }),
      (remove) => Effect.sync(remove),
    ),
  );
