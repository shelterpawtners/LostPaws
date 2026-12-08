import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
} from "react";
import { Check, X } from "lucide-react";
import { Link } from "react-router-dom";

/**
 * Layout variants: `primary` (one per view), `secondary`, `ghost`.
 * Semantic variants carry the R4 button meaning (#403): `save` green with ✓,
 * `cancel` red tint with ✕, `publish` gradient for high-impact commits only,
 * `neutral` (R4's name for `secondary`). See DESIGN.md "Primitives contract".
 */
export type ButtonVariant =
  "primary" | "secondary" | "ghost" | "save" | "cancel" | "publish" | "neutral";
type Variant = ButtonVariant;
type Size = "md" | "sm";

type Common = {
  variant?: Variant;
  size?: Size;
  block?: boolean;
  className?: string;
  children: ReactNode;
};

type AsButton = Common &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> & {
    to?: undefined;
    href?: undefined;
  };
type AsLink = Common &
  Omit<
    AnchorHTMLAttributes<HTMLAnchorElement>,
    "className" | "children" | "href"
  > & {
    to: string;
    href?: undefined;
  };
type AsAnchor = Common &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className" | "children"> & {
    href: string;
    to?: undefined;
  };

export type ButtonProps = AsButton | AsLink | AsAnchor;

export function buttonClass({
  variant = "primary",
  size = "md",
  block,
  className,
}: Pick<Common, "variant" | "size" | "block" | "className">) {
  return [
    "sp-btn",
    `sp-btn--${variant === "neutral" ? "secondary" : variant}`,
    size === "sm" && "sp-btn--sm",
    block && "sp-btn--block",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

/** The ✓ and ✕ that make save and cancel recognisable without colour. */
function VariantIcon({ variant }: { variant?: Variant }) {
  if (variant === "save") return <Check aria-hidden="true" />;
  if (variant === "cancel") return <X aria-hidden="true" />;
  return null;
}

/** Pill button. Renders a router Link with `to`, an anchor with `href`, otherwise a button. */
export function Button(props: ButtonProps) {
  const { variant, size, block, className, children: label, ...rest } = props;
  const cls = buttonClass({ variant, size, block, className });
  const children = (
    <>
      <VariantIcon variant={variant} />
      {label}
    </>
  );
  if (rest.to !== undefined) {
    const { to, ...anchor } = rest as Omit<AsLink, keyof Common>;
    return (
      <Link className={cls} to={to} {...anchor}>
        {children}
      </Link>
    );
  }
  if (rest.href !== undefined) {
    return (
      <a className={cls} {...(rest as Omit<AsAnchor, keyof Common>)}>
        {children}
      </a>
    );
  }
  const { type = "button", ...button } = rest as Omit<AsButton, keyof Common>;
  return (
    <button className={cls} type={type} {...button}>
      {children}
    </button>
  );
}
