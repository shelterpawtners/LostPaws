import type { ReactNode } from "react";

export type BadgeTone =
  "neutral" | "success" | "warning" | "danger" | "info" | "brand";

/** Pill label. Status tones always carry words, never colour alone. */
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
