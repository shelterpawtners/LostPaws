import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase as db } from "../lib/supabase";
import { partnerDayNames } from "../lib/partner-profile";
import { OfferMarketplace } from "./OfferMarketplace";
import { ShopAddressList } from "./ShopAddress";
import { BusinessIdentity } from "./marketplace/BusinessIdentity";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  PoweredBy,
} from "../design/ui";

type Impact = {
  confirmed_redemptions: number;
  verified_settlement_count: number;
  verified_settlement_amounts: Record<string, number | string>;
};
type Profile = {
  business_name: string;
  logo_path: string | null;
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
    /** Only once the business confirmed it. */
    street?: string | null;
    street2?: string | null;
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
  const [loadedId, setLoadedId] = useState<string | null>(null);
  useEffect(() => {
    if (!db || !id) return;
    db.rpc("public_partner_profile_details", { p_organization_id: id })
      .maybeSingle()
      .then(({ data }) => {
        setProfile(data as Profile | null);
        setLoadedId(id);
      });
  }, [id]);
  if (db && id && loadedId !== id)
    return (
      <div className="spPartner sp-container">
        <LoadingSpinner label="Loading business profile" visibleLabel center />
      </div>
    );
  if (!profile)
    return (
      <div className="spPartner sp-container">
        <EmptyState
          headingLevel={1}
          title="Partner not available"
          action={
            <Button to="/directory" variant="secondary">
              Back to directory
            </Button>
          }
        >
          This profile is not published or no longer available.
        </EmptyState>
      </div>
    );

  const verifiedSupport = Object.entries(
    profile.impact?.verified_settlement_amounts || {},
  )
    .map(([currency, amount]) => ({
      currency,
      formatted: formatMinor(amount, currency),
    }))
    .filter((item) => item.formatted);
  const locations = profile.locations ?? [];
  const addresses = locations.flatMap(
    ({ street, street2, city, state, postal }) =>
      street && city && state && postal
        ? [{ street, street2: street2 ?? null, city, state, postal }]
        : [],
  );
  const areas = locations
    .filter(({ street }) => !street)
    .map((l) => [l.city, l.state, l.postal].filter(Boolean).join(", "))
    .filter(Boolean);
  const socialLinks = profile.social_links ?? [];
  const hours = [...(profile.hours ?? [])].sort((a, b) => a.day - b.day);

  return (
    <div className="spPartner sp-container">
      <div className="spPartnerHead">
        <BusinessIdentity
          name={profile.business_name}
          logoPath={profile.logo_path}
          size="lg"
          as="h1"
        />
        <Badge tone="brand">{profile.participation_state}</Badge>
        <p className="spPartnerLead">{profile.description}</p>
        {profile.about && <p className="spPartnerAbout">{profile.about}</p>}
        {(profile.website_url || profile.booking_url || profile.order_url) && (
          <div className="spPartnerActions">
            {profile.website_url && (
              <Button href={profile.website_url}>Visit website</Button>
            )}
            {profile.booking_url && (
              <Button href={profile.booking_url} variant="secondary">
                Book or reserve
              </Button>
            )}
            {profile.order_url && (
              <Button href={profile.order_url} variant="secondary">
                Order online
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="spPartnerGrid">
        <Card as="section" aria-labelledby="partner-facts-title">
          <h2 id="partner-facts-title" className="spCardTitle">
            About this business
          </h2>
          <dl className="spFacts">
            <div>
              <dt>How they serve customers</dt>
              <dd>{profile.business_model.replaceAll("_", " ")}</dd>
            </div>
            {profile.service_area && (
              <div>
                <dt>Service area</dt>
                <dd>{profile.service_area}</dd>
              </div>
            )}
            {addresses.length > 0 && (
              <div>
                <dt>{addresses.length > 1 ? "Addresses" : "Address"}</dt>
                <dd>
                  <ShopAddressList
                    name={profile.business_name}
                    addresses={addresses}
                  />
                </dd>
              </div>
            )}
            {areas.length > 0 && (
              <div>
                <dt>Locations</dt>
                <dd>{areas.join(" · ")}</dd>
              </div>
            )}
            {hours.length > 0 && (
              <div>
                <dt>Hours</dt>
                <dd>
                  {hours
                    .map((h) =>
                      h.closed
                        ? `${partnerDayNames[h.day]}: closed`
                        : `${partnerDayNames[h.day]}: ${h.opens?.slice(0, 5)}–${h.closes?.slice(0, 5)}`,
                    )
                    .join(" · ")}
                </dd>
              </div>
            )}
            {(profile.public_email || profile.public_phone) && (
              <div>
                <dt>Contact</dt>
                <dd className="spFactLinks">
                  {profile.public_email && (
                    <a href={`mailto:${profile.public_email}`}>
                      Email this business
                    </a>
                  )}
                  {profile.public_phone && (
                    <a href={`tel:${profile.public_phone}`}>
                      {profile.public_phone}
                    </a>
                  )}
                </dd>
              </div>
            )}
            {socialLinks.length > 0 && (
              <div>
                <dt>Social</dt>
                <dd className="spFactLinks">
                  {socialLinks.map((s) => (
                    <a key={s.platform} href={s.url}>
                      {s.label || s.platform}
                    </a>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </Card>
        <Card
          as="section"
          aria-labelledby="partner-impact-title"
          data-testid="partner-impact-summary"
        >
          <h2 id="partner-impact-title" className="spCardTitle">
            Verified impact
          </h2>
          <dl className="spFacts">
            <div>
              <dt>Confirmed ShelterPawtners redemptions</dt>
              <dd className="spFactNumber">
                {profile.impact?.confirmed_redemptions ?? 0}
              </dd>
            </div>
            {verifiedSupport.length > 0 && (
              <div>
                <dt>Verified external shelter support</dt>
                <dd>
                  {verifiedSupport.map((item) => item.formatted).join(" · ")}
                </dd>
              </div>
            )}
          </dl>
          <p className="spCardNote">
            Public impact includes non-demo confirmed activity and
            administrator-verified external settlement evidence. Commitments and
            accrued amounts are not counted as settled support.
          </p>
        </Card>
      </div>

      <OfferMarketplace organizationId={id} />

      <div className="spPartnerFoot">
        <p>
          Participation states describe activity in ShelterPawtners; they do not
          imply licensing, quality approval, or endorsement.
        </p>
        <PoweredBy />
      </div>
    </div>
  );
}
