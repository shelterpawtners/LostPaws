import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { buildNews } from "./build-news.mjs";

it("publishes per-post share metadata while keeping the sample draft out of build output", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lostpaws-news-"));
  try {
    const contentDir = join(directory, "content");
    const distDir = join(directory, "dist");
    await mkdir(contentDir);
    await mkdir(distDir);
    const sample = await readFile("content/news/planning-a-shelter-event-visit.md", "utf8");
    const template = await readFile("index.html", "utf8");
    await writeFile(join(contentDir, "planning-a-shelter-event-visit.md"), sample);
    await writeFile(join(contentDir, "published-sample.md"), sample
      .replace("draft: true", "draft: false")
      .replace(/^title: .+$/m, 'title: \'Visit & bring a "friend"\''));
    await writeFile(join(distDir, "index.html"), template);

    expect(await buildNews({ contentDir, distDir })).toBe(1);
    const html = await readFile(join(distDir, "news/published-sample/index.html"), "utf8");
    expect(html).toContain('<meta property="og:title" content="Visit &amp; bring a &quot;friend&quot;" />');
    expect(html.match(/property="og:title"/g)).toHaveLength(1);
    expect(html).toContain("<title>Visit &amp; bring a &quot;friend&quot; | ShelterPawtners</title>");
    expect(html).toContain('<meta name="description" content="What to check with the organizer');
    expect(html).toContain('<meta name="twitter:description" content="What to check with the organizer');
    expect(html).toContain('<meta property="og:url" content="https://shelterpawtners.com/news/published-sample"');
    const posts = JSON.parse(await readFile(join(distDir, "news/posts.json"), "utf8"));
    expect(posts.map(({ slug }) => slug)).toEqual(["published-sample"]);
    expect(html).toContain('<link rel="alternate" type="application/atom+xml" title="ShelterPawtners news" href="/news/feed.xml" />');
    const feed = await readFile(join(distDir, "news/feed.xml"), "utf8");
    expect(feed).toContain("<feed xmlns=\"http://www.w3.org/2005/Atom\">");
    expect(feed).toContain("<title>Visit &amp; bring a &quot;friend&quot;</title>");
    expect(feed).not.toContain("Planning a visit");
    const sitemap = await readFile(join(distDir, "sitemap-news.xml"), "utf8");
    expect(sitemap).toContain("<loc>https://shelterpawtners.com/news/published-sample</loc>");
    expect(sitemap).not.toContain("planning-a-shelter-event-visit");
    const index = await readFile(join(distDir, "news/index.html"), "utf8");
    expect(index).toContain('href="/news/feed.xml"');
    await expect(readFile(join(distDir, "news/planning-a-shelter-event-visit/index.html"))).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
