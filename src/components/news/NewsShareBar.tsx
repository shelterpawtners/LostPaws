import { useState } from "react";
import { Button, Field } from "../../design/ui";

export function NewsShareBar({ title, url }: { title: string; url: string }) {
  const [feedback, setFeedback] = useState<"idle" | "copied" | "manual">(
    "idle",
  );
  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);
  const links = [
    {
      name: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    },
    {
      name: "X",
      href: `https://x.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`,
    },
    {
      name: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    },
  ];

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("copied");
    } catch {
      setFeedback("manual");
    }
  }

  return (
    <section aria-labelledby="share-news-heading" className="mt-8 grid gap-3">
      <h2 id="share-news-heading" className="text-lg font-semibold">
        Share this post
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={copyLink}>
          Copy link
        </Button>
        {links.map(({ name, href }) => (
          <Button
            key={name}
            variant="secondary"
            href={href}
            aria-label={`Share on ${name} (opens in a new tab)`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {name}
          </Button>
        ))}
        <Button
          variant="secondary"
          href={`mailto:?subject=${encodedTitle}&body=${encodedUrl}`}
          aria-label="Share by email"
        >
          Email
        </Button>
      </div>
      <p role="status">
        {feedback === "copied" && "Link copied."}
        {feedback === "manual" && "Select the link below to copy it."}
      </p>
      {feedback === "manual" && (
        <Field label="Post link">
          <input
            value={url}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
          />
        </Field>
      )}
    </section>
  );
}
