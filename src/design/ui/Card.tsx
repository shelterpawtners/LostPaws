import type { HTMLAttributes, ReactNode } from "react";

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "div" | "article" | "section" | "aside" | "li";
  interactive?: boolean;
  flush?: boolean;
  children: ReactNode;
};

/** Paper surface with a hairline border. Never nest cards. */
export function Card({
  as: Tag = "div",
  interactive,
  flush,
  className,
  children,
  ...rest
}: CardProps) {
  const cls = [
    "sp-card",
    interactive && "sp-card--interactive",
    flush && "sp-card--flush",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Tag className={cls} {...rest}>
      {children}
    </Tag>
  );
}
