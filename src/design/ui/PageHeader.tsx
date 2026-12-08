import type { HTMLAttributes, ReactNode } from "react";

/**
 * Page title block. Renders a div, not <header>: legacy global styles target
 * every <header> element as the sticky site header.
 */
export function PageHeader({
  title,
  lead,
  actions,
  before,
  titleId,
  className,
}: {
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  /** Content above the title such as a back link (not an eyebrow). */
  before?: ReactNode;
  titleId?: string;
  className?: string;
}) {
  return (
    <div className={["sp-page-header", className].filter(Boolean).join(" ")}>
      {before}
      <h1 className="sp-page-header__title" id={titleId}>
        {title}
      </h1>
      {lead && <p className="sp-page-header__lead">{lead}</p>}
      {actions && <div className="sp-page-header__actions">{actions}</div>}
    </div>
  );
}

type SectionProps = HTMLAttributes<HTMLElement> & {
  tone?: "default" | "subtle";
  /** Wrap children in the page container. Default true. */
  contained?: boolean;
  children: ReactNode;
};

/** Vertical rhythm wrapper for one page section. */
export function Section({
  tone = "default",
  contained = true,
  className,
  children,
  ...rest
}: SectionProps) {
  const cls = [
    "sp-section",
    tone === "subtle" && "sp-section--subtle",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <section className={cls} {...rest}>
      {contained ? <div className="sp-container">{children}</div> : children}
    </section>
  );
}
