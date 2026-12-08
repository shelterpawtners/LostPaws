import type { ReactNode } from "react";

/** Short heading, one sentence and at most one action. `art` is decorative. */
export function EmptyState({
  title,
  children,
  action,
  art,
  headingLevel = 2,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  art?: ReactNode;
  headingLevel?: 1 | 2 | 3;
  className?: string;
}) {
  const Heading = (["h1", "h2", "h3"] as const)[headingLevel - 1];
  return (
    <div className={["sp-empty", className].filter(Boolean).join(" ")}>
      {art}
      <Heading className="sp-empty__title">{title}</Heading>
      {children && <p className="sp-empty__body">{children}</p>}
      {action}
    </div>
  );
}

/** The breathing ShelterPawtners mark (sp-anim-04); stops itself under reduced motion. */
export function BreathingMarkArt() {
  return (
    <img
      className="sp-empty__art"
      src={`${import.meta.env.BASE_URL}brand/sp/sp-anim-04-breathing-loop.svg`}
      width={120}
      height={102}
      alt=""
    />
  );
}
