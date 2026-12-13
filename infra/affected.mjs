// Planning never needs Cloudflare credentials. Only the production job applies the plan.
import { cacheVerification } from "./verification-cache.mjs";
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

// Keep this narrower than "all markdown". Astro pages, public assets and
// Effect Knobs package contents are inputs to real tasks.
export function docsOnly(files) {
  return files.every(
    (file) =>
      !/[\r\n]/.test(file) &&
      (/^(README|ROADMAP|ICONS)\.md$/.test(file) ||
        /^docs\/.+\.md$/.test(file) ||
        (/^(apps|packages|infra)\/[^/]+\/README\.md$/.test(file) &&
          file !== "packages/effect-knobs/README.md") ||
        file === "infra/README.md"),
  );
}

export function fastPath(files, baselines) {
  return docsOnly(files) && Object.values(baselines).every(docsOnly);
}

export function validateBaseline(sha, stack, production) {
  if (!production && !sha) return undefined;
  if (production && sha === "pending") return sha;
  if (!sha || !/^[a-f0-9]{40}$/.test(sha) || /^0{40}$/.test(sha))
    throw new Error("Missing or invalid deployment baseline for " + stack);
  return sha;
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
  const writer = process.env.MLEKO_VERIFICATION_WRITER;
  delete process.env.MLEKO_VERIFICATION_WRITER;
  const [from, to = "HEAD", mode] = process.argv.slice(2);
  if (
    !from ||
    from.startsWith("-") ||
    to.startsWith("-") ||
    (mode && !["--check", "--preflight"].includes(mode))
  )
    throw new Error("Usage: bun run ci:affected BASE [HEAD] [--check|--preflight]");
  const head = git("rev-parse", "--verify", to + "^{commit}");
  if (head !== git("rev-parse", "HEAD"))
    throw new Error("Check out the target commit before planning");
  const base = /^0{40}$/.test(from) ? from : git("rev-parse", "--verify", from + "^{commit}");
  const files = changed(base, head);
  const baselines = {};
  let pending = false;
  const production =
    process.env.GITHUB_EVENT_NAME === "push" &&
    process.env.GITHUB_REF === "refs/heads/main" &&
    process.env.GITHUB_ACTIONS === "true";
  const lines = ["## Cloudflare selection", "", "Comparison: " + base + " → " + head, ""];
  for (const { stack, app } of sites) {
    const sha = validateBaseline(
      process.env["LAST_DEPLOYED_" + stack.toUpperCase()],
      stack,
      production,
    );
    if (!sha) continue;
    if (sha === "pending") {
      pending = true;
      baselines[stack] = ["infra/" + stack + "/alchemy.run.ts", "apps/" + app + "/package.json"];
      lines.push("- " + stack + " awaiting first successful deployment");
      continue;
    }
    git("merge-base", "--is-ancestor", sha, head);
    baselines[stack] = deploymentFiles(changed(sha, head), sha, head);
    lines.push("- " + stack + " baseline: " + sha);
  }
  if (mode === "--preflight") {
    const verified = production && !pending && process.env.BASE_VERIFIED === "true";
    const skip = fastPath(files, verified ? {} : baselines);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "skip=" + skip + "\n");
    if (!skip) return;
    const summary = lines.join("\n") + "\nDocumentation only. No install, checks or deployments.\n";
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    return;
  }
  const { checks: local, stacks } = select(files, baselines, deploymentFiles(files, base, head));
  const checks = process.env.GITHUB_ACTIONS === "true" ? hostedChecks(local) : local;
  if (checks.includes("playground:smoke"))
    lines.push("Hardware WebGPU qualification remains a separate local gate.");
  lines.push(
    "",
    production ? "Production candidates after verification" : "Preview only",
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
  const remaining = cacheVerification(checks, writer);
  if (!remaining.length) return;
  if (remaining.includes("playground:smoke")) {
    // Playwright records the Player suite even with system Chrome.
    execFileSync("node_modules/.bin/playwright", ["install", "ffmpeg"], { stdio: "inherit" });
  }
  execFileSync("node_modules/.bin/moon", ["run", ...remaining], { stdio: "inherit" });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
