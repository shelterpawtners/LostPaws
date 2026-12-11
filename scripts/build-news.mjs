import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { newsOrigin, parseNewsPost } from "../src/components/news/news-content.mjs";

function escapeHtml(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
  return value.replace(/[&<>"]/g, (character) => entities[character]);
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

  return template
    .replace(
      /<meta\s+(?:name|property)="(?:description|og:(?!site_name")[^"]+|twitter:[^"]+)"[^>]*>\s*/g,
      "",
    )
    .replace(/<title>[^<]*<\/title>/, () => metadata);
}

export async function buildNews({ contentDir, distDir, basePath = "/" }) {
  const files = (await readdir(contentDir)).filter((name) => name.endsWith(".md"));
  const posts = [];
  for (const file of files) {
    const post = parseNewsPost(file, await readFile(join(contentDir, file), "utf8"));
    if (!post.draft) posts.push(post);
  }

  const template = await readFile(join(distDir, "index.html"), "utf8");
  const newsDir = join(distDir, "news");
  await mkdir(newsDir, { recursive: true });
  await writeFile(join(newsDir, "posts.json"), JSON.stringify(posts));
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
