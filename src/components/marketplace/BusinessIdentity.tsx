import { useState } from "react";
import { Link } from "react-router-dom";
import { businessLogoUrl } from "../../lib/business-logo";
import "./business-identity.css";

/** Up to two initials from a business name, for the logo fallback tile. */
export function businessInitials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const letters = words.slice(0, 2).map((word) => word[0]!.toUpperCase());
  return letters.join("") || "?";
}

function BusinessLogo({ name, url }: { name: string; url: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="spBizTile" aria-hidden="true">
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        businessInitials(name)
      )}
    </span>
  );
}

/** The logo is decorative because the business name is printed beside it. */
export function BusinessIdentity({
  name,
  logoPath,
  organizationId,
  detail,
  size = "md",
  as: Heading,
}: {
  name: string;
  logoPath?: string | null;
  /** Links the name to the public business profile when present. */
  organizationId?: string;
  detail?: string | null;
  size?: "md" | "lg";
  /** Render the name as this heading element (the partner page h1). */
  as?: "h1";
}) {
  const logoUrl = businessLogoUrl(logoPath);
  const label = organizationId ? (
    <Link className="spBizName" to={`/partners/${organizationId}`}>
      {name}
    </Link>
  ) : (
    <span className="spBizName">{name}</span>
  );
  return (
    <div className={`spBiz spBiz--${size}`}>
      <BusinessLogo key={logoUrl} name={name} url={logoUrl} />
      <div className="spBizText">
        {Heading ? <Heading className="spBizHeading">{label}</Heading> : label}
        {detail && <span className="spBizDetail">{detail}</span>}
      </div>
    </div>
  );
}
