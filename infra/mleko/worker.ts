import type { ExportedHandler, Fetcher, HTMLRewriter as Rewriter } from "@cloudflare/workers-types";
import { linkedMode, modeTitles } from "../../apps/playground/src/linked-mode.ts";

declare const HTMLRewriter: typeof Rewriter;
const origin = "https://mleko.opsydyn.xyz/";
const views = {
  dj: {
    description:
      "Mix two decks in your browser. One crossfader blends the music and the live visuals.",
    alt: "Two turntables and a mixer below Mleko’s live visualiser.",
  },
  rack: {
    description:
      "Connect modules with virtual cables and build a visual mix that moves with your music.",
    alt: "Mleko’s modular Rack with patch cables and three live visual displays.",
  },
  player: {
    description:
      "Play a local track with a MilkDrop preset and watch it respond to the music in your browser.",
    alt: "The glowing sun and purple waves of Ibiza Afterglow in Mleko Player.",
  },
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const mode = linkedMode(url.searchParams);
    const response = await env.ASSETS.fetch(request);
    if (
      !mode ||
      url.pathname !== "/" ||
      request.method !== "GET" ||
      response.status !== 200 ||
      !response.headers.get("content-type")?.startsWith("text/html")
    )
      return response;

    const { description, alt } = views[mode];
    const title = modeTitles[mode];
    const canonical = origin + "?mode=" + mode;
    const image = origin + "social/" + mode + ".jpg";
    // Use only values from the allowlist, never the incoming host or arbitrary query text.
    const rewriter = new HTMLRewriter()
      .on("title", {
        element(el) {
          el.setInnerContent(title);
        },
      })
      .on('link[rel="canonical"]', {
        element(el) {
          el.setAttribute("href", canonical);
        },
      });
    for (const [key, value] of Object.entries({
      description,
      "og:url": canonical,
      "og:title": title,
      "og:description": description,
      "og:image": image,
      "og:image:alt": alt,
      "twitter:title": title,
      "twitter:description": description,
      "twitter:image": image,
      "twitter:image:alt": alt,
    })) {
      const attr = key.startsWith("og:") ? "property" : "name";
      rewriter.on(`meta[${attr}="${key}"]`, {
        element(el) {
          el.setAttribute("content", value);
        },
      });
    }
    const result = rewriter.transform(response);
    result.headers.delete("etag");
    return result;
  },
} satisfies ExportedHandler<{ ASSETS: Fetcher }>;
