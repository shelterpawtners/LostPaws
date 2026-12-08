import { Link } from "react-router-dom";

/** Up to two initials from a business name, for the logo fallback tile. */
export function businessInitials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const letters = words.slice(0, 2).map((word) => word[0]!.toUpperCase());
  return letters.join("") || "?";
}

/**
 * The business leads on offer and business pages. No public logo field
 * exists yet, so the tile shows initials; it is decorative because the name
 * is always printed beside it.
 */
export function BusinessIdentity({
  name,
  organizationId,
  detail,
  size = "md",
  as: Heading,
}: {
  name: string;
  /** Links the name to the public business profile when present. */
  organizationId?: string;
  detail?: string | null;
  size?: "md" | "lg";
  /** Render the name as this heading element (the partner page h1). */
  as?: "h1";
}) {
  const label = organizationId ? (
    <Link className="spBizName" to={`/partners/${organizationId}`}>
      {name}
    </Link>
  ) : (
    <span className="spBizName">{name}</span>
  );
  return (
    <div className={`spBiz spBiz--${size}`}>
      <span className="spBizTile" aria-hidden="true">
        {businessInitials(name)}
      </span>
      <div className="spBizText">
        {Heading ? <Heading className="spBizHeading">{label}</Heading> : label}
        {detail && <span className="spBizDetail">{detail}</span>}
      </div>
    </div>
  );
}
