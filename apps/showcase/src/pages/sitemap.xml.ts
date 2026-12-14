import { sitemap } from "../../../social/sitemap";
import { stories } from "../stories";
import { guides } from "../guides";

export const GET = ({ site }: { site: URL }) =>
  sitemap(site, [
    ...Object.keys(guides)
      .filter((path) => path !== "/")
      .map((path) => path.slice(1)),
    ...stories.map((story) => story.slug),
  ]);
