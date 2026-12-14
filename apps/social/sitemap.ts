// Only generated public page paths belong here. Never include queries or 404s.
export function sitemap(site: URL, slugs: readonly string[]) {
  const entries = ["", ...slugs].map((slug) => {
    const url = new URL(slug ? encodeURIComponent(slug) + "/" : "/", site);
    return `<url><loc>${url.href}</loc></url>`;
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>`,
    { headers: { "Content-Type": "application/xml" } },
  );
}
