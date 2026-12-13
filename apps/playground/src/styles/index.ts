import { Sheet } from "@pleat/core";
import "./shell";
import "./branding";

// Keep page layouts above library atoms, including the waveform and cabinet.
export const stylesheet = `@layer pleat, mleko; @layer mleko { ${Sheet.render()} }`;
