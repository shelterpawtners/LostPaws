import type { SVGProps } from "react";

export type IllustrationProps = {
  className?: string;
  title?: string;
};

/** Labelled image when a title is given, otherwise hidden decoration. */
export function illustrationA11y(title?: string): SVGProps<SVGSVGElement> {
  return title ? { role: "img" } : { "aria-hidden": true, focusable: "false" };
}
