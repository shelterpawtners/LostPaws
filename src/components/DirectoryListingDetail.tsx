import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Database } from "../../supabase/types/database";
import { Badge, Button, PageHeader } from "../design/ui";
import {
  listingCopy,
  welfareKindFromCode,
  welfareKindLabel,
} from "../lib/directory-listings";
import { isHttpUrl } from "../lib/partner-profile";
import { loadPublicPage, type PageContent } from "../lib/shelter-page";
import { supabase } from "../lib/supabase";
import { DirectoryListingClaim } from "./DirectoryListingClaim";
import { DirectoryListingProfile } from "./DirectoryListingProfile";
import { NotFoundPage } from "./NotFoundPage";
import { ShelterPageEditor } from "./ShelterPageEditor";
import { directionsUrl, ShelterPageView } from "./ShelterPageView";
import "./directory-listings.css";

type Listing =
  Database["public"]["Functions"]["public_directory_listing"]["Returns"][number];

const listingIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const checkedDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export function directoryListingPath(listingId: string, claim = false) {
  const params = new URLSearchParams({
    browse: "listings",
    listing: listingId,
  });
  if (claim) params.set("claim", listingId);
  return `/directory?${params}`;
}

export function DirectoryListingDetail({ listingId }: { listingId: string }) {
  const [result, setResult] = useState<Listing | "error" | null>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const client = supabase;
    if (!client || !listingIdPattern.test(listingId)) return;
    let current = true;
    void (async () => {
      try {
        const { data, error } = await client.rpc("public_directory_listing", {
          p_listing_id: listingId,
        });
        if (error) throw error;
        if (current) setResult(data?.[0] ?? null);
      } catch {
        if (current) setResult("error");
      }
    })();
    return () => {
      current = false;
    };
  }, [listingId, attempt]);

  if (!listingIdPattern.test(listingId) || result === null)
    return <NotFoundPage />;
  if (result && result !== "error") return <ListingContent listing={result} />;

  return (
    <section className="section shell dirPage">
      <PageHeader title="Directory listing" />
      {!supabase || result === "error" ? (
        <>
          <p role="status">This listing could not load.</p>
          {supabase && (
            <Button
              variant="secondary"
              onClick={() => {
                setResult(undefined);
                setAttempt((value) => value + 1);
              }}
            >
              Retry
            </Button>
          )}
        </>
      ) : (
        <p role="status">Loading listing…</p>
      )}
    </section>
  );
}

function ListingContent({ listing }: { listing: Listing }) {
  const [params] = useSearchParams();
  const [userId, setUserId] = useState<string | null>();
  const [managerId, setManagerId] = useState<string>();
  const claimOpen = params.get("claim") === listing.listing_id;
  const unclaimed = listing.listing_status === "unclaimed";
  const pending = listing.listing_status === "claim_pending";
  const participating =
    listing.listing_status === "claimed" && listing.is_participating;
  const showClaim = claimOpen && (unclaimed || (pending && Boolean(userId)));
  const title = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState<{
    content: PageContent;
    publishedAt: string;
  } | null>(null);
  const claimed = listing.listing_status === "claimed";
  const reviewing = params.get("review") === "1";
  const kind = welfareKindFromCode(listing.organization_type_code);

  useEffect(() => {
    if (!claimed || reviewing) return;
    let current = true;
    // Without a published page the listing shows its directory facts.
    void loadPublicPage(listing.listing_id)
      .then((result) => {
        if (current) setPage(result);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [claimed, reviewing, listing.listing_id]);

  useEffect(() => {
    if (!showClaim) title.current?.focus();
  }, [showClaim]);

  useEffect(() => {
    const auth = supabase?.auth;
    if (!auth) return;
    const {
      data: { subscription },
    } = auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId || !listing.organization_id) return;
    let current = true;
    void (async () => {
      try {
        const { data } = await client
          .from("organization_memberships")
          .select("role")
          .eq("organization_id", listing.organization_id)
          .eq("user_id", userId)
          .eq("status", "active")
          .in("role", ["owner", "administrator", "publisher"])
          .limit(1);
        if (current && data?.length) setManagerId(userId);
      } catch {
        // Management requires confirmed access.
      }
    })();
    return () => {
      current = false;
    };
  }, [userId, listing.organization_id]);

  const place = [
    listing.city,
    [listing.state_province, listing.postal_code].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");

  const manages = Boolean(userId) && managerId === userId;
  const path = directoryListingPath(listing.listing_id);
  const back = (
    <Link className="dirListingNavigation" to="/directory?browse=listings">
      Back to directory listings
    </Link>
  );
  const manage = manages && (
    <div className="dirListingActions">
      {kind && <Button to={`${path}&review=1`}>Edit your shelter page</Button>}
      <Button
        to={`/business?${new URLSearchParams({ organization: listing.organization_id })}`}
        variant="secondary"
      >
        Manage this page
      </Button>
    </div>
  );

  if (claimed && reviewing && manages && kind)
    return (
      <section className="section shell dirPage">
        {back}
        <ShelterPageEditor listing={listing} returnPath={path} />
      </section>
    );

  if (claimed && page)
    return (
      <section className="section shell dirPage">
        {back}
        {manage}
        <ShelterPageView listing={listing} {...page} />
        <p>
          {listingCopy.removal} <Link to="/support">Contact us</Link>
        </p>
      </section>
    );

  return (
    <section className="section shell dirPage dirListingDetail">
      {back}
      <h1 ref={title} tabIndex={-1} className="sp-page-header__title">
        {listing.display_name}
      </h1>
      {participating ? (
        <Badge>Participating business</Badge>
      ) : (
        <>
          {(unclaimed || pending) && <Badge>{listingCopy.sourceBadge}</Badge>}
          <p>
            {listingCopy.notice}
            {unclaimed && ` ${listingCopy.notClaimed}`}
          </p>
        </>
      )}
      {pending && <p>A claim on this page is being reviewed.</p>}
      <div className="dirListingActions">
        <Button variant="secondary" href={directionsUrl(listing)}>
          Get directions
        </Button>
        {listing.public_phone && (
          <Button variant="secondary" href={`tel:${listing.public_phone}`}>
            Call
          </Button>
        )}
      </div>
      {unclaimed && (
        <p>
          <strong>Pets, needs and news: not shared yet.</strong> Only the
          organization publishes these here.
        </p>
      )}
      <dl>
        {kind && (
          <>
            <dt>Type</dt>
            <dd>{welfareKindLabel[kind]}</dd>
          </>
        )}
        {listing.category && (
          <>
            <dt>Category</dt>
            <dd>{listing.category}</dd>
          </>
        )}
        {(listing.street_address_1 || place) && (
          <>
            <dt>Address</dt>
            <dd>
              {listing.street_address_1}
              {listing.street_address_1 && place && <br />}
              {place}
            </dd>
          </>
        )}
        {listing.website_url && isHttpUrl(listing.website_url) && (
          <>
            <dt>Website</dt>
            <dd>
              <a href={listing.website_url}>Visit the organization's website</a>
            </dd>
          </>
        )}
        {listing.public_phone && (
          <>
            <dt>Phone</dt>
            <dd>{listing.public_phone}</dd>
          </>
        )}
        {listing.public_email && (
          <>
            <dt>Email</dt>
            <dd>{listing.public_email}</dd>
          </>
        )}
      </dl>
      {((listing.source_reference && isHttpUrl(listing.source_reference)) ||
        listing.source_observed_at) && (
        <p>
          {listing.source_reference && isHttpUrl(listing.source_reference) && (
            <a href={listing.source_reference}>Source information</a>
          )}
          {listing.source_observed_at && (
            <>
              {listing.source_reference ? " · Checked " : "Checked "}
              <time dateTime={listing.source_observed_at}>
                {checkedDate.format(new Date(listing.source_observed_at))}
              </time>
            </>
          )}
        </p>
      )}
      <DirectoryListingProfile listingId={listing.listing_id} />
      {unclaimed && !showClaim && (
        <Button to={directoryListingPath(listing.listing_id, true)}>
          Is this your organization? Claim this page
        </Button>
      )}
      {manage}
      {showClaim && (
        <DirectoryListingClaim
          key={userId ?? "anonymous"}
          listing={listing}
          userId={userId}
          returnPath={directoryListingPath(listing.listing_id, true)}
          existingClaimOnly={pending}
          shelterClaim={["shelter", "rescue"].includes(
            listing.organization_type_code,
          )}
        />
      )}
      <p>
        {listingCopy.removal} <Link to="/support">Contact us</Link>
      </p>
    </section>
  );
}
