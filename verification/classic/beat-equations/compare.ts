// bun compare.ts PRESET_PACK NATIVE_PROBE NATIVE_REFERENCE
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { compileEquations, registers } from "../../../packages/mleko/src/eel";
import { importMilk } from "../../../packages/mleko/src/import-milk";
import { legacyPreset } from "../../../packages/mleko/src/legacy-preset";
import baseline from "../multi-images/corpus.json";

const [pack, probe, reference] = process.argv.slice(2);
if (!pack || !probe || !reference)
  throw new Error("Supply the preset directory, evaluator probe and native renderer");
const work = mkdtempSync(join(tmpdir(), "mleko-beat-"));
console.error("Native captures:", work);
function render(path: string, directory: string) {
  mkdirSync(directory);
  const r = spawnSync(reference!, [resolve(path), directory], {
    encoding: "utf8",
    env: {
      ...process.env,
      MLEKO_TRACE: join(directory, "signals.f32"),
      MLEKO_TEXTURE_DIR: resolve("packages/mleko/assets"),
    },
  });
  if (r.error || r.signal || r.status === null) throw new Error(String(r.error ?? r.signal));
  const frames = [1, 30, 60, 90, 120].filter((n) => existsSync(join(directory, n + ".ppm")));
  if (r.status === 0 && frames.length === 5) return { exit: 0, frames };
  if (r.status === 2 && frames.length === 0 && r.stderr.includes("Preset failed: " + resolve(path)))
    return { exit: 2, frames };
  throw new Error("Unexpected native result " + r.status + " " + r.stderr);
}
const targets = baseline.rows.filter(
  (r) => r.error === "per_frame: Error: Unexpected equation token beat",
);
if (targets.length !== 8) throw new Error("Expected eight originals");
const observations = targets.map(({ name, sha256 }) => {
  const path = join(pack, name);
  const bytes = readFileSync(path);
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw new Error(name);
  const source = bytes.toString("utf8");
  let mlekoError: string | undefined;
  try {
    importMilk(source);
  } catch (e) {
    mlekoError = String(e);
  }
  if (!mlekoError?.endsWith("Unexpected equation token beat"))
    throw new Error(name + ": " + mlekoError);
  const native = (mode: string) => {
    const r = spawnSync(probe, [path, mode], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(name + ": native probe " + r.status + " " + r.stderr);
    return r.stdout.trim();
  };
  const code = legacyPreset(source).text("per_frame");
  const split = code.indexOf("is_\nbeat");
  if (split < 0) throw new Error(name + ": missing boundary");
  const beatLine = code.slice(0, split).split("\n").length + 1;
  const nativeError = native("original");
  if (nativeError !== "rejected\t" + beatLine + "\t1\tsyntax error, unexpected VAR")
    throw new Error(nativeError);
  const controls = (["prefix", "joined"] as const).map((mode) => {
    const run = compileEquations(
      mode === "prefix"
        ? code.slice(0, code.lastIndexOf(";", split) + 1)
        : code.replace("is_\nbeat", "is_beat"),
    );
    const state = registers();
    const rows = native(mode).split("\n");
    if (rows.length !== 120) throw new Error(name + ": " + rows[0]);
    const checkpoints = [];
    let onsets = 0,
      nonzeroK1 = 0;
    for (let i = 0; i < rows.length; i++) {
      const frame = i + 1;
      Object.assign(state, {
        frame,
        fps: 60,
        time: frame / 60,
        bass: frame % 19 === 0 ? 3 : 0.125,
        mid: 0.25,
        treb: 0.5,
      });
      run(state);
      const expected = rows[i]!.split("\t").map(Number);
      const actual = [frame, ...["beat", "is_beat", "index", "k1"].map((k) => state[k] ?? 0)];
      if (expected.length !== 5 || !actual.every((x, j) => x === expected[j]))
        throw new Error(name + " " + mode + " frame " + frame + ": " + actual + " vs " + expected);
      onsets += Number(actual[2] !== 0);
      nonzeroK1 += Number(actual[4] !== 0);
      if ([1, 19, 30, 60, 90, 120].includes(frame)) checkpoints.push(actual);
    }
    return { mode, matchedFrames: rows.length, onsets, nonzeroK1, checkpoints };
  });
  const originalLoad = render(path, join(work, sha256));
  if (originalLoad.exit !== 2) throw new Error(name + ": expected native load rejection");
  // Keep all numbered entries, and the line break. Move only the four letters across it.
  const boundary = new RegExp(
    "(per_frame_" + (beatLine - 1) + "=[^\\r\\n]*is_)(\\r?\\nper_frame_" + beatLine + "=)beat",
  );
  const raw = bytes.toString("latin1");
  const repaired = raw.replace(boundary, "$1beat$2");
  if (raw === repaired) throw new Error(name + ": missing original file boundary");
  const pathJoined = join(work, sha256 + ".milk");
  writeFileSync(pathJoined, Buffer.from(repaired, "latin1"));
  const joinedLoad = render(pathJoined, join(work, sha256 + "-joined"));
  if (joinedLoad.exit !== 0) throw new Error(name + ": boundary control failed to render");
  return { name, sha256, beatLine, nativeError, mlekoError, originalLoad, joinedLoad, controls };
});
console.log(
  JSON.stringify(
    {
      nativeVersion: "projectM 4.1.3",
      presetRevision: baseline.presetRevision,
      classification: "both-reject-before-render",
      observations,
    },
    null,
    2,
  ),
);
