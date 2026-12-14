// Read the built files before hydration. A browser changing document.title cannot fix a crawler response.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { Window } from "happy-dom";

const app = process.argv[2];
const host = {
  playground: "mleko.opsydyn.xyz",
  promo: "mleko.app",
  showcase: "effect-knobs.opsydyn.xyz",
}[app];
assert(host);
const root = new URL("../../apps/" + app + "/dist/", import.meta.url);
const origin = "https://" + host;
const read = (file) => readFileSync(new URL(file, root), "utf8");
const window = new Window({
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
});
const parser = new window.DOMParser();
const urls = [];
async function check(html, path, card) {
  const head = parser.parseFromString(html, "text/html").head;
  function one(selector) {
    const nodes = head.querySelectorAll(selector);
    assert.equal(nodes.length, 1, path + " " + selector);
    return nodes[0];
  }
  function meta(key) {
    const value = one(
      `meta[${key.startsWith("og:") ? "property" : "name"}="${key}"]`,
    ).content?.trim();
    assert(value, path + " missing " + key);
    return value;
  }
  const touch = one('link[rel="apple-touch-icon"]').getAttribute("href");
  const icon = await new Bun.Image(Bun.file(new URL(touch.slice(1), root))).metadata();
  assert.deepEqual([icon.width, icon.height, icon.format], [180, 180, "png"]);
  const title = one("title").textContent;
  const expected = origin + path;
  assert.equal(one('link[rel="canonical"]').getAttribute("href"), expected);
  assert.equal(meta("og:url"), expected);
  assert.equal(meta("og:type"), "website");
  assert.equal(meta("twitter:card"), "summary_large_image");
  meta("og:site_name");
  const image = meta("og:image");
  assert.equal(new URL(image).origin, origin);
  assert.match(image, /\/social\/[a-z-]+\.jpg$/);
  if (card) assert.equal(image, origin + "/social/" + card + ".jpg");
  for (const prefix of ["og", "twitter"]) {
    assert.equal(meta(prefix + ":title"), title);
    assert.equal(meta(prefix + ":description"), meta("description"));
    assert.equal(meta(prefix + ":image"), image);
    assert.equal(meta(prefix + ":image:alt"), meta("og:image:alt"));
  }
  const file = Bun.file(new URL(new URL(image).pathname.slice(1), root));
  const { width, height, format } = await new Bun.Image(file).metadata();
  assert.deepEqual([width, height, format], [1200, 630, "jpeg"]);
  assert.equal(meta("og:image:width"), String(width));
  assert.equal(meta("og:image:height"), String(height));
  assert.equal(meta("og:image:type"), "image/" + format);
  assert.equal(
    JSON.parse(one('script[type="application/ld+json"]').textContent)["@context"],
    "https://schema.org",
  );
  assert(read(one('link[rel="icon"]').getAttribute("href").slice(1)).includes("<svg"));
}
try {
  for (const file of globSync("**/index.html", { cwd: root })) {
    const path = "/" + file.slice(0, -"index.html".length);
    await check(read(file), path);
    urls.push(origin + path);
  }
  assert(urls.includes(origin + "/"));
  if (app === "playground") {
    const { default: worker } = await import("../../infra/mleko/worker.ts");
    const home = read("index.html");
    const ASSETS = {
      fetch: async () =>
        new Response(home, { headers: { "content-type": "text/html; charset=utf-8" } }),
    };
    for (const [query, mode] of [
      ["dj", "dj"],
      ["rack", "rack"],
      ["player", "player"],
      ["video", "player"],
      ["DJ&library", "dj"],
      ["demo", ""],
      ["__proto__", ""],
    ]) {
      const res = await worker.fetch(new Request("https://preview.invalid/?mode=" + query), {
        ASSETS,
      });
      const html = await res.text();
      if (!mode) assert.equal(html, home);
      else await check(html, "/?mode=" + mode, mode);
    }
    for (const name of ["dj", "rack", "player"]) urls.push(origin + "/?mode=" + name);
  } else {
    assert.match(read("404.html"), /name="robots" content="noindex"/);
  }
  const entries = Array.from(
    read("sitemap.xml").matchAll(/<loc>(.*?)<\/loc>/g),
    (match) => match[1],
  );
  assert.deepEqual(entries.sort(), urls.sort());
  console.log(app + ": verified social metadata for " + urls.length + " pages");
} finally {
  await window.happyDOM.close();
}
