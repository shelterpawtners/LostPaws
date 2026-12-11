import { Badge, Button, Card, EmptyState, PageHeader } from "../../design/ui";
import type { NewsPost } from "./news-content.mjs";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export function NewsPostDetails({ post }: { post: NewsPost }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <time dateTime={post.date}>
        {dateFormatter.format(new Date(post.date))}
      </time>
      {post.draft && <Badge>Draft</Badge>}
      {post.tags.map((tag) => (
        <Badge key={tag}>{tag}</Badge>
      ))}
    </div>
  );
}

export function NewsList({ posts }: { posts: readonly NewsPost[] }) {
  const newestFirst = [...posts].sort(
    (a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug),
  );
  return (
    <>
      <PageHeader title="News" lead="Updates on shelter adoption and events." />
      {newestFirst.length === 0 ? (
        <EmptyState
          title="No news posts yet"
          action={
            <Button to="/events" variant="secondary">
              Browse events
            </Button>
          }
        >
          We will post updates here. In the meantime, see upcoming adoption
          events.
        </EmptyState>
      ) : (
        <ul className="grid max-w-3xl gap-4">
          {newestFirst.map((post) => (
            <Card as="li" key={post.slug} className="grid gap-3 break-words">
              <NewsPostDetails post={post} />
              <h2 className="text-xl font-semibold">{post.title}</h2>
              <p>{post.summary}</p>
              <div>
                <Button
                  to={`/news/${post.slug}`}
                  variant="secondary"
                  aria-label={`Read more about ${post.title}`}
                >
                  Read more
                </Button>
              </div>
            </Card>
          ))}
        </ul>
      )}
    </>
  );
}
