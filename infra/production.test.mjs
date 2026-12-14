import assert from "node:assert/strict";
import { verifyDelivery } from "./delivery.mjs";
import { test } from "node:test";
import { docsOnly, fastPath, validateBaseline } from "./affected.mjs";

const docs = [
  "README.md",
  "packages/ui-webgpu/README.md",
  "docs/explanation/effect-ui-renderer.md",
];
test("the renderer explainer needs no toolchain", () => {
  assert.equal(docsOnly(docs), true);
  assert.equal(fastPath(docs, { mleko: docs, showcase: [], promo: docs }), true);
});
test("a pending deployment, mixed diff or packaged content still requires Moon", () => {
  assert.equal(fastPath(docs, { promo: ["apps/promo/src/site.ts"] }), false);
  for (const file of [
    "apps/promo/src/pages/index.md",
    "apps/playground/public/README.md",
    "packages/effect-knobs/README.md",
    ".github/workflows/ci.yml",
    "bun.lock",
    "docs/a\nb.md",
  ]) {
    assert.equal(docsOnly([...docs, file]), false, file);
  }
});
test("production refuses uninitialised or invalid baselines", () => {
  for (const value of [undefined, "", "main", "0".repeat(40)]) {
    assert.throws(() => validateBaseline(value, "promo", true));
  }
  assert.equal(validateBaseline(undefined, "promo", false), undefined);
});

test("only accept the built page, headers and a path-preserving promo redirect", async () => {
  const expected = Buffer.from("current");
  const serve = (status) => async (url) =>
    url.includes("www.")
      ? new Response(null, { status, headers: { location: url.replace("www.", "") } })
      : new Response(expected, {
          headers: {
            "x-content-type-options": "nosniff",
            "referrer-policy": "strict-origin-when-cross-origin",
          },
        });
  await verifyDelivery("promo", expected, serve(301));
  await assert.rejects(verifyDelivery("promo", expected, serve(200)), /redirect/);
  await assert.rejects(verifyDelivery("mleko", Buffer.from("old"), serve(301)), /homepage/);
  await assert.rejects(
    verifyDelivery("showcase", expected, async () => new Response(expected)),
    /headers/,
  );
});

test("delivery rejects generic previews on mode links", async () => {
  const expected = Buffer.from("current");
  const serve = (generic) => async (url) => {
    const { pathname, searchParams } = new URL(url);
    const mode = searchParams.get("mode");
    if (pathname.endsWith(".jpg"))
      return new Response("card", { headers: { "content-type": "image/jpeg" } });
    if (!mode || generic)
      return new Response(expected, {
        headers: {
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
        },
      });
    return new Response(
      `<meta property="og:url" content="${url}"><meta property="og:image" content="https://mleko.opsydyn.xyz/social/${mode}.jpg">`,
    );
  };
  await verifyDelivery("mleko", expected, serve(false));
  await assert.rejects(verifyDelivery("mleko", expected, serve(true)), /mode preview/);
});
