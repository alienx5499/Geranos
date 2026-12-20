/** Where the site is served. Every absolute URL in the plain-text files starts here. */
export const SITE_ORIGIN = "https://geranos.0xprabal.com";

export const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;

/** Every page of the site, as the search and agent crawlers list them. */
export function sitemapXml(date: string, names: readonly string[]): string {
  const urls = ["", ...names.map((n) => `/${n}`), "/llms.txt"]
    .map((p) => `<url><loc>${SITE_ORIGIN}${p}</loc><lastmod>${date}</lastmod></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

const textType = (ext: string, type: string) => ({
  source: `/(.*)\\.${ext}`,
  headers: [{ key: "Content-Type", value: `${type}; charset=utf-8` }],
});

/** The Vercel settings for the static site: clean URLs, security headers, and the plain-text content types. */
export const vercelConfig = () => ({
  cleanUrls: true,
  trailingSlash: false,
  headers: [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "public, max-age=300, must-revalidate" },
        {
          key: "Content-Security-Policy",
          value:
            "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
        },
      ],
    },
    textType("md", "text/markdown"),
    textType("txt", "text/plain"),
  ],
});
