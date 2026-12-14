# Social sharing

## Tutorial

Build the app you want to check, then read the head of the generated page before any client code runs. From the repository root, run the commands for that app.

| App                 | Build                    | Check HTML, images and sitemap                 |
| ------------------- | ------------------------ | ---------------------------------------------- |
| Player, DJ and Rack | `bun run build`          | `bun verification/social/check.mjs playground` |
| Mleko.app           | `bun run promo:build`    | `bun verification/social/check.mjs promo`      |
| Effect Knobs        | `bun run showcase:build` | `bun verification/social/check.mjs showcase`   |

Open the relevant JPEG in the app’s `public/social/` directory. The [Player](../apps/playground/public/social/player.jpg) uses Ibiza Afterglow. The [Rack](../apps/playground/public/social/rack.jpg) and [control cards](../apps/showcase/public/social/) show the running interfaces.

## How-to guides

### Change a preview

- Edit the default app metadata in [index.html](../apps/playground/index.html). Mode headings live in [linked-mode.ts](../apps/playground/src/linked-mode.ts) and descriptions in the [Worker](../infra/mleko/worker.ts). Keep the [app sitemap](../apps/playground/public/sitemap.xml) aligned with canonical views.
- Both Astro layouts use [SocialHead](../apps/social/Head.astro). The promo description comes from [site.ts](../apps/promo/src/site.ts). For Effect Knobs, edit the [guide descriptions](../apps/showcase/src/guides.ts) or the [stories](../apps/showcase/src/stories.ts). A new story needs a card with its slug. Each Astro site builds its own sitemap. Error pages carry `noindex`.
- Keep card artwork public, free of personal data and legible at phone size. Use an absolute production URL, a 1200 × 630 JPEG and alt text describing the picture.

### Refresh the artwork

Build the playground and showcase first. Start each server in its own terminal from the workspace root.

```sh
node_modules/.bin/vite preview apps/playground --host 127.0.0.1 --port 5187 --strictPort
node_modules/.bin/vite preview apps/showcase --host 127.0.0.1 --port 5188 --strictPort
```

With WebGPU available in Chrome, run `node verification/social/artwork.mjs`. This replaces all social cards and the two Astro touch icons. Review the changes before committing. Stop both previews when finished. CI validates the checked-in artwork without regenerating it.

## Reference

| App link                          | Preview                     |
| --------------------------------- | --------------------------- |
| `/` or an unknown mode            | Mleko overview              |
| `/?mode=dj`                       | Two decks and the mixer     |
| `/?mode=rack`                     | Modular Rack                |
| `/?mode=player` or `/?mode=video` | Player with Ibiza Afterglow |

The app accepts mixed case. The canonical and Open Graph URLs include only the recognised, lower-case mode. The video alias uses the Player URL. Other options still work in the browser. A shared link never includes the contents of a local file.

## Explanation

Social crawlers can read the initial response without running JavaScript. The Astro sites generate that response at build time. The Player has one static HTML file, so its Cloudflare Worker selects the mode metadata on a root request. The browser also updates the tab title when the view changes. The normal Vite preview only serves the static file. The local metadata check passes it through the Worker using Bun’s HTMLRewriter.

The Moon browser tasks and hosted Player smoke task check affected builds. Changes to the shared Astro head affect both Astro sites. Changes to the checker alone trigger tests without selecting a deployment. After release, [delivery verification](../infra/delivery.mjs) checks the hosted mode URLs and JPEG responses. Check the actual cards in the intended sharing services too, since services can cache earlier previews.
