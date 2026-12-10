import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase as db } from "../lib/supabase";
import { partnerDayNames } from "../lib/partner-profile";
import { OfferMarketplace } from "./OfferMarketplace";
import {
  ArrowLeft,
  Clock,
  Globe,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import "./partner-directory.css";

function partnerInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words
    .slice(0, 2)
    .map((word) => word[0])
    .join("");
  return (letters || "?").toUpperCase();
}

type Impact = {
  confirmed_redemptions: number;
  verified_settlement_count: number;
  verified_settlement_amounts: Record<string, number | string>;
};
type Profile = {
  business_name: string;
  description: string;
  about: string | null;
  website_url: string | null;
  public_email: string | null;
  public_phone: string | null;
  booking_url: string | null;
  order_url: string | null;
  service_area: string | null;
  business_model: string;
  participation_state: string;
  impact: Impact | null;
  social_links: { platform: string; url: string; label: string | null }[];
  locations: {
    city: string | null;
    state: string | null;
    postal: string | null;
  }[];
  hours: {
    day: number;
    opens: string | null;
    closes: string | null;
    closed: boolean;
  }[];
};

function formatMinor(value: number | string, currency: string) {
  const minor = Number(value);
  if (!Number.isFinite(minor)) return null;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

export function PublicPartnerProfile() {
  const { id } = useParams();
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    if (!db || !id) return;
    db.rpc("public_partner_profile_details", { p_organization_id: id })
      .maybeSingle()
      .then(({ data }) => setProfile(data as Profile | null));
  }, [id]);
  if (!profile)
    return (
      <section className="section shell">
        <h1>Partner not available</h1>
        <p>This profile is not published or no longer available.</p>
        <Link className="btn" to="/directory">
          Back to directory
        </Link>
      </section>
    );

  const verifiedSupport = Object.entries(
    profile.impact?.verified_settlement_amounts || {},
  )
    .map(([currency, amount]) => ({
      currency,
      formatted: formatMinor(amount, currency),
    }))
    .filter((item) => item.formatted);

  return (
    <section className="section shell formPage">
      <Link className="pdBack" to="/directory">
        <ArrowLeft aria-hidden="true" /> All partners
      </Link>
      <header className="pdProfileHead">
        <span className="pdLogo lg" aria-hidden="true">
          {partnerInitials(profile.business_name)}
        </span>
        <div>
          <span className="eyebrow">{profile.participation_state}</span>
          <h1>{profile.business_name}</h1>
          <p className="lead">{profile.description}</p>
        </div>
      </header>
      {profile.about && <p className="pdAbout">{profile.about}</p>}
      <div className="pdProfileGrid">
        <div className="panel pdDetails">
          <p>
            <Store aria-hidden="true" />
            <span>
              <b>How they serve customers:</b>{" "}
              {profile.business_model.replaceAll("_", " ")}
            </span>
          </p>
          {profile.service_area && (
            <p>
              <MapPin aria-hidden="true" />
              <span>
                <b>Service area:</b> {profile.service_area}
              </span>
            </p>
          )}
          <div className="actions">
            {profile.website_url && (
              <a className="btn" href={profile.website_url}>
                <Globe aria-hidden="true" /> Visit website
              </a>
            )}
            {profile.booking_url && (
              <a className="btn quiet" href={profile.booking_url}>
                Book or reserve
              </a>
            )}
            {profile.order_url && (
              <a className="btn quiet" href={profile.order_url}>
                Order online
              </a>
            )}
          </div>
          {profile.public_email && (
            <p>
              <Mail aria-hidden="true" />
              <a href={`mailto:${profile.public_email}`}>Email this business</a>
            </p>
          )}
          {profile.public_phone && (
            <p>
              <Phone aria-hidden="true" />
              <a href={`tel:${profile.public_phone}`}>{profile.public_phone}</a>
            </p>
          )}
          {profile.locations?.length > 0 && (
            <p>
              <MapPin aria-hidden="true" />
              <span>
                <b>Locations:</b>{" "}
                {profile.locations
                  .map((l) =>
                    [l.city, l.state, l.postal].filter(Boolean).join(", "),
                  )
                  .join(" · ")}
              </span>
            </p>
          )}
          {profile.social_links?.length > 0 && (
            <p>
              <Users aria-hidden="true" />
              <span>
                <b>Social:</b>{" "}
                <span className="pdSocial">
                  {profile.social_links.map((s) => (
                    <a key={s.platform} href={s.url}>
                      {s.label || s.platform}
                    </a>
                  ))}
                </span>
              </span>
            </p>
          )}
          {profile.hours?.length > 0 && (
            <p>
              <Clock aria-hidden="true" />
              <span>
                <b>Hours:</b>{" "}
                {[...profile.hours]
                  .sort((a, b) => a.day - b.day)
                  .map((h) =>
                    h.closed
                      ? `${partnerDayNames[h.day]}: closed`
                      : `${partnerDayNames[h.day]}: ${h.opens?.slice(0, 5)}–${h.closes?.slice(0, 5)}`,
                  )
                  .join(" · ")}
              </span>
            </p>
          )}
        </div>
        <div className="panel pdImpact" data-testid="partner-impact-summary">
          <h2>
            <ShieldCheck aria-hidden="true" /> Verified impact
          </h2>
          <p className="pdImpactStat">
            <b>Confirmed ShelterPawtners redemptions:</b>{" "}
            <strong>{profile.impact?.confirmed_redemptions ?? 0}</strong>
          </p>
          {verifiedSupport.length > 0 && (
            <p className="pdImpactStat">
              <b>Verified external shelter support:</b>{" "}
              <strong>
                {verifiedSupport.map((item) => item.formatted).join(" · ")}
              </strong>
            </p>
          )}
          <p className="pdImpactNote">
            Public impact includes non-demo confirmed activity and
            administrator-verified external settlement evidence. Commitments and
            accrued amounts are not counted as settled support.
          </p>
        </div>
      </div>
      <OfferMarketplace organizationId={id} />
      <p className="pdFootnote">
        Participation states describe activity in ShelterPawtners; they do not
        imply licensing, quality approval, or endorsement.
      </p>
    </section>
  );
}
