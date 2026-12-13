/** Classify the shader stages rejected by the previous envelope grammar. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { legacyPreset } from "../../../packages/mleko/src/legacy-preset";

const [directory, ledgerPath] = process.argv.slice(2);
if (!directory || !ledgerPath) throw new Error("Supply the preset directory and baseline ledger");
const ledger = JSON.parse(readFileSync(ledgerPath, "utf8")) as {
  rows: { name: string; sha256: string; error?: string }[];
};
const previous = /^\s*((?:sampler\s+sampler_\w+\s*;\s*)*)shader_body\s*\{([^{}]*)\}\s*$/;
const rows = ledger.rows
  .filter((row) => row.error === "Expected a MilkDrop shader_body")
  .map((row) => {
    const bytes = readFileSync(join(directory, row.name));
    if (createHash("sha256").update(bytes).digest("hex") !== row.sha256) throw new Error(row.name);
    const preset = legacyPreset(bytes.toString());
    const stages: Record<string, string[]> = {};
    for (const stage of ["warp", "comp"]) {
      const source = preset.text(stage);
      if (!source || previous.test(source.replace(/\/\/[^\n]*/g, ""))) continue;
      const clean = source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, " ");
      const header = /\bshader_body\b/.exec(clean);
      if (!header) throw new Error("Missing entry point in " + row.name);
      const prelude = clean.slice(0, header.index);
      const body = clean.slice(header.index);
      const forms = [];
      if (/\bfloat[1-4]?\s+\w+\s*[,;]/.test(prelude)) forms.push("outer declaration");
      if (/^\s*#/m.test(prelude)) forms.push("preprocessor");
      if (/\[/.test(prelude)) forms.push("array declaration");
      if ((body.match(/\{/g)?.length ?? 0) > 1) {
        if (/\b(?:while|for)\s*\(/.test(body)) forms.push("loop");
        if (/\bif\s*\(/.test(body)) forms.push("conditional");
        if (/\bfloat\d+x\d+\s+\w+\s*=\s*\{/.test(body)) forms.push("matrix initializer");
        forms.push("nested body");
      }
      if (/\/\*/.test(source)) forms.push("block comment");
      if (!forms.length) throw new Error("Unclassified stage in " + row.name);
      stages[stage] = forms;
    }
    if (!Object.keys(stages).length) throw new Error("Baseline diagnostic mismatch in " + row.name);
    return { name: row.name, stages };
  });
console.log(JSON.stringify(rows, null, 2));
