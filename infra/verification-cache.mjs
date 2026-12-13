import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const allowed = new Set(["root:typecheck", "root:lint", "effect-knobs:test", "playground:test"]);

export function trustedPush(env) {
  return (
    env.GITHUB_ACTIONS === "true" &&
    env.GITHUB_EVENT_NAME === "push" &&
    env.GITHUB_REF === "refs/heads/main" &&
    env.GITHUB_REF_PROTECTED === "true" &&
    env.GITHUB_REPOSITORY === "opsydyn/mleko"
  );
}

export function splitChecks(checks, graph) {
  const tests = Object.entries(graph)
    .filter(([, tasks]) => tasks.test)
    .map(([id]) => id + ":test");
  if (checks.includes(":test") && !tests.length) throw new Error("Could not expand test targets");
  const selected = new Set(checks.flatMap((check) => (check === ":test" ? tests : [check])));
  const remote = [],
    local = [];
  for (const target of selected) {
    const [project, task] = target.split(":");
    const definition = graph[project]?.[task];
    // A future build dependency must never inherit a cache writer.
    const eligible = allowed.has(target) && definition && !definition.deps?.length;
    (eligible ? remote : local).push(target);
  }
  return { remote, local };
}

const config = `
remote:
  api: http
  host: https://mleko-verification-verificatiouqiist6ohcm67dnmfnivoo6e.opsydyn.workers.dev
  auth:
    token: MOON_REMOTE_CACHE_TOKEN
  cache:
    instanceName: mleko-verification
    localReadOnly: true
    verifyIntegrity: true
    retryCount: 1
`;

// Only the allowlisted Moon invocation sees the endpoint and writer. Restore
// both files before running any local checks, even if verification fails.
export function withRemote(token, run, dir = ".moon") {
  const workspace = dir + "/workspace.yml";
  const inputs = dir + "/tasks/all.yml";
  const original = readFileSync(workspace, "utf8");
  const shared = readFileSync(inputs, "utf8");
  try {
    writeFileSync(workspace, original + config);
    writeFileSync(
      inputs,
      shared +
        `  - '/.github/workflows/ci.yml'
  - '/infra/verification-cache.mjs'
  - '/.moon/tasks/**/*.yml'
  - '/.moon/workspace.yml'
`,
    );
    run({ ...process.env, MOON_REMOTE_CACHE_TOKEN: token });
  } finally {
    writeFileSync(workspace, original);
    writeFileSync(inputs, shared);
  }
}

export function cacheVerification(checks, token) {
  if (!token || !trustedPush(process.env) || !checks.some((c) => allowed.has(c) || c === ":test"))
    return checks;
  const graph = JSON.parse(
    execFileSync("node_modules/.bin/moon", ["query", "tasks", "--cache", "read"], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }),
  ).tasks;
  const { remote, local } = splitChecks(checks, graph);
  if (remote.length) {
    console.log("Remote verification tasks", remote.join(", "));
    withRemote(token, (env) =>
      execFileSync("node_modules/.bin/moon", ["run", ...remote], { stdio: "inherit", env }),
    );
  }
  return local;
}
