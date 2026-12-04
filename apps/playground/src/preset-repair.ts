// SHA-256 of the original bytes qualified in verification/classic/import-recovery.
type Boundary = "beat" | "treble" | "semicolon";
const boundaries = new Map<string, Boundary>([
  ["1aa1347318e15dd91d0bd3366abbba2ce115259ab66da811624418c71af10338", "semicolon"],
  ["faa4e13dca07df3fcb8be4ce98bdbe8ad2c71ae33c45299a05923b6f5f753caa", "treble"],
  ["105bbc02b96d84e02cd4fe46a63a74403467a2d591b620a6040943b9286de0c9", "beat"],
  ["2a10984a991bf01c4a7188413aa5eaee941165a1f4a6311b6892d25bf7d3be8d", "beat"],
  ["323935343c1167c7d16cb39810dfa0435738493d602b54cf8e373ce87533ac1f", "beat"],
  ["c0732e6fd749b1c882109200bd2d284ce2ade9a644b8e53da23371f078ab4c31", "beat"],
  ["483032b16917fcc1ad60fd5d6afbc9ce2e86d973142e9c8e39d03e12673753be", "beat"],
  ["64f944e3688e8e3714b1ef904e91b8c301af7a85356d629db5d5ffaa3d217080", "beat"],
  ["93756087e4f5c11d23e39240c9acee14429e0057cd2455a5282df77d3972f16a", "beat"],
  ["e8efe8f033e9ca762be0b5cc3ecc3111ad18b5fad4deda80d2d8793520d6e75f", "beat"],
  ["1cf9b8733a73194a4e5449a3b7f483958746aca3fa7efd4daff5f7ec09c0b76c", "beat"],
]);

export async function repairedCopy(file: File) {
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const boundary = boundaries.get(hash);
  if (!boundary) return;
  const text = new TextDecoder().decode(bytes);
  const experimental = boundary === "semicolon";
  const repaired = experimental
    ? text.replace("yspeed = yspeed - cy", "yspeed = yspeed - cy;")
    : boundary === "treble"
      ? text.replace(/(,t)(\r?\nper_pixel_2=)(reb_Att)/, "$1$3$2")
      : text.replace(/(k1 =  is_)(\r?\nper_frame_\d+=)(beat)/, "$1$3$2");
  const name = file.name.replace(
    /\.milk$/i,
    experimental ? " (experimental repair).milk" : " (repaired).milk",
  );
  return { file: new File([repaired], name, { type: file.type }), experimental };
}

export interface RepairOffer {
  readonly experimental: boolean;
  readonly load: () => void;
}
