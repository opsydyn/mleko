import type { PNG } from "pngjs";
export function compare(a: PNG, b: PNG) {
  const w = a.width,
    h = a.height;
  if (w !== b.width || h !== b.height) throw new Error("Image size differs");
  let sum = 0,
    changed = 0;
  const active = [0, 0],
    matched = [0, 0],
    images = [a, b];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x);
      let peak = 0;
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(a.data[i + c]! - b.data[i + c]!);
        sum += d;
        peak = Math.max(peak, d);
      }
      if (peak > 16) changed++;
      if (x < 16 || y < 16 || x >= w - 16 || y >= h - 16) continue;
      for (let s = 0; s < 2; s++) {
        if (images[s]!.data[i]! <= 48) continue;
        active[s] = active[s]! + 1;
        let near = false;
        for (let dy = -2; dy <= 2 && !near; dy++)
          for (let dx = -2; dx <= 2; dx++)
            if (images[1 - s]!.data[i + 4 * (dy * w + dx)]! > 48) {
              near = true;
              break;
            }
        if (near) matched[s] = matched[s]! + 1;
      }
    }
  return {
    mae: sum / (w * h * 3),
    changed: changed / (w * h),
    active,
    precision: active[0] ? matched[0]! / active[0] : null,
    recall: active[1] ? matched[1]! / active[1] : null,
  };
}
