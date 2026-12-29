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

export function BusinessLogo({
  name,
  logoPath,
}: {
  name: string;
  logoPath?: string | null;
}) {
  return (
    <span className="spBizTile" aria-hidden="true">
      <BusinessLogoMark name={name} logoPath={logoPath} />
    </span>
  );
}

/** The containing tile hides this mark from assistive technology. */
export function BusinessLogoMark({
  name,
  logoPath,
}: {
  name: string;
  logoPath?: string | null;
}) {
  const url = businessLogoUrl(logoPath);
  return <BusinessLogoImage key={url} name={name} url={url} />;
}

function BusinessLogoImage({ name, url }: { name: string; url: string }) {
  const [failed, setFailed] = useState(false);
  return url && !failed ? (
    <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} />
  ) : (
    businessInitials(name)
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
  showLogo = true,
}: {
  name: string;
  logoPath?: string | null;
  /** Links the name to the public business profile when present. */
  organizationId?: string;
  detail?: string | null;
  size?: "md" | "lg";
  /** Render the name as this heading element (the partner page h1). */
  as?: "h1";
  /** Off where the offer picture above already carries the logo. */
  showLogo?: boolean;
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
      {showLogo && <BusinessLogo name={name} logoPath={logoPath} />}
      <div className="spBizText">
        {Heading ? <Heading className="spBizHeading">{label}</Heading> : label}
        {detail && <span className="spBizDetail">{detail}</span>}
      </div>
    </div>
  );
}
