import { AtomRegistry } from "effect/reactivity";

import { islands } from "./islands.ts";

// The prerender's own registry: every atom is at its first value.
export default islands.serverRuntime({ layer: AtomRegistry.layer });
