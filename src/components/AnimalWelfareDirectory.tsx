import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Building2, Heart, Info, Search } from "lucide-react";
import { Badge, Button, Card } from "../design/ui";
import {
  isClaimable,
  isUnclaimedState,
  listingCopy,
  loadWelfareListings,
  welfareFilterFromParam,
  welfareKindLabel,
  welfareKindPlural,
  type DirectoryListingRow,
  type WelfareFilter,
  type WelfareKind,
} from "../lib/directory-listings";
import { isHttpUrl } from "../lib/partner-profile";
import { supabase } from "../lib/supabase";
import { directoryListingPath } from "./DirectoryListingDetail";
import { BusinessLogo } from "./marketplace/BusinessIdentity";
import "./partner-directory.css";
import "./animal-welfare-directory.css";

type Row = DirectoryListingRow & { kind: WelfareKind };

const kindIcon = { shelter: Building2, rescue: Heart } as const;

export function WelfareListingCard({ listing }: { listing: Row }) {
  const KindIcon = kindIcon[listing.kind];
  const place = [listing.city, listing.state_province]
    .filter(Boolean)
    .join(", ");
  const unclaimed = isUnclaimedState(listing.listing_status);
  const claimed = listing.listing_status === "claimed";
  return (
    <Card
      as="li"
      interactive
      className="dirTile dirWelfare"
      data-kind={listing.kind}
    >
      <BusinessLogo name={listing.display_name} />
      <div className="dirTileBody">
        <div className="dirChips">
          <Badge icon={<KindIcon aria-hidden="true" />}>
            {welfareKindLabel[listing.kind]}
          </Badge>
          {unclaimed && (
            <Badge icon={<Info aria-hidden="true" />}>
              {listingCopy.sourceBadge}
            </Badge>
          )}
          {claimed && !listing.is_participating && (
            <Badge>{listingCopy.claimedBadge}</Badge>
          )}
          {claimed && listing.is_participating && (
            <Badge tone="brand">{listingCopy.participatingBadge}</Badge>
          )}
        </div>
        <h2>
          <Link
            className="dirStretch"
            to={directoryListingPath(listing.listing_id)}
          >
            {listing.display_name}
          </Link>
        </h2>
        {place && <p className="dirMeta">{place}</p>}
        <div className="dirWelfareActions">
          {listing.website_url && isHttpUrl(listing.website_url) && (
            <a
              className="dirWelfareLink"
              href={listing.website_url}
              rel="noopener"
            >
              Visit website
              <span className="srOnly"> for {listing.display_name}</span>
            </a>
          )}
          {isClaimable(listing.listing_status) && (
            <Button
              size="sm"
              variant="secondary"
              className="dirWelfareClaim"
              to={directoryListingPath(listing.listing_id, true)}
              aria-label={`${listingCopy.claimLabel} for ${listing.display_name}`}
            >
              {listingCopy.claimLabel}
            </Button>
          )}
          {listing.listing_status === "claim_pending" && (
            <p className="dirMeta">{listingCopy.claimPending}</p>
          )}
        </div>
      </div>
    </Card>
  );
}

function countLabel(count: number, filter: WelfareFilter) {
  if (filter === "shelter") return count === 1 ? "shelter" : "shelters";
  if (filter === "rescue") return count === 1 ? "rescue" : "rescues";
  return count === 1 ? "shelter or rescue" : "shelters and rescues";
}

/** Shelters and rescues as one category with a type filter. Shared by
 * `/shelters` and `/directory?category=shelters-rescues`. */
export function AnimalWelfareDirectory() {
  const [params, setParams] = useSearchParams();
  const filter = welfareFilterFromParam(params.get("kind"));
  const q = params.get("q") ?? "";
  const city = params.get("city") ?? "";
  const [result, setResult] =
    useState<Awaited<ReturnType<typeof loadWelfareListings>>>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void loadWelfareListings({ q, city }).then((next) => {
        if (active) setResult(next);
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [q, city, attempt]);

  const setParam = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== "all") next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };

  const rows = result && !result.failed ? result.rows : [];
  const counts = {
    all: rows.length,
    shelter: rows.filter((row) => row.kind === "shelter").length,
    rescue: rows.filter((row) => row.kind === "rescue").length,
  };
  const visible =
    filter === "all" ? rows : rows.filter((row) => row.kind === filter);
  const searching = Boolean(q.trim() || city.trim());

  return (
    <div className="dirWelfareView">
      <div className="dirToolbar">
        <label className="dirSearch">
          <Search aria-hidden="true" />
          <span className="srOnly">Search by name</span>
          <input
            type="search"
            value={q}
            placeholder="Search by name"
            onChange={(event) => setParam("q", event.target.value)}
          />
        </label>
        <label className="dirSearch dirCity">
          <span className="srOnly">City</span>
          <input
            type="search"
            value={city}
            placeholder="City, for example Royal Oak"
            autoComplete="address-level2"
            onChange={(event) => setParam("city", event.target.value)}
          />
        </label>
      </div>
      <div
        className="dirViews dirKinds"
        role="group"
        aria-label="Organization type"
      >
        {(["all", "shelter", "rescue"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setParam("kind", value)}
          >
            {value === "all" ? "All" : welfareKindPlural[value]}
            {result && !result.failed && (
              <span className="dirKindCount"> ({counts[value]})</span>
            )}
          </button>
        ))}
      </div>

      {!supabase ? (
        <p role="status">Shelters and rescues are currently unavailable.</p>
      ) : !result ? (
        <p className="dirCount" role="status">
          Loading shelters and rescues…
        </p>
      ) : result.failed ? (
        <div className="panel" role="alert">
          <p>Shelters and rescues could not load. Check your connection.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setResult(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <p className="dirCount" role="status">
            {visible.length} {countLabel(visible.length, filter)}
            {result.truncated
              ? ". Narrow your search to see more specific results."
              : ""}
          </p>
          {visible.length === 0 ? (
            <div className="panel">
              <p>
                {searching || filter !== "all"
                  ? "No shelters or rescues match that search yet."
                  : "No shelters or rescues are listed yet. Check back soon."}
              </p>
              <p>
                Know one we are missing? <Link to="/support">Tell us</Link>
              </p>
            </div>
          ) : (
            <ul className="dirTiles">
              {visible.map((listing) => (
                <WelfareListingCard
                  key={listing.listing_id}
                  listing={listing}
                />
              ))}
            </ul>
          )}
          <p className="dirWelfareNote">
            {listingCopy.notice} Organizations can claim their page at any time,
            free of charge.
          </p>
        </>
      )}
    </div>
  );
}
