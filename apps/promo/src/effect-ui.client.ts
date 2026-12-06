import { AtomRegistry } from "effect/reactivity";

import { islands } from "./islands.ts";

// Built once, when the first island on the page starts. Every island then reads and
// writes the same registry, which is what lets one island's knob move another's display.
export default islands.clientRuntime({ layer: AtomRegistry.layer });
