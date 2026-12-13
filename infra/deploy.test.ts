import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { Option } from "effect";
import {
  baselineCommand,
  chooseStage,
  passFlags,
  production,
  refusals,
  splitStage,
} from "./deploy";

const stageOf = (args: ReadonlyArray<string>, env = {}) => chooseStage(splitStage(args), env);
const stageName = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]{0,30}$/));
// Words a deploy command line is made of, the awkward ones included.
const word = Schema.Literals([
  "--stage",
  "--stage=",
  "--stage=prod",
  "--stage=live_ana",
  "prod",
  "live_ana",
  "--yes",
  "--no-input",
  "--profile",
  "tech-radar",
  "--env-file",
  ".env",
]);

describe("the stage a deploy targets", () => {
  it("is the user's own live stage when nothing names one", () => {
    expect(stageOf([], { USER: "ana" })).toEqual(Result.succeed("live_ana"));
    expect(stageOf([], {})).toEqual(Result.succeed("live_unknown"));
    expect(stageOf([], { USER: "" })).toEqual(Result.succeed("live_unknown"));
  });

  it("comes from ALCHEMY_STAGE before the user's name, and from --stage before both", () => {
    expect(stageOf([], { ALCHEMY_STAGE: "prod", USER: "ana" })).toEqual(Result.succeed("prod"));
    expect(stageOf([], { ALCHEMY_STAGE: "", USER: "ana" })).toEqual(Result.succeed("live_ana"));
    expect(stageOf(["--stage", "review"], { ALCHEMY_STAGE: "prod" })).toEqual(
      Result.succeed("review"),
    );
  });

  it("is refused when --stage is given twice, has no name, or names the empty stage", () => {
    expect(Result.isFailure(stageOf(["--stage", "prod", "--stage", "review"]))).toBe(true);
    expect(Result.isFailure(stageOf(["--stage=prod", "--stage=prod"]))).toBe(true);
    expect(Result.isFailure(stageOf(["--yes", "--stage"]))).toBe(true);
    expect(Result.isFailure(stageOf(["--stage", "--yes"]))).toBe(true);
    expect(Result.isFailure(stageOf(["--stage="]))).toBe(true);
  });

  it("is refused when a flag stands where --stage's name should be, and keeps that flag", () => {
    // A bare --stage must not skip the flag and take the next word as its name.
    expect(Result.isFailure(stageOf(["--stage", "--stage=prod", "tech-radar"]))).toBe(true);
    expect(Result.isFailure(stageOf(["--stage", "--yes", "review"]))).toBe(true);
    expect(Result.isFailure(stageOf(["--stage", "--profile", "tech-radar"]))).toBe(true);
    expect(splitStage(["--stage", "--profile", "tech-radar"]).rest).toEqual([
      "--profile",
      "tech-radar",
    ]);
  });

  it.prop(
    "is the name after --stage, in either spelling, and the other arguments pass through",
    { stage: stageName, before: Schema.Array(Schema.Literals(["--yes", "--no-input"])) },
    ({ stage, before }) => {
      for (const args of [
        [...before, "--stage", stage],
        [...before, `--stage=${stage}`],
      ]) {
        const flags = splitStage(args);
        expect(flags.rest).toEqual(before);
        expect(chooseStage(flags, { ALCHEMY_STAGE: "other" })).toEqual(Result.succeed(stage));
      }
    },
  );

  it.prop(
    "never leaves a --stage flag in what is passed to Alchemy",
    { args: Schema.Array(word) },
    ({ args }) => {
      const { rest } = splitStage(args);
      expect(rest.filter((arg) => arg === "--stage" || arg.startsWith("--stage="))).toEqual([]);
    },
  );

  it.prop(
    "is production whenever the command line names production and is accepted",
    { args: Schema.Array(word) },
    ({ args }) => {
      const chosen = stageOf(args, { USER: "ana" });
      const namesProduction = args.some(
        (arg, index) => arg === "--stage=prod" || (arg === "--stage" && args[index + 1] === "prod"),
      );
      // Whatever the line, a deploy it names as production either is refused or is production.
      expect(
        !namesProduction || Result.isFailure(chosen) || Result.getOrThrow(chosen) === production,
      ).toBe(true);
    },
  );

  it.prop(
    "is refused whenever a flag follows --stage",
    {
      before: Schema.Array(word),
      flag: Schema.Literals(["--stage", "--stage=", "--stage=prod", "--yes", "--profile"]),
      after: Schema.Array(word),
    },
    ({ before, flag, after }) => {
      expect(Result.isFailure(stageOf([...before, "--stage", flag, ...after]))).toBe(true);
    },
  );
});

describe("what is passed to Alchemy", () => {
  const passed = (args: ReadonlyArray<string>) => passFlags(splitStage(args).rest);
  const sha = "0123456789abcdef0123456789abcdef01234567";

  it("is the profile, the env file and --yes, in either spelling and in their order", () => {
    expect(passed(["--profile", "tech-radar", "--env-file", ".env.deploy", "--yes"])).toEqual(
      Result.succeed({
        dryRun: false,
        forward: ["--profile", "tech-radar", "--env-file", ".env.deploy", "--yes"],
      }),
    );
    expect(passed(["--profile=tech-radar", "--stage", "prod", "--env-file=.env.deploy"])).toEqual(
      Result.succeed({
        dryRun: false,
        forward: ["--profile=tech-radar", "--env-file=.env.deploy"],
      }),
    );
    expect(passed([])).toEqual(Result.succeed({ dryRun: false, forward: [] }));
  });

  it("keeps --dry-run for the wrapper and hands Alchemy the rest", () => {
    expect(passed(["--profile", "tech-radar", "--dry-run"])).toEqual(
      Result.succeed({ dryRun: true, forward: ["--profile", "tech-radar"] }),
    );
  });

  it("refuses --adopt by name, however it is spelt", () => {
    for (const args of [["--adopt"], ["--adopt=true"], ["--profile", "tech-radar", "--adopt"]])
      expect(passed(args)).toEqual(
        Result.fail("--adopt would take over resources this stack did not create"),
      );
  });

  it("refuses a flag or a word it does not know, and names it", () => {
    for (const arg of ["--no-input", "--force", "-y", "prod", "--profilex=a", "--dry-run=no"]) {
      const refused = passed([arg]);
      expect(Result.isFailure(refused)).toBe(true);
      expect(Result.merge(refused)).toContain(arg);
    }
  });

  it("refuses a profile or an env file with no value", () => {
    for (const args of [
      ["--profile"],
      ["--env-file"],
      ["--profile", "--yes"],
      ["--env-file", ""],
      ["--profile="],
      ["--env-file="],
    ])
      expect(Result.isFailure(passed(args))).toBe(true);
  });

  it.prop(
    "is never anything but those three flags and their values",
    { args: Schema.Array(Schema.Union([word, Schema.Literals(["--adopt", "--dry-run", "x"])])) },
    ({ args }) => {
      const accepted = passFlags(args.filter((arg) => !arg.startsWith("--stage")));
      if (Result.isFailure(accepted)) return;
      const { forward } = Result.getOrThrow(accepted);
      forward.forEach((arg, index) => {
        const value = ["--profile", "--env-file"].includes(forward[index - 1] ?? "");
        const flag =
          ["--yes", "--profile", "--env-file"].includes(arg) ||
          /^--(profile|env-file)=.+$/.test(arg);
        expect(value ? !arg.startsWith("-") : flag).toBe(true);
      });
      expect(forward.at(-1)).not.toBe("--profile");
      expect(forward.at(-1)).not.toBe("--env-file");
    },
  );

  it("names the baseline to record after production, for a site CI keeps one for", () => {
    expect(baselineCommand("/repo/infra/mleko", production, sha)).toEqual(
      Option.some(`gh variable set LAST_DEPLOYED_MLEKO --body ${sha}`),
    );
    expect(baselineCommand("/repo/infra/showcase", production, sha)).toEqual(
      Option.some(`gh variable set LAST_DEPLOYED_SHOWCASE --body ${sha}`),
    );
    expect(baselineCommand("/repo/infra/promo", production, sha)).toEqual(
      Option.some(`gh variable set LAST_DEPLOYED_PROMO --body ${sha}`),
    );
  });

  it("names none for another stage, the server, or a commit it cannot read", () => {
    expect(baselineCommand("/repo/infra/mleko", "live_ana", sha)).toEqual(Option.none());
    expect(baselineCommand("/repo/infra/server", production, sha)).toEqual(Option.none());
    expect(baselineCommand("/repo/infra/constructor", production, sha)).toEqual(Option.none());
    expect(baselineCommand("/repo/infra/mleko", production, "")).toEqual(Option.none());
    expect(baselineCommand("/repo/infra/mleko", production, sha.slice(1))).toEqual(Option.none());
  });
});

describe("the production gate", () => {
  it("lets a clean main through", () => {
    expect(refusals({ changes: "", branch: "main" })).toEqual([]);
    expect(refusals({ changes: "\n", branch: "main\n" })).toEqual([]);
  });

  it("refuses uncommitted or untracked changes", () => {
    expect(refusals({ changes: " M package.json", branch: "main" })).toHaveLength(1);
    expect(refusals({ changes: "?? infra/new.ts", branch: "main" })).toHaveLength(1);
  });

  it("refuses any branch but main, a detached HEAD included", () => {
    expect(refusals({ changes: "", branch: "preview" })).toHaveLength(1);
    expect(refusals({ changes: "", branch: "HEAD" })).toHaveLength(1);
  });

  it("gives every reason at once", () => {
    expect(refusals({ changes: " M bun.lock", branch: "preview" })).toHaveLength(2);
  });
});
