import { Check, X } from "lucide-react";
import type { ComponentProps } from "react";

type ActionVariant = "neutral" | "cancel" | "save" | "publish";

export function ActionButton({
  variant = "neutral",
  className = "btn",
  type = "button",
  children,
  ...props
}: ComponentProps<"button"> & { variant?: ActionVariant }) {
  const Icon = variant === "cancel" ? X : variant === "save" ? Check : null;
  return (
    <button
      {...props}
      type={type}
      className={`actionButton ${className}`}
      data-action-variant={variant}
    >
      {Icon && <Icon className="actionButtonIcon" aria-hidden="true" />}
      {children}
    </button>
  );
}
