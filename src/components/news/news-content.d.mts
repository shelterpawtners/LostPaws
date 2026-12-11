export type NewsPost = {
  slug: string;
  title: string;
  date: string;
  summary: string;
  image?: string;
  tags: string[];
  draft: boolean;
  markdown: string;
};

export { newsOrigin } from "./news-origin.mjs";
export function parseNewsPost(filename: string, source: string): NewsPost;
