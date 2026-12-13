import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { chooseStage, explicitProduction, production, refusals, splitStage } from "./deploy";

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

describe("the production gate", () => {
  it("requires an explicit production request and the pinned profile", () => {
    const profile = ["--profile", "tech-radar"];
    expect(explicitProduction(splitStage(profile))).toBe(false);
    expect(explicitProduction(splitStage([...profile, "--stage", "prod"]))).toBe(false);
    expect(explicitProduction(splitStage([...profile, "--stage", "prod", "--publish"]))).toBe(true);
    expect(explicitProduction(splitStage([...profile, "--publish"]))).toBe(false);
    expect(
      explicitProduction(splitStage([...profile, "--stage=prod", "--publish", "--force"])),
    ).toBe(false);
    expect(
      explicitProduction(splitStage(["--profile", "other", "--stage=prod", "--publish"])),
    ).toBe(false);
  });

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
