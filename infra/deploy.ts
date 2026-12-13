// Deploys the Alchemy stack in the current folder. Every stack runs it as `bun run deploy`
// (docs/adr/0021-deploys-return-through-the-wrapper.md).
//
//   bun run deploy                 your own live_$USER stage, on workers.dev
//   bun run deploy --stage prod    the production gate, then production
//   bun run deploy --dry-run       name the stage, run the gate for production, and stop
//
// Production deploys only from a clean `main` whose `bun run check` passes. The stage the gate
// decides on is always handed to Alchemy as `--stage`, which outranks ALCHEMY_STAGE in the
// shell, `.env` or `--env-file`, so no other source can move a deploy past the gate. Alchemy is
// passed `--profile`, `--env-file` and `--yes` and nothing else: any other flag is refused.
import { basename } from "node:path";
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
  /** Everything else, which `passFlags` reads before any of it reaches Alchemy. */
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

/** What the rest of the command line asks for, once every word of it is known. */
export interface Passed {
  /** `--dry-run`: say what would be deployed, and call nothing. */
  readonly dryRun: boolean;
  /** What Alchemy is handed after `--stage`: only `--profile`, `--env-file`, `--yes` and their values. */
  readonly forward: ReadonlyArray<string>;
}

interface Passing extends Passed {
  /** A flag still waiting for its value. */
  readonly wants: Option.Option<string>;
  readonly refusal: Option.Option<string>;
}

/** The flags Alchemy is passed with a value after them. */
const valued = ["--profile", "--env-file"];
const refuse = (state: Passing, refusal: string): Passing => ({
  ...state,
  refusal: Option.some(refusal),
});
const forward = (state: Passing, arg: string, wants: Option.Option<string>): Passing => ({
  ...state,
  forward: [...state.forward, arg],
  wants,
});

const pass = (state: Passing, arg: string): Passing =>
  Match.value(arg).pipe(
    Match.when(
      () => Option.isSome(state.refusal),
      () => state,
    ),
    Match.when(
      () => Option.isSome(state.wants) && (isFlag(arg) || arg.length === 0),
      () => refuse(state, `${Option.getOrThrow(state.wants)} needs a value after it`),
    ),
    Match.when(
      () => Option.isSome(state.wants),
      () => forward(state, arg, Option.none()),
    ),
    Match.when("--dry-run", () => ({ ...state, dryRun: true })),
    Match.when("--yes", () => forward(state, arg, Option.none())),
    Match.when(
      (flag) => flag === "--adopt" || flag.startsWith("--adopt="),
      () => refuse(state, "--adopt would take over resources this stack did not create"),
    ),
    Match.when(
      (flag) => valued.includes(flag),
      () => forward(state, arg, Option.some(arg)),
    ),
    Match.when(
      (flag) => valued.some((name) => flag.startsWith(`${name}=`) && flag.length > name.length + 1),
      () => forward(state, arg, Option.none()),
    ),
    Match.orElse(() =>
      refuse(state, `${arg} is not passed to Alchemy: only --profile, --env-file and --yes are`),
    ),
  );

/**
 * What to hand Alchemy, or why not. A flag this does not know is refused rather than passed on,
 * so nothing reaches the provider that the wrapper has not read.
 */
export const passFlags = (rest: ReadonlyArray<string>): Result.Result<Passed, string> => {
  const end = rest.reduce<Passing>(pass, {
    dryRun: false,
    forward: [],
    wants: Option.none(),
    refusal: Option.none(),
  });
  const refusal = Option.orElse(end.refusal, () =>
    Option.map(end.wants, (flag) => `${flag} needs a value after it`),
  );
  return Option.match(refusal, {
    onSome: (reason) => Result.fail(reason),
    onNone: () => Result.succeed({ dryRun: end.dryRun, forward: end.forward }),
  });
};

/** The sites CI keeps a deployed commit for, by their folder under `infra`. */
const baselines: Readonly<Record<string, string>> = {
  mleko: "LAST_DEPLOYED_MLEKO",
  showcase: "LAST_DEPLOYED_SHOWCASE",
  promo: "LAST_DEPLOYED_PROMO",
};

/**
 * The command that records a production deploy as its site's baseline, for the person who
 * deployed to run. None for any other stage, and none for a stack CI keeps no baseline for.
 */
export const baselineCommand = (here: string, stage: string, commit: string) =>
  Option.map(
    Option.filter(
      Option.fromUndefinedOr(
        Object.hasOwn(baselines, basename(here)) ? baselines[basename(here)] : undefined,
      ),
      () => stage === production && /^[0-9a-f]{40}$/.test(commit),
    ),
    (variable) => `gh variable set ${variable} --body ${commit}`,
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

const deploy = (here: string, stage: string, passed: ReadonlyArray<string>) => {
  // Read before Alchemy runs: this is the commit whose files it deploys.
  const commit = read(here, "git", "rev-parse", "HEAD");
  const status = run(here, "alchemy", "deploy", "--stage", stage, ...passed);
  // Only a deploy that succeeded names a baseline, so a failed one leaves the last where it was.
  Option.match(
    Option.filter(baselineCommand(here, stage, commit), () => status === 0),
    {
      onNone: () => undefined,
      onSome: (command) =>
        console.log(`deploy: ${production} is at ${commit}. Record it for CI with:\n  ${command}`),
    },
  );
  return process.exit(status);
};

const main = () => {
  const here = process.cwd();
  const flags = splitStage(process.argv.slice(2));
  const env = { ALCHEMY_STAGE: process.env["ALCHEMY_STAGE"], USER: process.env["USER"] };
  Result.match(Result.all([chooseStage(flags, env), passFlags(flags.rest)]), {
    onFailure: stop,
    onSuccess: ([stage, { dryRun, forward: passed }]) => {
      Boolean.match(stage === production, { onTrue: () => gate(here), onFalse: () => undefined });
      Boolean.match(dryRun, {
        onTrue: () =>
          console.log(
            `Dry run only. Would deploy ${here} to stage ${stage}. No Cloudflare request made.`,
          ),
        onFalse: () => deploy(here, stage, passed),
      });
    },
  });
};

// Runs only as `bun ../deploy.ts`; importing it, as the test does, runs nothing.
Boolean.match(import.meta.main === true, { onTrue: main, onFalse: () => undefined });
