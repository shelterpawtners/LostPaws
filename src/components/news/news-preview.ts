import { parseNewsPost } from "./news-content.mjs";

const sources = import.meta.glob<string>("/content/news/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
});

export function previewNewsPosts() {
  return Object.entries(sources).map(([path, source]) =>
    parseNewsPost(path, source),
  );
}
