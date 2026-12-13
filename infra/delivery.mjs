import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const sites = {
  mleko: ["mleko.opsydyn.xyz", "playground/dist"],
  showcase: ["effect-knobs.opsydyn.xyz", "showcase/dist/client"],
  promo: ["mleko.app", "promo/dist/client"],
};

export async function verifyDelivery(stack, expected, request = fetch) {
  const [host] = sites[stack];
  const get = (url) => request(url, { redirect: "manual", signal: AbortSignal.timeout(15000) });
  const home = await get("https://" + host + "/");
  if (
    home.status !== 200 ||
    home.headers.get("x-content-type-options") !== "nosniff" ||
    home.headers.get("referrer-policy") !== "strict-origin-when-cross-origin" ||
    !expected.equals(Buffer.from(await home.arrayBuffer()))
  )
    throw new Error("Unexpected homepage or headers at " + host);
  if (stack === "promo") {
    const path = "/favicon.svg?check=1";
    const redirect = await get("https://www.mleko.app" + path);
    if (redirect.status !== 301 || redirect.headers.get("location") !== "https://" + host + path)
      throw new Error("Expected a permanent www redirect preserving the path and query");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stack = process.argv[2];
  if (!Object.hasOwn(sites, stack)) throw new Error("Unknown site");
  const expected = readFileSync("apps/" + sites[stack][1] + "/index.html");
  for (let attempt = 1; ; attempt++) {
    try {
      await verifyDelivery(stack, expected);
      console.log("Verified delivery for " + stack);
      break;
    } catch (error) {
      if (attempt === 5) throw error;
      await delay(5000);
    }
  }
}
