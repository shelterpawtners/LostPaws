import type { ReactNode } from "react";

export type NoticeTone = "info" | "success" | "warning" | "danger";

const ICONS: Record<NoticeTone, ReactNode> = {
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  success: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16 9.5" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3.5 21 19H3L12 3.5Z" />
      <path d="M12 10v4M12 16.5h.01" />
    </>
  ),
  danger: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
};

/** Inline alert / status message. Danger and warning are announced assertively
 * (role="alert"); info and success politely (role="status"). Colour never
 * carries meaning alone: every tone has a drawn icon and the caller's words. */
export function Notice({
  tone = "info",
  title,
  children,
  role,
  className,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  /** Override the announcement role, e.g. "status" for a static warning that
   * is already on screen at load. Default follows the tone. */
  role?: "alert" | "status" | "note";
  className?: string;
}) {
  const urgent = tone === "danger" || tone === "warning";
  const r = role ?? (urgent ? "alert" : "status");
  const cls = ["sp-notice", `sp-notice--${tone}`, className]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={cls} role={r === "note" ? undefined : r}>
      <svg
        className="sp-notice__icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {ICONS[tone]}
      </svg>
      <div className="sp-notice__body">
        {title && <p className="sp-notice__title">{title}</p>}
        {children && <div className="sp-notice__text">{children}</div>}
      </div>
    </div>
  );
}
