// Only report Cloudflare candidates. No provider credentials or writes.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const sites = [
  { app: "playground", stack: "mleko", project: "app-infra", suite: "gpu" },
  { app: "showcase", stack: "showcase", project: "showcase-infra", suite: "browser" },
  { app: "promo", stack: "promo", project: "promo-infra", suite: "browser" },
];
const options = { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 };
const git = (...args) => execFileSync("git", args, options).trimEnd();

export function changed(base, head) {
  // Missing history must never look like an empty diff. Renames affect both owners.
  const files = /^0{40}$/.test(base)
    ? git("ls-tree", "-rz", "--name-only", head)
    : git("diff", "--name-only", "--no-renames", "-z", base, head, "--");
  return files.split("\0").filter(Boolean);
}

export function query(files) {
  if (!files.length) return [];
  if (files.some((file) => /[\r\n]/.test(file) || file.trim() !== file))
    throw new Error("Moon needs one unambiguous file path per line");
  const { tasks } = JSON.parse(
    execFileSync(
      "node_modules/.bin/moon",
      ["query", "tasks", "--affected=stdin", "--cache", "read"],
      { ...options, input: files.join("\n") + "\n" },
    ),
  );
  return Object.entries(tasks).flatMap(([id, group]) =>
    Object.keys(group).map((key) => id + ":" + key),
  );
}

// Check changes to root scripts, but a script-only edit does not change the sites.
export function deploymentFiles(files, base, head) {
  if (!files.includes("package.json") || /^0{40}$/.test(base)) return files;
  const manifest = (sha) => {
    const value = JSON.parse(git("show", sha + ":package.json"));
    delete value.scripts;
    return JSON.stringify(value);
  };
  return manifest(base) === manifest(head)
    ? files.filter((file) => file !== "package.json")
    : files;
}

export function select(files, baselines = {}, event = files) {
  const targets = new Set(query(files));
  const full = files.some(
    (file) =>
      file.startsWith(".moon/") ||
      /(^|\/)moon\.yml$/.test(file) ||
      (file.startsWith("infra/") && file.endsWith(".mjs")) ||
      file.startsWith(".github/workflows/"),
  );
  // Use the same gate as bun run check. In particular, never schedule advisory
  // mutation tests or run a second build against pack-check's dist directory.
  const gate = JSON.parse(readFileSync("package.json", "utf8")).scripts.check.split(" ").slice(2);
  const isCheck = (target) =>
    gate.includes(target) || (gate.includes(":test") && target.endsWith(":test"));
  const checks = new Set(full ? gate : [...targets].filter(isCheck));
  const results = new Map([[files, targets]]);
  const stacks = [];
  for (const { app, stack, project, suite } of sites) {
    const pending = baselines[stack] ?? event;
    if (!results.has(pending)) results.set(pending, new Set(query(pending)));
    const built = results.get(pending);
    const siteChanged = built.has(app + ":build");
    const stackChanged = pending.some(
      (file) =>
        file === "infra/" + stack + "/alchemy.run.ts" ||
        file === "infra/" + stack + "/package.json",
    );
    if (!siteChanged && !stackChanged) continue;
    stacks.push(stack);
    checks.add(project + ":typecheck");
    checks.add("root:deploy-gate");
    // A pending change may predate this push. Recheck shared gates and the
    // site's unit tests too, even if only documentation changed this time.
    for (const target of built) {
      if (isCheck(target) && (target.startsWith("root:") || target === app + ":test"))
        checks.add(target);
    }
    checks.add(app + ":" + suite);
  }
  return { checks: [...checks].sort(), stacks };
}

// The fidelity tests reject fallback adapters. Keep the full local gate intact.
export function hostedChecks(checks) {
  return checks.map((task) => (task === "playground:gpu" ? "playground:smoke" : task));
}

function main() {
  const [from, to = "HEAD", mode] = process.argv.slice(2);
  if (!from || from.startsWith("-") || to.startsWith("-") || (mode && mode !== "--check"))
    throw new Error("Usage: bun run ci:affected BASE [HEAD] [--check]");
  const head = git("rev-parse", "--verify", to + "^{commit}");
  if (head !== git("rev-parse", "HEAD"))
    throw new Error("Check out the target commit before planning");
  const base = /^0{40}$/.test(from) ? from : git("rev-parse", "--verify", from + "^{commit}");
  const files = changed(base, head);
  const baselines = {};
  const lines = ["## Cloudflare dry run", "", "Comparison: " + base + " → " + head, ""];
  for (const { stack } of sites) {
    const sha = process.env["LAST_DEPLOYED_" + stack.toUpperCase()];
    if (!sha) continue;
    if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("Expected a full deployed SHA for " + stack);
    git("merge-base", "--is-ancestor", sha, head);
    baselines[stack] = deploymentFiles(changed(sha, head), sha, head);
    lines.push("- " + stack + " baseline: " + sha);
  }
  const { checks: local, stacks } = select(files, baselines, deploymentFiles(files, base, head));
  const checks = process.env.GITHUB_ACTIONS === "true" ? hostedChecks(local) : local;
  if (checks.includes("playground:smoke"))
    lines.push("Hardware WebGPU qualification remains a separate local gate.");
  lines.push(
    "",
    "Sites without a deployed SHA use the event range only.",
    "",
    "Would deploy: " + (stacks.join(", ") || "none"),
    "",
    "Checks: " + (checks.join(", ") || "none"),
  );
  const summary = lines.join("\n") + "\n";
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, "stacks=" + JSON.stringify(stacks) + "\n");
  if (mode !== "--check" || !checks.length) return;
  if (checks.includes("playground:smoke")) {
    // Playwright records the Player suite even with system Chrome.
    execFileSync("node_modules/.bin/playwright", ["install", "ffmpeg"], { stdio: "inherit" });
  }
  execFileSync("node_modules/.bin/moon", ["run", ...checks], { stdio: "inherit" });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
