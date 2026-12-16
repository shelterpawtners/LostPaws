import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "../../design/ui";

export type BookPage = { key: string; label: string; to: string };

/** The contents list (links, aria-current) for the book's pages. */
export function BookContents({
  pages,
  visible,
}: {
  pages: BookPage[];
  visible: string[];
}) {
  return (
    <nav className="scbContents" aria-label="Book contents">
      <ol>
        {pages.map((page) => (
          <li key={page.key}>
            <Link
              to={page.to}
              aria-current={visible.includes(page.key) ? "page" : undefined}
            >
              {page.label}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Previous and Next (44px or more) with "Page n of N". */
export function BookTurns({
  previous,
  next,
  status,
}: {
  previous?: BookPage;
  next?: BookPage;
  status: string;
}) {
  return (
    <div className="scbTurns">
      {previous ? (
        <Button variant="secondary" to={previous.to}>
          <ChevronLeft aria-hidden="true" /> Previous
          <span className="scbSr">: {previous.label}</span>
        </Button>
      ) : (
        <span />
      )}
      <p className="scbMuted scbSmall" aria-live="polite">
        {status}
      </p>
      {next ? (
        <Button variant="secondary" to={next.to}>
          Next<span className="scbSr">: {next.label}</span>{" "}
          <ChevronRight aria-hidden="true" />
        </Button>
      ) : (
        <span />
      )}
    </div>
  );
}
