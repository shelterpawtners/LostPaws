import { useId, useMemo, useState } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";
import { Button, Card, EmptyState } from "../../design/ui";
import {
  faqEntries,
  type LearnAudience,
  learnArticles,
} from "../../lib/learn-content";
import { LearnTopicCard } from "./LearnTopicCard";
import "./Learn.css";

const audienceOrder: (LearnAudience | "All")[] = [
  "All",
  "Guardians",
  "Vendors and businesses",
  "Shelters and rescues",
  "Everyone",
];

type FaqEntry = (typeof faqEntries)[number];

/**
 * One question. A real button carries aria-expanded so screen readers hear
 * the state, and Enter or Space toggles it. The answer is hidden, not
 * removed, so its id stays valid for aria-controls.
 */
function FaqItem({ entry }: { entry: FaqEntry }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const buttonId = `${id}-question`;
  const panelId = `${id}-answer`;

  return (
    <Card
      as="li"
      flush
      className={open ? "learnFaqItem learnFaqItem--open" : "learnFaqItem"}
    >
      <h2 className="learnFaqQuestion">
        <button
          type="button"
          id={buttonId}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
        >
          <span>{entry.question}</span>
          <ChevronDown className="learnFaqChevron" aria-hidden="true" />
        </button>
      </h2>
      <div className="learnFaqAnswer" id={panelId} hidden={!open}>
        <p>{entry.answer}</p>
      </div>
    </Card>
  );
}

export function FaqPage() {
  const [audience, setAudience] = useState<LearnAudience | "All">("All");
  const visible = useMemo(
    () =>
      audience === "All"
        ? faqEntries
        : faqEntries.filter((entry) => entry.audience === audience),
    [audience],
  );
  const total = faqEntries.length;

  return (
    <div className="learnPage">
      <section className="learnHero">
        <div className="learnWrap">
          <span className="learnEyebrow">
            <HelpCircle aria-hidden="true" /> FAQ
          </span>
          <h1>Questions we would rather answer up front.</h1>
          <p className="learnLead">
            Including what things cost, what is not built yet, and what we will
            not claim.
          </p>
        </div>
      </section>

      <section className="learnFaqSection">
        <div className="learnWrap">
          <div
            className="learnFaqFilters"
            role="group"
            aria-label="Filter questions by audience"
          >
            {audienceOrder.map((option) => (
              <Button
                key={option}
                size="sm"
                variant={audience === option ? "primary" : "secondary"}
                aria-pressed={audience === option}
                onClick={() => setAudience(option)}
              >
                {option}
              </Button>
            ))}
          </div>

          <p className="learnFaqCount" role="status" aria-live="polite">
            Showing {visible.length} of {total}{" "}
            {total === 1 ? "question" : "questions"}
          </p>

          {visible.length > 0 ? (
            <ul className="learnFaqList">
              {visible.map((entry) => (
                <FaqItem key={entry.question} entry={entry} />
              ))}
            </ul>
          ) : (
            <EmptyState
              className="learnFaqEmpty"
              title="No questions here yet"
              action={
                <Button variant="secondary" onClick={() => setAudience("All")}>
                  Show all questions
                </Button>
              }
            >
              Nothing is filed under {audience} yet.
            </EmptyState>
          )}
        </div>
      </section>

      <section className="learnIndexSection" aria-labelledby="faq-more">
        <div className="learnWrap">
          <h2 id="faq-more">Read more</h2>
          <ul className="learnIndexGrid">
            {learnArticles.slice(0, 4).map((article) => (
              <LearnTopicCard key={article.slug} article={article} />
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
