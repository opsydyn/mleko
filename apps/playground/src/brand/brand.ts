// The product's name and its wordmark. The wordmark is cream with an orange dot, drawn
// for dark grounds, so it sits on the page's own near-black.
import wordmark from "./mleko-wordmark.svg?url";

export const brandName = "Mleko";
// The page's look. Standard is the studio grey; Mleko is the brand's black, cream and
// orange. The wordmark switches between them.
export const skins = ["Standard", "Mleko"] as const;
export type Skin = (typeof skins)[number];
export { wordmark };
