import { defineIslands } from "@opsydyn/astro-effect-ui/runtime";
import type { AtomRegistry } from "effect/reactivity";

// The one service every island shares: the registry the desk's atoms live in.
export const islands = defineIslands<AtomRegistry.AtomRegistry>();
