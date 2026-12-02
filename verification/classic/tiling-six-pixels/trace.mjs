import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

const [native, browser, probes, output] = process.argv.slice(2);
if (!output)
  throw Error(
    "Supply native frame captures, browser normal captures, coordinate probe captures and the output JSON",
  );
const width = 640,
  height = 400;
const read = (root, file) => readFileSync(join(root, file));
function ppm(path) {
  const bytes = readFileSync(path);
  const header = Buffer.from("P6\n640 400\n255\n");
  if (
    !bytes.subarray(0, header.length).equals(header) ||
    bytes.length !== header.length + width * height * 3
  )
    throw Error(path);
  return bytes.subarray(header.length);
}
function png(path) {
  const image = PNG.sync.read(readFileSync(path));
  if (image.width !== width || image.height !== height) throw Error(path);
  return image.data;
}
const pair = (fn) => [fn(0), fn(1)];
const natural = [ppm(join(native, "60.ppm")), png(join(browser, "final.png"))];
const texture = Object.fromEntries(
  ["overlay", "warp", "feedback", "blur1", "prior1"].map((s) => [
    s,
    [read(native, "60-" + s + ".rgba"), read(browser, s + ".rgba")],
  ]),
);
const diagnostic = Object.fromEntries(
  [
    "main-x",
    "main-y",
    "warpMesh-x",
    "warpMesh-y",
    "feedback-x",
    "feedback-y",
    "dx",
    "dy",
    "blur",
  ].map((s) => [s, [ppm(join(probes, s, "60.ppm")), png(join(probes, s, "browser.png"))]]),
);
function pixel(image, stride, position, w = width) {
  const i = stride * (position[0] + w * position[1]);
  return Array.from(image.subarray(i, i + 3));
}
function unit(name, engine, position) {
  const [a, b, c] = pixel(diagnostic[name][engine], 3 + engine, position);
  return (65536 * a + 256 * b + c) / 16777216;
}
function uv(stage, engine, position) {
  return ["x", "y"].map((lane) => unit(stage + "-" + lane, engine, position));
}
function footprint(stage, coordinates, channel) {
  const small = ["blur1", "prior1"].includes(stage);
  const w = small ? 160 : width,
    h = small ? 100 : height;
  const wrap = (x, n) => (small ? Math.max(0, Math.min(n - 1, x)) : ((x % n) + n) % n);
  const position = coordinates.map(([u, v]) => [u * w - 0.5, v * h - 0.5]);
  const base = position.map(([x, y]) => [Math.floor(x), Math.floor(y)]);
  if (base[0].some((x, i) => x !== base[1][i])) throw Error("Different filter footprint " + stage);
  const taps = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ].map(([i, j]) => {
    const xy = [wrap(base[0][0] + i, w), wrap(base[0][1] + j, h)];
    return {
      xy,
      levels: pair((e) => {
        const rgb = pixel(texture[stage][e], 4, xy, w);
        return channel === "red" ? rgb[0] : rgb;
      }),
    };
  });
  return {
    base: base[0],
    subtexel: position.map(([x, y]) => [x - Math.floor(x), y - Math.floor(y)]),
    taps,
  };
}
const warpPoints = new Map();
function traceWarp(position) {
  const key = position.join(",");
  if (warpPoints.has(key)) return;
  const mesh = pair((e) => uv("warpMesh", e, position));
  const feedback = pair((e) => uv("feedback", e, position));
  const warp = pair((e) => pixel(texture.warp[e], 4, position)[0]);
  const overlay = pair((e) => pixel(texture.overlay[e], 4, position)[0]);
  if (warp.some((red, i) => red !== overlay[i])) throw Error("Overlay modified sampled red " + key);
  const prior = footprint("prior1", mesh, "rgb");
  if (prior.taps.some((tap) => tap.levels.some((rgb) => rgb[0] > 229 || rgb[1] > 229)))
    throw Error("Unsaturated blur displacement " + key);
  const incoming = footprint("feedback", feedback, "red");
  warpPoints.set(key, {
    xy: position,
    warpAndOverlayRed: warp,
    meshUV: mesh,
    inputUV: feedback,
    priorBlurBase: prior.base,
    priorBlurMaximumRG: Math.max(
      ...prior.taps.flatMap((t) => t.levels.flatMap((rgb) => rgb.slice(0, 2))),
    ),
    feedbackBase: incoming.base,
    feedbackRed: incoming.taps.map((t) => t.levels),
  });
}
const pointTrace = [];
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++) {
    const xy = [x, y],
      rgb = pair((e) => pixel(natural[e], 3 + e, xy));
    if (!rgb[0].some((v, i) => Math.abs(v - rgb[1][i]) > 16)) continue;
    const main = pair((e) => uv("main", e, xy));
    const samples = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ].map(([dx, dy]) => {
      const red = footprint(
        "overlay",
        main.map(([u, v]) => [u + dx / width, v + dy / height]),
        "red",
      );
      for (const tap of red.taps) if (tap.levels[0] !== tap.levels[1]) traceWarp(tap.xy);
      return { base: red.base, red: red.taps.map((t) => t.levels) };
    });
    const gradient = pair((e) => ["dx", "dy"].map((s) => (unit(s, e, xy) - 0.5) * 2));
    const blur = footprint("blur1", main, "rgb");
    const blurRGB = pair((e) => pixel(diagnostic.blur[e], 3 + e, xy));
    const q30 = Number(
      read(native, "uniforms.tsv").toString().trim().split("\n")[1].split("\t")[5],
    );
    const reconstructed = pair((e) => {
      const denominator = Math.hypot(
        ...main[e].map((z, k) => 0.2 * Math.cos(z * 16) - 8 * gradient[e][k]),
      );
      return blurRGB[e].map((c) =>
        Math.max(0, Math.min(255, Math.round(0.8 * (2 * q30 * c + (0.04 * 255) / denominator)))),
      );
    });
    if (reconstructed.some((r, e) => r.some((v, i) => Math.abs(v - rgb[e][i]) > 1)))
      throw Error("Output reconstruction " + xy + ": " + reconstructed + " vs " + rgb);
    pointTrace.push({
      xy,
      rgb,
      mainUV: main,
      gradient,
      mainSamples: samples,
      blurBase: blur.base,
      blurRGB,
      blurTexels: blur.taps.map((t) => t.levels),
      reconstructedRGB: reconstructed,
    });
  }
if (pointTrace.length !== 6) throw Error("Expected six natural outliers, got " + pointTrace.length);
const rows = (v) =>
  JSON.stringify(v, (_, x) => (typeof x === "number" ? Number(x.toPrecision(9)) : x));
writeFileSync(
  output,
  '{\n  "frame": 60,\n  "engines": ["projectM", "Widmo"],\n  "composite": [\n    ' +
    pointTrace.map(rows).join(",\n    ") +
    '\n  ],\n  "warpSources": [\n    ' +
    [...warpPoints.values()].map(rows).join(",\n    ") +
    "\n  ]\n}\n",
);
