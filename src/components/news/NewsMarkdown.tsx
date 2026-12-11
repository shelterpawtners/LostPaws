import type { ReactNode } from "react";

// News uses a small Markdown subset. React escapes author text, including HTML.
function inline(text: string): ReactNode {
  return text
    .split(
      /(\[[^\]\n]+\]\((?:https?:\/\/|\/(?![\\/]))[^\s)]+\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/,
    )
    .map((part, index) => {
      const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (link) {
        return (
          <a className="underline" href={link[2]} key={index}>
            {link[1]}
          </a>
        );
      }
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }
      if (/^\*[^*]+\*$/.test(part)) {
        return <em key={index}>{part.slice(1, -1)}</em>;
      }
      if (/^`[^`]+`$/.test(part)) {
        return <code key={index}>{part.slice(1, -1)}</code>;
      }
      return part;
    });
}

export function NewsMarkdown({ markdown }: { markdown: string }) {
  let headingLevel = 2;
  return (
    <div className="grid gap-4 break-words leading-relaxed">
      {markdown.split(/\r?\n[ \t]*\r?\n/).map((block, index) => {
        const heading = block.match(/^(#{1,6})[ \t]+([^\n]+)$/);
        if (heading) {
          const level = Math.min(
            Math.max(2, heading[1].length),
            headingLevel + (index > 0 ? 1 : 0),
          );
          headingLevel = level;
          const Heading = `h${level}` as "h2" | "h3" | "h4" | "h5" | "h6";
          return (
            <Heading className="text-xl font-semibold" key={index}>
              {inline(heading[2])}
            </Heading>
          );
        }
        const lines = block.split(/\r?\n/);
        const unordered = /^[-*+]\s+/;
        const ordered = /^\d+\.\s+/;
        const marker = [unordered, ordered].find((pattern) =>
          lines.every((line) => pattern.test(line)),
        );
        if (marker) {
          const List = marker === ordered ? "ol" : "ul";
          return (
            <List
              key={index}
              className={
                marker === ordered ? "list-decimal pl-6" : "list-disc pl-6"
              }
            >
              {lines.map((line, item) => (
                <li key={item}>{inline(line.replace(marker, ""))}</li>
              ))}
            </List>
          );
        }
        return <p key={index}>{inline(lines.join(" "))}</p>;
      })}
    </div>
  );
}
