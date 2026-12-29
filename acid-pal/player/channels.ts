export const channels = [
  { label: "Cutoff", min: 40, max: 6000, taper: "Log", unit: "Hz" },
  { label: "Resonance", min: 0, max: 1, taper: "Linear", unit: "%" },
  { label: "Env Mod", min: 0, max: 1, taper: "Linear", unit: "%" },
  { label: "Decay", min: 60, max: 1500, taper: "Log", unit: "ms" },
  { label: "Accent", min: 0, max: 1, taper: "Linear", unit: "%" },
] as const
