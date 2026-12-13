import { Sheet } from "@pleat/core";
import "./shell";
import "./branding";
// The desk and player share selectors. Keep the original order for equal-specificity rules.
import "./dj/desk";
import "./dj/track";
import "./dj/program";
import "./dj/transport";
import "./dj/mixer";
import "./dj/upright";
import "./dj/landscape";
import "./dj/readouts";
import "./dj/disco";
import "./dj/skin";
import "./dj/compact";
import "./player/transport";
import "./player/layout";
import "./player/case";

// Keep page layouts above library atoms, including the waveform and cabinet.
export const stylesheet = `@layer pleat, mleko; @layer mleko { ${Sheet.render()} }`;
