// Spot icons drawn in the same hand as the plates: 24px grid, 1.75 stroke.
import { illustrationA11y, type IllustrationProps } from "./illustrationA11y";

/** Pet food bowl, wider at the base, with a heap of kibble. */
export function SpotBowl({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <path d="M6.5 12c.3-1.6 1.6-2.6 3-2.4.6-1.4 2.2-2.2 3.8-1.6 1.2.4 2 1.4 2.1 2.6 1 .2 1.8.8 2.1 1.4" />
      <path d="M3.5 12.5h17" />
      <path d="m5 12.5-1.3 5.8A1.4 1.4 0 0 0 5.1 20h13.8a1.4 1.4 0 0 0 1.4-1.7L19 12.5" />
    </svg>
  );
}

/** Leash with a looped handle and a snap clip. */
export function SpotLeash({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <path d="M8 11.6C5 9.8 3.6 7.4 4.1 5.3 4.6 3.2 6.8 2.6 8.2 3.6c1.5 1.1 1.3 4-.2 8Z" />
      <path d="M6.6 12.8h3" />
      <path d="M8.1 13c.2 3.2 2.3 5 5.6 4.9" />
      <circle cx="15.2" cy="17.9" r="1.3" />
      <rect
        x="-1.6"
        y="-3"
        width="3.2"
        height="6"
        rx="1.6"
        transform="translate(19.2 18) rotate(-90)"
      />
    </svg>
  );
}

/** Bone-shaped pet ID tag hanging from a split ring. */
export function SpotTag({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <circle cx="12" cy="9.2" r="2.6" />
      <path d="M7.53 13.4h8.94a2.6 2.6 0 1 1 3.92 1.6 2.6 2.6 0 1 1-3.92 1.6H7.53a2.6 2.6 0 1 1-3.92-1.6 2.6 2.6 0 1 1 3.92-1.6Z" />
    </svg>
  );
}

/** Logo-style house outline with a small heart inside. */
export function SpotHouseHeart({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <path d="m3 11.2 9-7.7 9 7.7" />
      <path d="M5.8 8.8V4.5h2.6v2.1" />
      <path d="M5.5 10.6v7.4a2.5 2.5 0 0 0 2.5 2.5h1.8M18.5 10.6v7.4a2.5 2.5 0 0 1-2.5 2.5h-1.8" />
      <path d="M12 17.4c-2.6-1.7-3.9-3.1-3.9-4.6a1.9 1.9 0 0 1 3.9-.7 1.9 1.9 0 0 1 3.9.7c0 1.5-1.3 2.9-3.9 4.6Z" />
    </svg>
  );
}

/** Single paw print: one pad and four toes. */
export function SpotPaw({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <path d="M12 12.2c-3 0-5.4 3-5.4 5.1 0 1.5 1.1 2.4 2.5 2.4 1.1 0 1.7-.5 2.9-.5s1.8.5 2.9.5c1.4 0 2.5-.9 2.5-2.4 0-2.1-2.4-5.1-5.4-5.1Z" />
      <ellipse
        cx="4.9"
        cy="10.6"
        rx="1.6"
        ry="2.1"
        transform="rotate(-24 4.9 10.6)"
      />
      <ellipse
        cx="9.2"
        cy="5.9"
        rx="1.8"
        ry="2.4"
        transform="rotate(-8 9.2 5.9)"
      />
      <ellipse
        cx="14.8"
        cy="5.9"
        rx="1.8"
        ry="2.4"
        transform="rotate(8 14.8 5.9)"
      />
      <ellipse
        cx="19.1"
        cy="10.6"
        rx="1.6"
        ry="2.1"
        transform="rotate(24 19.1 10.6)"
      />
    </svg>
  );
}
