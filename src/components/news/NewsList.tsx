import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, EmptyState, PageHeader } from "../../design/ui";
import type { NewsPost } from "./news-content.mjs";
import "./news.css";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export function NewsPostDetails({ post }: { post: NewsPost }) {
  return (
    <div className="newsDetails">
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

function NewsCard({ post, featured }: { post: NewsPost; featured?: boolean }) {
  return (
    <Card
      as="li"
      className={featured ? "newsCard newsCard--featured" : "newsCard"}
    >
      {featured && <p className="newsCard__eyebrow">Latest</p>}
      <NewsPostDetails post={post} />
      <h2 className="newsCard__title">
        <Link to={`/news/${post.slug}`}>{post.title}</Link>
      </h2>
      <p className="newsCard__summary">{post.summary}</p>
      <p className="newsCard__more" aria-hidden="true">
        Read more <ArrowRight />
      </p>
    </Card>
  );
}

export function NewsList({ posts }: { posts: readonly NewsPost[] }) {
  const newestFirst = [...posts].sort(
    (a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug),
  );
  const [latest, ...rest] = newestFirst;
  return (
    <>
      <PageHeader
        title="News"
        lead="Updates on shelter adoption, local pet events and the ShelterPawtners community."
      />
      {!latest ? (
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
        <ul className="newsGrid">
          <NewsCard post={latest} featured />
          {rest.map((post) => (
            <NewsCard key={post.slug} post={post} />
          ))}
        </ul>
      )}
    </>
  );
}
