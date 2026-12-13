import { execFileSync } from "node:child_process";

// A browser suite serves its built site on a port of its own. A fixed port fails the suite
// whenever something else holds it: another checkout running the same checks, or a
// preview server left behind by a run that was stopped.

/** Asks the system for a port nothing is listening on, in a process of its own, since a config file cannot wait. */
const ask =
  "const s=require('node:net').createServer();" +
  "s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})";

/**
 * A free port for one suite, chosen once per run and kept in the environment under
 * `name`: Playwright reads its config again in every worker it starts, and each must be
 * given the port the site was served on.
 */
export const testPort = (name: string) =>
  (process.env[name] ??= execFileSync(process.execPath, ["-e", ask], { encoding: "utf8" }).trim());
