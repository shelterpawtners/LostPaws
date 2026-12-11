import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { NewsShareBar } from "./NewsShareBar";

it("renders labelled controls and encodes the article for each share destination", () => {
  const url = "https://shelterpawtners.com/news/adoption?view=1&entry=2";
  const markup = renderToStaticMarkup(
    <NewsShareBar title="Shelters & rescues" url={url} />,
  );
  expect(markup).toMatch(/<button[^>]*>Copy link<\/button>/);
  expect(markup).toContain('aria-label="Share by email"');
  const hrefs = Array.from(
    markup.matchAll(/href="([^"]+)"/g),
    ([, href]) => new URL(href.replaceAll("&amp;", "&")),
  );
  expect(hrefs.map((href) => [href.origin, href.pathname])).toEqual([
    ["https://www.facebook.com", "/sharer/sharer.php"],
    ["https://x.com", "/intent/tweet"],
    ["https://www.linkedin.com", "/sharing/share-offsite/"],
    ["null", ""],
  ]);
  expect(
    hrefs.map((href) =>
      ["u", "url", "body"]
        .map((key) => href.searchParams.get(key))
        .find(Boolean),
    ),
  ).toEqual([url, url, url, url]);
  expect(hrefs[1].searchParams.get("text")).toBe("Shelters & rescues");
  expect(hrefs[3].searchParams.get("subject")).toBe("Shelters & rescues");
});
