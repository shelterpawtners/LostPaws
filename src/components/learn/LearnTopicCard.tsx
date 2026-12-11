import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Badge, Card } from "../../design/ui";
import type { learnArticles } from "../../lib/learn-content";

/**
 * One topic in a Learn list. The title link stretches over the whole card,
 * so the card stays one tab stop and the link's name is just the title.
 */
export function LearnTopicCard({
  article,
}: {
  article: (typeof learnArticles)[number];
}) {
  return (
    <Card as="li" interactive className="learnIndexCard">
      <Badge tone="brand" className="learnAudienceTag">
        {article.audience}
      </Badge>
      <h3>
        <Link className="learnIndexLink" to={`/learn/${article.slug}`}>
          {article.title}
        </Link>
      </h3>
      <p>{article.summary}</p>
      <span className="learnIndexMore" aria-hidden="true">
        Read this <ArrowRight />
      </span>
    </Card>
  );
}
