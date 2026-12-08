import type { ComponentProps, ReactNode } from "react";
import { Button } from "../design/ui/Button";

type ActionVariant = "neutral" | "cancel" | "save" | "publish";

/**
 * RETIRING (R5, #442). Use `Button` from `src/design/ui` with
 * `variant="save" | "cancel" | "publish" | "neutral"` instead.
 *
 * This adapter only keeps R4 call sites working while Codex migrates them
 * (X1–X3): it keeps R4's `neutral` default and the `data-action-variant`
 * hook that older specs read. Delete this file when nothing imports it.
 */
export function ActionButton({
  variant = "neutral",
  ...props
}: Omit<ComponentProps<"button">, "ref" | "children" | "className"> & {
  variant?: ActionVariant;
  className?: string;
  children: ReactNode;
}) {
  return <Button variant={variant} data-action-variant={variant} {...props} />;
}
