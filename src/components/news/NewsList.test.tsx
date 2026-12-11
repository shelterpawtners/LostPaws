import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { NewsList } from "./NewsList";
import type { NewsPost } from "./news-content.mjs";

it("lists posts newest first and links to each article", () => {
  const older: NewsPost = {
    slug: "earlier-event",
    title: "Earlier event",
    date: "2026-12-01",
    summary: "An earlier update.",
    tags: [],
    draft: false,
    markdown: "An earlier update.",
  };
  const newer = {
    ...older,
    slug: "recent-event",
    title: "Recent event",
    date: "2026-12-10",
    summary: "A recent update.",
  };
  const markup = renderToStaticMarkup(
    <MemoryRouter>
      <NewsList posts={[older, newer]} />
    </MemoryRouter>,
  );
  expect(markup).toContain('dateTime="2026-12-10"');
  expect(markup).toContain("A recent update.");
  expect(markup).toContain('href="/news/recent-event"');
  expect(markup).toContain('href="/news/earlier-event"');
  expect(markup.indexOf("/news/recent-event")).toBeLessThan(
    markup.indexOf("/news/earlier-event"),
  );
});

it("shows an empty state before the first post is published", () => {
  expect(
    renderToStaticMarkup(
      <MemoryRouter>
        <NewsList posts={[]} />
      </MemoryRouter>,
    ),
  ).toContain("No news posts yet");
});
