import type { Skin } from "./brand";

// The Mleko theme dresses the Player's panel in cream, matte, as the brand's ground.
// Turning it off puts back the dress from before, unless the panel was re-dressed while
// the theme was on: then the user's own choice stays.

interface Dress {
  readonly colourway: string;
  readonly finish: string;
}
export const mlekoDress = { colourway: "Cream", finish: "Matte" } as const;

/** `model` dressed for `skin`, remembering in `undressed` what to put back. */
export function dressedFor<M extends Dress & { readonly undressed: Dress | null }>(
  skin: Skin,
  model: M,
): M {
  if (skin === "Mleko")
    return model.undressed === null
      ? { ...model, ...mlekoDress, undressed: { colourway: model.colourway, finish: model.finish } }
      : model;
  if (model.undressed === null) return model;
  const unchanged = model.colourway === mlekoDress.colourway && model.finish === mlekoDress.finish;
  return { ...model, ...(unchanged ? model.undressed : {}), undressed: null };
}

/**
 * `model` put in a case that brings the panel `brought`. Without the theme the panel
 * takes it at once. With the theme on, the panel stays in the theme's dress and `brought`
 * is what comes back when the theme goes off.
 */
export function casedFor<M extends Dress & { readonly undressed: Dress | null }>(
  brought: Pick<M, "colourway" | "finish">,
  model: M,
): M {
  const dress = { colourway: brought.colourway, finish: brought.finish };
  return model.undressed === null
    ? { ...model, ...dress }
    : { ...model, ...mlekoDress, undressed: dress };
}
