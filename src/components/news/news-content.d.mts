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

export const newsOrigin: string;
export function parseNewsPost(filename: string, source: string): NewsPost;
