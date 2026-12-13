import * as Cloudflare from "@alchemy.run/cloudflare";
import { MoonCache } from "@opsydyn/moon-cache";
import * as Alchemy from "alchemy";
import { Config, Effect } from "effect";

export default Alchemy.Stack(
  "mleko-verification",
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    if ((yield* Alchemy.Stage) !== "production")
      return yield* Effect.die("Expected production stage");
    const { url, instanceName, retentionDays } = yield* MoonCache("Verification", {
      instanceName: "mleko-verification",
      retentionDays: 7,
      logSampleRate: 0.1,
      readToken: Config.Redacted("VERIFICATION_READ_TOKEN"),
      writeToken: Config.Redacted("VERIFICATION_WRITE_TOKEN"),
    });
    return { url, instanceName, retentionDays };
  }),
);
