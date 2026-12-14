import { sitemap } from "../../../social/sitemap";

export const GET = ({ site }: { site: URL }) => sitemap(site, []);
