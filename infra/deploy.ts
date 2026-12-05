// Deploys the Alchemy stack in the current folder. Both stacks run it as `bun run deploy`.
//
//   bun run deploy                 your own live_$USER stage, on workers.dev
//   bun run deploy --stage prod    the production gate, then production
//
// Production deploys only from a clean `main` whose `bun run check` passes. The stage the gate
// decides on is always handed to Alchemy as `--stage`, which outranks ALCHEMY_STAGE in the
// shell, `.env` or `--env-file`, so no other source can move a deploy past the gate.
import { spawnSync } from "node:child_process";
import { Array, Boolean, Match, Option, Result } from "effect";

export const production = "prod";

/** The command line with its `--stage` flags taken out. */
export interface StageFlags {
  /**
   * Every stage named by `--stage <name>` or `--stage=<name>`, in order. A `--stage` followed by
   * another flag names the empty stage, which is refused.
   */
  readonly stages: ReadonlyArray<string>;
  /** Everything else, passed on to Alchemy unchanged. */
  readonly rest: ReadonlyArray<string>;
  /** A `--stage` with no name after it. */
  readonly dangling: boolean;
}

const isFlag = (arg: string) => arg.startsWith("-");
const none: StageFlags = { stages: [], rest: [], dangling: false };

const step = (flags: StageFlags, arg: string): StageFlags =>
  Match.value(arg).pipe(
    Match.when(
      () => flags.dangling && !isFlag(arg),
      () => ({ ...flags, stages: [...flags.stages, arg], dangling: false }),
    ),
    // A flag where the name should be: that `--stage` has none, and the flag is read as itself
    // rather than skipped, so a later word cannot become the stage.
    Match.when(
      () => flags.dangling,
      () => step({ ...flags, stages: [...flags.stages, ""], dangling: false }, arg),
    ),
    Match.when("--stage", () => ({ ...flags, dangling: true })),
    Match.when(
      (flag) => flag.startsWith("--stage="),
      (flag) => ({ ...flags, stages: [...flags.stages, flag.slice("--stage=".length)] }),
    ),
    Match.orElse(() => ({ ...flags, rest: [...flags.rest, arg] })),
  );

export const splitStage = (args: ReadonlyArray<string>): StageFlags =>
  args.reduce<StageFlags>(step, none);

export interface Environment {
  readonly ALCHEMY_STAGE?: string | undefined;
  readonly USER?: string | undefined;
}

const named = (value: string | undefined) =>
  Option.filter(Option.fromUndefinedOr(value), (name) => name.length > 0);

/** Alchemy's own default: `live_$USER`, or `live_unknown` with no user. */
const ownStage = (env: Environment) => `live_${Option.getOrElse(named(env.USER), () => "unknown")}`;

/** The first of `--stage`, ALCHEMY_STAGE and the user's own stage that is set. */
const firstStage = (stages: ReadonlyArray<string>, env: Environment) =>
  Option.getOrElse(Option.firstSomeOf([Array.head(stages), named(env.ALCHEMY_STAGE)]), () =>
    ownStage(env),
  );

/**
 * The stage, in Alchemy's order: `--stage`, then ALCHEMY_STAGE, then `live_$USER`. A stage named
 * twice, or a `--stage` with no name, is refused rather than guessed at.
 */
export const chooseStage = (flags: StageFlags, env: Environment): Result.Result<string, string> =>
  Match.value(flags).pipe(
    Match.when({ dangling: true }, () => Result.fail("--stage needs a stage name after it")),
    Match.when(
      ({ stages }) => stages.length > 1,
      ({ stages }) => Result.fail(`--stage was given ${stages.length} times; give it once`),
    ),
    Match.when(
      ({ stages }) => stages.some((stage) => stage.length === 0),
      () => Result.fail("--stage needs a stage name after it"),
    ),
    Match.orElse(({ stages }) => Result.succeed(firstStage(stages, env))),
  );

/** What the gate reads from git before a production deploy. */
export interface Checkout {
  /** `git status --porcelain`: empty when nothing is uncommitted or untracked. */
  readonly changes: string;
  /** `git rev-parse --abbrev-ref HEAD`. */
  readonly branch: string;
}

const rules: ReadonlyArray<{
  readonly holds: (checkout: Checkout) => boolean;
  readonly refusal: string;
}> = [
  {
    holds: ({ changes }) => changes.trim().length === 0,
    refusal: "the checkout has uncommitted or untracked changes; production deploys a commit",
  },
  {
    holds: ({ branch }) => branch.trim() === "main",
    refusal: "the branch is not main",
  },
];

/** Why production may not be deployed from this checkout; empty when it may. */
export const refusals = (checkout: Checkout): ReadonlyArray<string> =>
  rules.filter((rule) => !rule.holds(checkout)).map((rule) => rule.refusal);

const read = (cwd: string, command: string, ...args: ReadonlyArray<string>) =>
  spawnSync(command, args, { cwd, encoding: "utf8" }).stdout.trim();
const run = (cwd: string, command: string, ...args: ReadonlyArray<string>) =>
  spawnSync(command, args, { cwd, stdio: "inherit" }).status ?? 1;
const stop = (message: string): never => {
  console.error(`deploy: ${message}`);
  return process.exit(1);
};

const gate = (here: string) => {
  const root = read(here, "git", "rev-parse", "--show-toplevel");
  const checkout = {
    changes: read(root, "git", "status", "--porcelain"),
    branch: read(root, "git", "rev-parse", "--abbrev-ref", "HEAD"),
  };
  Array.match(refusals(checkout), {
    onEmpty: () => undefined,
    onNonEmpty: (reasons) => stop(`refusing to deploy ${production}: ${reasons.join("; ")}`),
  });
  console.log(`deploy: ${production} gate: clean main; running bun run check`);
  Boolean.match(run(root, "bun", "run", "check") === 0, {
    onTrue: () => undefined,
    onFalse: () => stop(`refusing to deploy ${production}: bun run check failed`),
  });
};

const main = () => {
  const here = process.cwd();
  const flags = splitStage(process.argv.slice(2));
  const env = { ALCHEMY_STAGE: process.env["ALCHEMY_STAGE"], USER: process.env["USER"] };
  Result.match(chooseStage(flags, env), {
    onFailure: stop,
    onSuccess: (stage) => {
      Boolean.match(stage === production, { onTrue: () => gate(here), onFalse: () => undefined });
      process.exit(run(here, "alchemy", "deploy", "--stage", stage, ...flags.rest));
    },
  });
};

// Runs only as `bun ../deploy.ts`; importing it, as the test does, runs nothing.
Boolean.match(import.meta.main === true, { onTrue: main, onFalse: () => undefined });
