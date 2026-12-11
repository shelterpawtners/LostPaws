import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Badge, Button, Card, PageHeader } from "../../design/ui";
import { findLearnArticle, learnArticles } from "../../lib/learn-content";
import "./Learn.css";

export function LearnArticlePage() {
  const { slug } = useParams();
  const article = findLearnArticle(slug);
  if (!article) return <Navigate to="/learn" replace />;

  const related = article.related
    .map((relatedSlug) => findLearnArticle(relatedSlug))
    .filter((item): item is (typeof learnArticles)[number] => Boolean(item));

  return (
    <div className="learnPage">
      <article className="learnArticle">
        <div className="learnWrap">
          <PageHeader
            className="learnArticleHeader"
            before={
              <>
                <Link className="learnBack" to="/learn">
                  <ArrowLeft aria-hidden="true" /> All topics
                </Link>
                <Badge tone="brand" className="learnAudienceTag">
                  {article.audience}
                </Badge>
              </>
            }
            title={article.title}
            lead={article.summary}
          />

          <ol className="learnSteps">
            {article.steps.map((step) => (
              <Card as="li" key={step.heading}>
                <h2>{step.heading}</h2>
                <p>{step.body}</p>
              </Card>
            ))}
          </ol>

          {article.cta && (
            <Button to={article.cta.to}>
              {article.cta.label} <ArrowRight aria-hidden="true" />
            </Button>
          )}

          {related.length > 0 && (
            <section className="learnRelated" aria-labelledby="learn-related">
              <h2 id="learn-related">Related topics</h2>
              <ul>
                {related.map((item) => (
                  <li key={item.slug}>
                    <Link to={`/learn/${item.slug}`}>{item.title}</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="learnUpdated">Last updated {article.lastUpdated}</p>
        </div>
      </article>
    </div>
  );
}
