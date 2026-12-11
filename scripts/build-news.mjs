import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseNewsPost } from "../src/components/news/news-content.mjs";
import { newsOrigin } from "../src/components/news/news-origin.mjs";

function escapeHtml(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
  return value.replace(/[&<>"]/g, (character) => entities[character]);
}

const feedLink = (basePath) =>
  `<link rel="alternate" type="application/atom+xml" title="ShelterPawtners news" href="${basePath}news/feed.xml" />`;

function renderIndex(template, basePath) {
  const url = new URL(`${basePath}news`, newsOrigin).href;
  const description = "Updates on shelter adoption and events from ShelterPawtners.";
  const metadata = [
    "<title>News | ShelterPawtners</title>",
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    feedLink(basePath),
    `<meta property="og:title" content="News | ShelterPawtners" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
  ].join("\n    ");
  return stripSharedMetadata(template).replace(/<title>[^<]*<\/title>/, () => metadata);
}

function stripSharedMetadata(template) {
  return template.replace(
    /<meta\s+(?:name|property)="(?:description|og:(?!site_name")[^"]+|twitter:[^"]+)"[^>]*>\s*/g,
    "",
  );
}

export function renderFeed(posts, basePath = "/") {
  const url = (path) => new URL(`${basePath}${path}`, newsOrigin).href;
  const updated = posts[0] ? `${posts[0].date}T00:00:00Z` : "1970-01-01T00:00:00Z";
  const entries = posts
    .map(
      (post) => `  <entry>
    <title>${escapeHtml(post.title)}</title>
    <id>${url(`news/${post.slug}`)}</id>
    <link href="${url(`news/${post.slug}`)}" />
    <updated>${post.date}T00:00:00Z</updated>
    <summary>${escapeHtml(post.summary)}</summary>
${post.tags.map((tag) => `    <category term="${escapeHtml(tag)}" />`).join("\n")}
  </entry>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>ShelterPawtners news</title>
  <id>${url("news")}</id>
  <link href="${url("news")}" />
  <link rel="self" href="${url("news/feed.xml")}" />
  <updated>${updated}</updated>
${entries}
</feed>
`;
}

export function renderSitemap(posts, basePath = "/") {
  const url = (path) => new URL(`${basePath}${path}`, newsOrigin).href;
  const entries = [`  <url><loc>${url("news")}</loc></url>`].concat(
    posts.map(
      (post) => `  <url><loc>${url(`news/${post.slug}`)}</loc><lastmod>${post.date}</lastmod></url>`,
    ),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>
`;
}

function renderPost(template, post, basePath) {
  const url = new URL(`${basePath}news/${post.slug}`, newsOrigin).href;
  const title = escapeHtml(post.title);
  const description = escapeHtml(post.summary);
  const image = escapeHtml(new URL(post.image ?? "/brand/social-card.png", newsOrigin).href);
  const metadata = [
    `<title>${title} | ShelterPawtners</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    feedLink(basePath),
    '<meta property="og:type" content="article" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="article:published_time" content="${post.date}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ].join("\n    ");

  return stripSharedMetadata(template).replace(/<title>[^<]*<\/title>/, () => metadata);
}

export async function buildNews({ contentDir, distDir, basePath = "/" }) {
  const files = (await readdir(contentDir)).filter((name) => name.endsWith(".md"));
  const posts = [];
  for (const file of files) {
    const post = parseNewsPost(file, await readFile(join(contentDir, file), "utf8"));
    if (!post.draft) posts.push(post);
  }

  const template = await readFile(join(distDir, "index.html"), "utf8");
  posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
  const newsDir = join(distDir, "news");
  await mkdir(newsDir, { recursive: true });
  await writeFile(join(newsDir, "posts.json"), JSON.stringify(posts));
  await writeFile(join(newsDir, "index.html"), renderIndex(template, basePath));
  await writeFile(join(newsDir, "feed.xml"), renderFeed(posts, basePath));
  await writeFile(join(distDir, "sitemap-news.xml"), renderSitemap(posts, basePath));
  for (const post of posts) {
    const postDir = join(newsDir, post.slug);
    await mkdir(postDir, { recursive: true });
    await writeFile(join(postDir, "index.html"), renderPost(template, post, basePath));
  }
  return posts.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const count = await buildNews({
    contentDir: "content/news",
    distDir: "dist",
    basePath: process.env.GITHUB_PAGES === "true" ? "/LostPaws/" : "/",
  });
  console.log(`Generated news metadata for ${count} published posts.`);
}
