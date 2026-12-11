import { JSON_SCHEMA, load } from "js-yaml";

export { newsOrigin } from "./news-origin.mjs";

export function parseNewsPost(filename, source) {
  const slug = filename.split("/").at(-1).replace(/\.md$/, "");
  const fail = (message) => {
    throw new Error(`${filename}: ${message}`);
  };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    fail("use a kebab-case filename");

  const match = source.match(
    /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/,
  );
  if (!match) fail("missing YAML front matter");
  const metadata = load(match[1], { schema: JSON_SCHEMA, filename });
  const { title, date, summary, image, tags, draft } = metadata ?? {};
  const hasText = (value) =>
    typeof value === "string" && value.trim().length > 0;
  if (!hasText(title) || !hasText(summary))
    fail("title and summary are required");
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    fail("date must use YYYY-MM-DD");
  }
  const parsed = new Date(date);
  if (
    Number.isNaN(parsed.valueOf()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    fail("date must be a real calendar date");
  }
  if (!Array.isArray(tags) || !tags.every(hasText))
    fail("tags must be a list of text values");
  if (typeof draft !== "boolean") fail("draft must be true or false");
  const markdown = source.slice(match[0].length).trim();
  if (!markdown) fail("post body is required");

  let imageUrl;
  if (image !== undefined) {
    if (!hasText(image) || !/^(?:\/(?![\\/])|https:\/\/)/i.test(image)) {
      fail("image must be an HTTPS URL or a root-relative path");
    }
    imageUrl = image.trim();
  }
  return { slug, title, date, summary, image: imageUrl, tags, draft, markdown };
}
