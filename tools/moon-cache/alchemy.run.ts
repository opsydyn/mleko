import * as Cloudflare from "@alchemy.run/cloudflare";
import { MoonCache } from "@opsydyn/moon-cache";
import * as Alchemy from "alchemy";
import { Config, Effect } from "effect";

export default Alchemy.Stack(
  "mleko-cache",
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    if ((yield* Alchemy.Stage) !== "pilot") return yield* Effect.die("Expected pilot stage");
    const { url, instanceName, retentionDays } = yield* MoonCache("BuildCache", {
      instanceName: "mleko",
      retentionDays: 7,
      logSampleRate: 0.1,
      readToken: Config.Redacted("MOON_CACHE_READ_TOKEN"),
      writeToken: Config.Redacted("MOON_CACHE_WRITE_TOKEN"),
    });
    return { url, instanceName, retentionDays };
  }),
);
