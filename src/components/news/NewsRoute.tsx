import { useEffect, useState } from "react";
import { useHref, useLocation, useParams } from "react-router-dom";
import { Button, LoadingSpinner, PageHeader } from "../../design/ui";
import { titleForPath } from "../../lib/document-title";
import type { NewsPost } from "./news-content.mjs";
import { newsOrigin } from "./news-origin.mjs";
import { NewsList, NewsPostDetails } from "./NewsList";
import { NewsMarkdown } from "./NewsMarkdown";
import { NewsShareBar } from "./NewsShareBar";

async function loadNewsPosts(signal: AbortSignal): Promise<NewsPost[]> {
  if (import.meta.env.DEV) {
    const { previewNewsPosts } = await import("./news-preview");
    return previewNewsPosts();
  }
  const response = await fetch(`${import.meta.env.BASE_URL}news/posts.json`, {
    signal,
  });
  if (!response.ok) throw new Error("News posts could not be loaded");
  return response.json();
}

function NewsArticle({ post }: { post: NewsPost }) {
  const { pathname } = useLocation();
  const href = useHref(`/news/${post.slug}`);
  const origin = import.meta.env.DEV ? window.location.origin : newsOrigin;

  useEffect(() => {
    document.title = titleForPath(pathname, post.title);
  }, [pathname, post.title]);

  return (
    <article className="newsArticle">
      <PageHeader
        title={post.title}
        lead={post.summary}
        before={
          <Button to="/news" variant="ghost">
            Back to news
          </Button>
        }
      />
      <div className="newsArticle__body">
        <NewsPostDetails post={post} />
        {post.image && (
          <img src={post.image} alt="" className="newsArticle__image" />
        )}
        <NewsMarkdown markdown={post.markdown} />
      </div>
      <NewsShareBar
        key={post.slug}
        title={post.title}
        url={new URL(href, origin).href}
      />
    </article>
  );
}

export default function NewsRoute() {
  const { slug } = useParams<{ slug: string }>();
  const [result, setResult] = useState<NewsPost[] | "error">();

  useEffect(() => {
    const controller = new AbortController();
    loadNewsPosts(controller.signal).then(
      (posts) => {
        if (!controller.signal.aborted) setResult(posts);
      },
      () => {
        if (!controller.signal.aborted) setResult("error");
      },
    );
    return () => controller.abort();
  }, []);

  if (!result)
    return (
      <div className="sp-container newsPage">
        <LoadingSpinner label="Loading news" />
      </div>
    );
  const post =
    result === "error" ? undefined : result.find((item) => item.slug === slug);
  return (
    <div className="sp-container newsPage">
      {result === "error" ? (
        <PageHeader
          title="News unavailable"
          lead="Please try again in a moment."
        />
      ) : !slug ? (
        <NewsList posts={result} />
      ) : post ? (
        <NewsArticle post={post} />
      ) : (
        <PageHeader
          title="News post not found"
          actions={
            <Button to="/news" variant="secondary">
              Back to news
            </Button>
          }
        />
      )}
    </div>
  );
}
