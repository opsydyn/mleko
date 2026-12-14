// Run from the workspace root with local production previews, never in CI.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { stories } from "../../apps/showcase/src/stories.ts";

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
const data = (bytes, format = "png") =>
  "data:image/" + format + ";base64," + bytes.toString("base64");
const asset = (file, type) => data(readFileSync("docs/readme/" + file), type);
const logo = asset("wordmark-cream.svg", "svg+xml");
try {
  const touch = await browser.newPage({ viewport: { width: 180, height: 180 } });
  for (const app of ["promo", "showcase"]) {
    const svg = data(readFileSync("apps/" + app + "/public/favicon.svg"), "svg+xml");
    await touch.setContent(
      `<body style="margin:0;background:${app === "promo" ? "#ff5500" : "#151719"}"><img width="180" height="180" src="${svg}">`,
    );
    await touch.locator("img").screenshot({ path: `apps/${app}/public/icon-180.png` });
  }
  const source = await browser.newPage({
    viewport: { width: 1280, height: 850 },
    deviceScaleFactor: 2,
  });
  const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  async function render(app, name, title, line, image, control = false) {
    const knobs = app === "showcase";
    await card.setContent(`<!doctype html><style>
    *{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 82% 54%,${knobs ? "#303739" : "#44210f"},#0b0908 64%);color:#faedda;font-family:Arial}
    main{width:1200px;height:630px;position:relative;overflow:hidden;padding:61px 58px}
    header{height:67px;font:bold 40px Arial;letter-spacing:-2px}header img{height:66px}
    b{color:#ff631d}h1{font-size:${title.length > 10 ? 72 : 85}px;letter-spacing:-.065em;line-height:.96;margin:88px 0 26px;width:430px;text-wrap:balance}
    p{font:28px/1.27 Arial;color:#e7d9c8;width:385px;margin:0}
    footer{position:absolute;bottom:57px;font:700 17px monospace;letter-spacing:2px;text-transform:uppercase}
    figure{position:absolute;display:grid;place-items:center;inset:54px 48px 54px 500px;margin:0}
    figure img{max-width:100%;max-height:520px;object-fit:contain;border-radius:16px;box-shadow:0 30px 70px #0009}
    </style><main><header>${knobs ? "effect-knobs<b>.</b>" : '<img src="' + logo + '">'}</header>
    <h1>${title}<b>.</b></h1><p>${line}</p><footer><b>●</b> &nbsp;${knobs ? "Effect UI" : app === "promo" ? "mleko.app" : "Mleko / WebGPU"}</footer>
    <figure><img src="${image}" style="${control ? "width:540px" : ""}"></figure></main>`);
    await card.evaluate(async () => {
      await Promise.all([...document.images].map((i) => i.decode()));
      if (document.querySelector("p").getBoundingClientRect().bottom > 545)
        throw Error("title overflows");
    });
    await card.screenshot({ path: `apps/${app}/public/social/${name}.jpg`, quality: 91 });
  }
  const desk = asset("dj-desk.png");
  await render(
    "promo",
    "mleko",
    "Mleko",
    "A music visualiser, DJ desk and visual rack in your browser.",
    desk,
  );
  await render(
    "playground",
    "mleko",
    "Mix sound<br>and vision",
    "Play your music. Shape the picture.",
    desk,
  );
  await render(
    "playground",
    "dj",
    "DJ desk",
    "Two decks. One crossfader for sound and vision.",
    desk,
  );
  await render(
    "playground",
    "player",
    "Player",
    "Ibiza Afterglow<br>MilkDrop visualiser",
    asset("ibiza-afterglow.png"),
  );
  await source.goto("http://127.0.0.1:5187/?mode=rack");
  await source.locator("[data-rack-module]").first().waitFor();
  await source.evaluate(() => document.fonts.ready);
  await render(
    "playground",
    "rack",
    "Rack",
    "Patch your own visuals, one cable at a time.",
    data(await source.locator("#rack-view").screenshot()),
  );
  await source.goto("http://127.0.0.1:5188/");
  for (const story of stories) {
    const stage = source.locator('[data-stage="' + story.slug + '"]');
    await stage.locator(":scope > *").first().waitFor();
    await render(
      "showcase",
      story.slug,
      story.title,
      "Audio controls for Effect UI",
      data(await stage.screenshot()),
      true,
    );
  }
  await source.goto("http://127.0.0.1:5188/deck/");
  await source.locator("[data-deck] > *").first().waitFor();
  await render(
    "showcase",
    "controls",
    "Audio controls",
    "Build a desk with Effect UI.",
    data(await source.locator("[data-deck]").screenshot()),
  );
} finally {
  await browser.close();
}
