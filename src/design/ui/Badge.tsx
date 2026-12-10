import type { ReactNode } from "react";

export type BadgeTone =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "brand"
  /** Special occasions only; one per screen. Gradient ring, never a fill. */
  | "special";

/** Pill label: bright fill with near-black text (Readable Text Rule). Status
 * tones always carry words, never colour alone. */
export function Badge({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const cls = ["sp-badge", tone !== "neutral" && `sp-badge--${tone}`, className]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={cls}>
      {icon}
      {children}
    </span>
  );
}
