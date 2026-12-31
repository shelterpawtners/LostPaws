import { isPhone } from "../../lib/use-phone";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Database } from "../../../supabase/types/database";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  MapPin,
  Tag,
} from "lucide-react";
import { guardianJoinPath } from "../../lib/sign-in-return";
import { isSafeHttpsUrl } from "../../lib/offer-media";
import { marketSideNames } from "../../lib/business-catalog";
import { applicabilityNames } from "../../lib/structured-offer";
import { benefitDescription } from "../../lib/offer-benefits";
import {
  publicStructuredOfferPath,
  structuredScopeLabel,
  type PublicStructuredOffer,
} from "../../lib/marketplace-offers";
import {
  structuredClaimError,
  type ClaimStructuredArgs,
  type StructuredClaim,
} from "../../lib/structured-claim";
import { remainingLabel } from "../../lib/offer-claim-limits";
import { supabase } from "../../lib/supabase";
import { OfferClaimLimits } from "../OfferClaimLimits";
import { GuardianPrices } from "../OfferPrices";
import { useOfferPrices, type OfferPrice } from "../../lib/offer-price";
import { FormStatus } from "../FormStatus";
import { PledgeShelterChoice } from "../giving/PledgeShelterChoice";
import { OfferCode } from "../OfferCode";
import { ShopAddressList } from "../ShopAddress";
import {
  isInStore,
  useOfferAddresses,
  type PublicShopAddress,
} from "../../lib/shop-address";
import { StatusChip, StickyAction } from "./MarketplacePrimitives";
import { BusinessIdentity } from "./BusinessIdentity";
import { OfferMedia } from "./OfferMedia";
import { GivesBackBadge, OfferGiveBack } from "../giving/OfferGiveBack";
import { Button, PoweredBy } from "../../design/ui";
import { usePublishedPartnerIds } from "../../lib/partner-directory";

const certifiedOnly = "Certified shelter pets only";
const notReserved =
  "A claim does not reserve one. The first customers to use their code get the offer.";

/** The business name opens its public profile when one is published. */
function OfferProvider({
  offer,
  linked = true,
}: {
  offer: PublicStructuredOffer;
  linked?: boolean;
}) {
  const published = usePublishedPartnerIds();
  const id = offer.organization_id;
  return (
    <div className="marketProvider">
      <BusinessIdentity
        name={offer.business_name}
        logoPath={offer.business_logo_path}
        organizationId={linked && id && published?.has(id) ? id : undefined}
        showLogo={false}
      />
    </div>
  );
}

function StructuredOfferFacts({ offer }: { offer: PublicStructuredOffer }) {
  const scope = structuredScopeLabel(offer);
  const remaining = remainingLabel(offer);
  const date = (value: string) =>
    new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
  return (
    <>
      {scope && <p className="marketSecondary">Applies to {scope}</p>}
      {offer.event_id && offer.event_title && (
        <p className="marketSecondary">
          Event:{" "}
          <Link to={`/events/${offer.event_id}`}>{offer.event_title}</Link>
        </p>
      )}
      <div className="marketFacts">
        {offer.starts_at && (
          <span>
            <CalendarDays aria-hidden="true" />
            Starts{" "}
            <time dateTime={offer.starts_at}>{date(offer.starts_at)}</time>
          </span>
        )}
        <span className="marketFactEnds">
          <CalendarClock aria-hidden="true" />
          {offer.ends_at ? (
            <>
              Ends <time dateTime={offer.ends_at}>{date(offer.ends_at)}</time>
            </>
          ) : (
            "No expiration"
          )}
        </span>
        {remaining && (
          <span>
            <Tag aria-hidden="true" />
            {remaining}
          </span>
        )}
      </div>
    </>
  );
}

function StructuredBenefits({ offer }: { offer: PublicStructuredOffer }) {
  const exclusive = offer.reward_form === "certified_only";
  return (
    <dl className="marketBenefitTiers">
      {!exclusive && (
        <div>
          <dt>Standard benefit</dt>
          <dd>
            {benefitDescription(offer.standard_benefit) || "Value unavailable"}
          </dd>
        </div>
      )}
      <div className="marketBenefitTierCertified">
        <dt>{exclusive ? certifiedOnly : "Certified shelter pet benefit"}</dt>
        <dd>
          {benefitDescription(offer.certified_benefit) || "Value unavailable"}
        </dd>
        <dd className="marketBenefitQualify">
          <Link to="/sheltercard">How to qualify</Link>
        </dd>
      </div>
    </dl>
  );
}

export function MarketplaceOfferCard({
  offer,
  linkProvider = true,
  givesBack = false,
  place,
  price,
}: {
  offer: PublicStructuredOffer;
  price?: OfferPrice;
  linkProvider?: boolean;
  /** The offer has an active shelter donation pledge (issue 583). */
  givesBack?: boolean;
  /** The shop's city, for an in-store offer. */
  place?: string;
}) {
  const path = publicStructuredOfferPath(offer.offer_id);
  const locations = Object.entries(applicabilityNames)
    .filter(([key]) => offer.applicability?.includes(key))
    .map(([, label]) => label);
  return (
    <article className="offerCard marketListing marketOfferCard-partner_published">
      <OfferMedia
        name={offer.business_name}
        logoPath={offer.business_logo_path}
        photoPath={offer.image_path}
        side={offer.market_side}
      />
      <div className="marketListingBody">
        <h3>
          <Link to={path}>
            <span>{offer.title}</span>
          </Link>
        </h3>
        <OfferProvider offer={offer} linked={linkProvider} />
        <div className="marketChips">
          <StatusChip>{marketSideNames[offer.market_side]}</StatusChip>
          {givesBack && <GivesBackBadge />}
        </div>
        <StructuredBenefits offer={offer} />
        <GuardianPrices price={price} offer={offer} />
        <StructuredOfferFacts offer={offer} />
        {place && isInStore(offer.applicability) ? (
          <p className="marketFacts">
            <span>
              <MapPin aria-hidden="true" />
              {place}
            </span>
          </p>
        ) : (
          locations.length > 0 && (
            <p className="marketSecondary">{locations.join(" · ")}</p>
          )
        )}
        {offer.summary !== offer.title && (
          <p className="marketListingSummary">{offer.summary}</p>
        )}
        <p className="marketOfferTerms">{offer.terms}</p>
        <Link
          className="marketButton marketButtonSecondary marketListingAction"
          to={path}
          aria-label={`View offer from ${offer.business_name}`}
        >
          View offer <ArrowRight aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

function CodeDisplay({
  claim,
  businessName,
  addresses,
  limited,
}: {
  claim: StructuredClaim;
  businessName: string;
  addresses: PublicShopAddress[];
  limited: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const code = useRef<HTMLElement>(null);
  const [message, setMessage] = useState("");
  const [photo, setPhoto] = useState("");
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (!supabase || !claim.pet_photo_path) return;
    let current = true;
    void supabase.storage
      .from("pet-photos")
      .createSignedUrl(claim.pet_photo_path, 300)
      .then(({ data, error }) => {
        if (current && !error) setPhoto(data?.signedUrl ?? "");
      });
    return () => {
      current = false;
    };
  }, [claim.pet_photo_path]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(claim.redeem_code);
      setMessage("Code copied.");
    } catch {
      const range = document.createRange();
      if (code.current) range.selectNodeContents(code.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setMessage("Automatic copy is unavailable. Copy the selected code.");
    }
  }

  return (
    <section className="marketCode" aria-labelledby="offer-code-heading">
      <h2 id="offer-code-heading" ref={heading} tabIndex={-1}>
        Your private code
      </h2>
      <p>You can open this code again here any time before you use it.</p>
      {limited && <p>{notReserved}</p>}
      <p>
        <strong>
          {claim.tier_applied === "certified"
            ? "Certified benefit"
            : "Standard benefit"}
        </strong>{" "}
        {benefitDescription(claim.benefit)}
      </p>

      <div className="marketClaimDetails">
        {photo && <img src={photo} alt="" onError={() => setPhoto("")} />}
        <div>
          {claim.pet_name && (
            <p>
              Pet: <strong>{claim.pet_name}</strong>
            </p>
          )}
          {claim.offer_ends_at ? (
            <p>
              Offer ends{" "}
              <time dateTime={claim.offer_ends_at}>
                {new Date(claim.offer_ends_at).toLocaleDateString(undefined, {
                  dateStyle: "medium",
                })}
              </time>
              .
            </p>
          ) : (
            claim.offer_open_ended && <p>Offer has no expiration.</p>
          )}
        </div>
      </div>
      <p>The code contains no name, email, or pet information.</p>
      <div className="marketCodeRow">
        <code ref={code}>{claim.redeem_code}</code>
        <Button type="button" variant="secondary" onClick={copy}>
          Copy code
        </Button>
      </div>
      {claim.expires_at && (
        <p>Expires {new Date(claim.expires_at).toLocaleString()}.</p>
      )}
      {addresses.length > 0 && (
        <>
          <h3>Use it at {businessName}</h3>
          <ShopAddressList name={businessName} addresses={addresses} />
        </>
      )}
      <FormStatus message={message} />
    </section>
  );
}

type ClaimSession = {
  claimUserId?: string;
  authLoading: boolean;
  recoverySession: boolean;
};

type OpenClaim =
  Database["public"]["Functions"]["pawsport_offer_history"]["Returns"][number];
type PreviewRow =
  Database["public"]["Functions"]["preview_offer_claim"]["Returns"][number];
type Preview = Omit<PreviewRow, "pet_id" | "tier"> & {
  pet_id: string | null;
  tier: "standard" | "certified" | null;
};
type ClaimPet = { id: string; name: string; relationship: string };

const reasons: Record<string, string> = {
  pet_required: "Choose the pet you want to use this offer for.",
  not_verified: "Shelter adoption has not been verified.",
  verification_pending: "Adoption verification is under review.",
  verification_revoked: "Adoption verification was removed.",
  pets_side_after_death:
    "This benefit is only available on eligible People offers during the household transition.",
  transition_not_available:
    "The household transition does not apply to this offer.",
  pet_inactive: "This pet's record is inactive.",
  demo_mismatch: "This pet cannot be selected for this offer.",
  not_guardian: "You do not currently have access to this pet.",
};

/** A Human offer is checked for the account, so its reasons name no pet. */
const accountReasons: Record<string, string> = {
  no_linked_pet:
    "The certified benefit needs a linked pet with a verified shelter adoption.",
  not_verified: "None of your pets has a verified shelter adoption yet.",
  verification_pending: "Your pet’s adoption verification is under review.",
  verification_revoked: "Your pet’s adoption verification was removed.",
  transfer_pause:
    "Certified benefits are on hold after a guardianship transfer.",
  pet_inactive: "None of your pets has a verified shelter adoption yet.",
  demo_mismatch: "None of your pets has a verified shelter adoption yet.",
  transition_not_available:
    "The household transition does not apply to this offer.",
};

const limits: Record<string, string> = {
  availability: "Every one of these offers has been used.",
  per_guardian: "You have reached your claim limit for this offer.",
  per_pet: "This pet has reached its claim limit for this offer.",
  pledge_budget:
    "This offer is paused: its shelter pledge budget for the month is used up.",
};

function previewReason(row: Preview, pet?: ClaimPet) {
  if (row.limit_reached && limits[row.limit_reached])
    return limits[row.limit_reached];
  const date = row.certified_hold_until || row.transition_through;
  const day = date
    ? new Date(
        date + (date.length === 10 ? "T12:00:00" : ""),
      ).toLocaleDateString(undefined, { dateStyle: "medium" })
    : "";
  if (row.reason === "transfer_pause") {
    return day && pet
      ? "Certified benefits for " +
          pet.name +
          " are on hold until " +
          day +
          " after a guardianship transfer."
      : day
        ? "Certified benefits are on hold until " +
          day +
          " after a guardianship transfer."
        : accountReasons.transfer_pause;
  }
  if (row.reason === "compassionate_transition" && day) {
    return (
      "Household access continues through " +
      day +
      " on eligible People offers."
    );
  }
  return (
    (!row.pet_id && accountReasons[row.reason]) || (reasons[row.reason] ?? "")
  );
}

function AdoptionLink({ row, pet }: { row: Preview; pet?: ClaimPet }) {
  if (
    !pet ||
    !["not_verified", "verification_pending", "verification_revoked"].includes(
      row.reason,
    )
  )
    return null;
  if (row.reason === "verification_revoked")
    return (
      <Link className="marketSource" to="/support">
        Contact Adoption Support
      </Link>
    );
  if (pet.relationship !== "primary" && row.reason === "not_verified")
    return <p>The primary Guardian can submit adoption evidence.</p>;
  return (
    <Link
      className="marketSource"
      to={"/pets/" + pet.id + "#passport-evidence"}
    >
      {row.reason === "verification_pending"
        ? "View adoption verification status"
        : "Open adoption evidence"}
    </Link>
  );
}

function ClaimPanel({
  offer,
  claimUserId,
  authLoading,
  recoverySession,
  addresses,
  refreshOffer,
  onAllClaimed,
}: ClaimSession & {
  offer: PublicStructuredOffer;
  addresses: PublicShopAddress[];
  refreshOffer: () => void;
  onAllClaimed: () => void;
}) {
  const navigate = useNavigate();
  const [claim, setClaim] = useState<StructuredClaim>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [needsShelter, setNeedsShelter] = useState(false);
  const [pets, setPets] = useState<ClaimPet[]>([]);
  const [rows, setRows] = useState<Preview[]>([]);
  const [previewing, setPreviewing] = useState(true);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  // A direct offer links here with its pet already chosen.
  const [petId, setPetId] = useState(
    () => new URLSearchParams(window.location.search).get("pet") ?? "",
  );
  const [openClaims, setOpenClaims] = useState<OpenClaim[]>([]);
  const [openClaimsFailed, setOpenClaimsFailed] = useState(false);
  const [openClaimsRead, setOpenClaimsRead] = useState(0);
  const inFlight = useRef(false);
  const offerPath = publicStructuredOfferPath(offer.offer_id);
  const selected = rows.find((entry) => (entry.pet_id ?? "") === petId);
  const versionChanged = rows.some(
    ({ offer_version_id }) => offer_version_id !== offer.offer_version_id,
  );
  const exclusive = offer.reward_form === "certified_only";
  // A Pets offer is claimed for one pet; a People offer for the account.
  const forPet = offer.market_side === "pets";
  const choices = forPet
    ? rows.filter((row) => row.pet_id && row.claimable)
    : [];

  useEffect(() => {
    if (!supabase || !claimUserId || recoverySession) return;
    let current = true;
    const db = supabase;
    setPreviewing(true);
    setPreviewFailed(false);
    void (async () => {
      try {
        const [preview, guardianships] = await Promise.all([
          db.rpc("preview_offer_claim", { p_offer_id: offer.offer_id }),
          db
            .from("guardianships")
            .select("relationship,pets(id,name)")
            .eq("guardian_id", claimUserId)
            .eq("status", "active")
            .is("ended_at", null),
        ]);
        if (preview.error || guardianships.error || !preview.data?.length)
          throw new Error("Preview unavailable");
        if (!current) return;
        const relationships = (guardianships.data ?? []) as {
          relationship: string;
          pets:
            | Omit<ClaimPet, "relationship">
            | Omit<ClaimPet, "relationship">[]
            | null;
        }[];
        setPets(
          relationships.flatMap(({ pets, relationship }) =>
            (Array.isArray(pets) ? pets : pets ? [pets] : []).map((pet) => ({
              ...pet,
              relationship,
            })),
          ),
        );
        const next = preview.data as Preview[];
        setRows(next);
        if (next.some((row) => row.limit_reached === "availability"))
          onAllClaimed();
        const eligible = next.filter((row) => row.pet_id && row.claimable);
        // One eligible pet needs no choice.
        if (offer.market_side === "pets" && eligible.length === 1)
          setPetId((chosen) => chosen || (eligible[0].pet_id ?? ""));
      } catch {
        if (current) setPreviewFailed(true);
      } finally {
        if (current) setPreviewing(false);
      }
    })();
    return () => {
      current = false;
    };
  }, [
    claimUserId,
    recoverySession,
    offer.offer_id,
    offer.offer_version_id,
    offer.market_side,
    onAllClaimed,
    petId,
    revision,
  ]);

  // Claims already made and not used yet: their code can be opened again.
  useEffect(() => {
    // Never show one account's claims to the next.
    setOpenClaims([]);
    setOpenClaimsFailed(false);
    if (!supabase || !claimUserId || recoverySession) return;
    let current = true;
    void supabase
      .rpc("pawsport_offer_history", { p_limit: 100 })
      .then(({ data, error: failure }) => {
        if (!current) return;
        if (failure) setOpenClaimsFailed(true);
        else
          setOpenClaims(
            (data ?? []).filter(
              (row: OpenClaim) =>
                row.offer_id === offer.offer_id &&
                row.display_state === "claimed",
            ),
          );
      });
    return () => {
      current = false;
    };
  }, [claimUserId, recoverySession, offer.offer_id, openClaimsRead]);

  function signIn() {
    navigate("/login?next=" + encodeURIComponent(offerPath));
  }

  function refreshPreview(message = "") {
    setError("");
    setNotice(message);
    setPreviewing(true);
    setRevision((value) => value + 1);
  }

  async function getCode() {
    if (authLoading || inFlight.current || claim) return;
    if (recoverySession) {
      navigate("/reset-password");
      return;
    }
    if (!claimUserId) {
      signIn();
      return;
    }
    if (
      !supabase ||
      previewing ||
      previewFailed ||
      versionChanged ||
      !selected?.claimable ||
      (forPet && !selected.pet_id) ||
      (selected.tier !== "standard" && selected.tier !== "certified")
    )
      return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.id !== claimUserId) {
        signIn();
        return;
      }
      const args: ClaimStructuredArgs = {
        p_offer_id: offer.offer_id,
        p_pet_id: selected.pet_id,
        p_item_id: null,
        p_expected_offer_version_id: selected.offer_version_id,
        p_expected_tier: selected.tier,
      };
      const response = await supabase.rpc("claim_structured_offer", args);
      if (response.error) {
        const refusal = response.error;
        if (refusal.message === "Authentication required") signIn();
        else if (refusal.hint === "preview_changed")
          refreshPreview(
            "Your offer or benefit changed. Review the updated details before claiming again.",
          );
        else if (
          refusal.hint === "pet_required" ||
          refusal.hint === "pet_ineligible" ||
          refusal.hint === "certified_only"
        ) {
          refreshPreview(structuredClaimError(refusal.message, refusal.hint));
        } else if (refusal.hint === "shelter_choice") {
          setNeedsShelter(true);
        } else {
          const limited = structuredClaimError(refusal.message, refusal.hint);
          // Someone took the last one, or another device used the allowance.
          if (/limit|has been used/.test(limited)) {
            refreshPreview();
          }
          setError(limited);
        }
        return;
      }
      const result = response.data?.[0] as StructuredClaim | undefined;
      if (
        result?.redeem_code &&
        (result.tier_applied === "standard" ||
          result.tier_applied === "certified")
      )
        setClaim(result);
      else setError(structuredClaimError(""));
    } catch {
      setError(structuredClaimError(""));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  const soldOut = offer.remaining_quantity === 0;
  if (claim)
    return (
      <CodeDisplay
        claim={claim}
        businessName={offer.business_name}
        addresses={addresses}
        limited={offer.availability_limit != null}
      />
    );
  if (!claimUserId || recoverySession)
    return (
      <StickyAction>
        <Button
          type="button"
          variant="primary"
          block
          disabled={authLoading || (!recoverySession && soldOut)}
          onClick={getCode}
        >
          {recoverySession
            ? "Complete password reset"
            : soldOut
              ? "All used"
              : exclusive
                ? "Sign in to check eligibility"
                : "Get my code"}
        </Button>
        {!recoverySession && !soldOut && !authLoading && (
          <Link className="marketSource" to={guardianJoinPath(offerPath)}>
            New here? Join free
          </Link>
        )}
      </StickyAction>
    );

  const petName = (id: string | null) => pets.find((pet) => pet.id === id);
  const unavailable = rows.filter(
    (row) =>
      row.pet_id &&
      !row.claimable &&
      (row.pet_id === petId ||
        !["pets_side_after_death", "transition_not_available"].includes(
          row.reason,
        )),
  );
  const checkedPet = petName(selected?.pet_id ?? null);
  return (
    <section
      className="marketClaimPreview"
      aria-labelledby="market-claim-heading"
    >
      {openClaimsFailed && (
        <p role="status">
          We couldn’t check for codes you already have.{" "}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setOpenClaimsRead((value) => value + 1)}
          >
            Check again
          </Button>
        </p>
      )}
      {openClaims.length > 0 && (
        <section aria-labelledby="market-open-claims-heading">
          <h2 id="market-open-claims-heading">You have a code to use</h2>
          <p>You can open your code here any time.</p>
          <ul className="marketUnavailablePets">
            {openClaims.map((row) => (
              <li key={row.claim_id}>
                <p>
                  {row.pet_name && <strong>{row.pet_name} · </strong>}
                  {benefitDescription(row.benefit)}
                  {row.available_until &&
                    ` · Use by ${new Date(row.available_until).toLocaleDateString()}`}
                </p>
                <OfferCode
                  claimId={row.claim_id}
                  offerTitle={
                    row.pet_name
                      ? `${offer.title}, ${row.pet_name}`
                      : offer.title
                  }
                  onCode={setClaim}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      <h2 id="market-claim-heading">Claim this offer</h2>
      {choices.length > 0 && (
        <fieldset disabled={busy}>
          <legend>Choose a pet for this claim</legend>
          {choices.map((row) => (
            <label className="marketClaimChoice" key={row.pet_id}>
              <input
                type="radio"
                name="claim-pet"
                value={row.pet_id ?? ""}
                checked={(row.pet_id ?? "") === petId}
                onChange={() => {
                  setPetId(row.pet_id ?? "");
                  setNeedsShelter(false);
                  setPreviewing(true);
                  setError("");
                  setNotice("");
                }}
              />
              {petName(row.pet_id)?.name ?? "Pet"}
            </label>
          ))}
        </fieldset>
      )}
      {!previewing && !previewFailed && unavailable.length > 0 && (
        <ul className="marketUnavailablePets">
          {unavailable.map((row) => {
            const pet = petName(row.pet_id);
            return (
              <li key={row.pet_id}>
                <strong>{pet?.name ?? "Pet"}</strong>
                <p>
                  {previewReason(row, pet) ||
                    "This pet cannot claim this offer."}
                </p>
                <AdoptionLink row={row} pet={pet} />
              </li>
            );
          })}
        </ul>
      )}
      <div className="marketClaimSelection" aria-live="polite">
        {previewing ? (
          <p>Checking your benefit…</p>
        ) : previewFailed ? (
          <p>Eligibility could not be checked. Try again.</p>
        ) : versionChanged ? (
          <p>The offer changed. Reload the details before claiming.</p>
        ) : selected?.claimable ? (
          <>
            <p>
              <strong>
                {checkedPet && checkedPet.name + " · "}
                {selected.tier === "certified"
                  ? "Certified benefit"
                  : "Standard benefit"}
              </strong>{" "}
              {benefitDescription(selected.benefit)}
            </p>
            {previewReason(selected, checkedPet) && (
              <p>{previewReason(selected, checkedPet)}</p>
            )}
            <AdoptionLink row={selected} pet={checkedPet} />
          </>
        ) : (
          selected &&
          !selected.pet_id && (
            <p>
              {forPet && !choices.length && !selected.limit_reached
                ? pets.length
                  ? "None of your pets can claim this offer right now."
                  : "Add a pet to claim this offer."
                : previewReason(selected) ||
                  "This offer can’t be claimed right now."}
            </p>
          )
        )}
      </div>
      {previewFailed && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => refreshPreview()}
        >
          Retry eligibility check
        </Button>
      )}
      {versionChanged && !previewing && (
        <Button type="button" variant="secondary" onClick={refreshOffer}>
          Reload offer details
        </Button>
      )}
      {!previewing &&
        !previewFailed &&
        pets.length === 0 &&
        (forPet || offer.certified_benefit) && (
          <Link
            className="marketSource"
            to={`/onboarding/guardian?${new URLSearchParams({ next: offerPath })}`}
          >
            Add your pet
          </Link>
        )}
      {notice && <FormStatus message={notice} />}
      {error && <FormStatus message={error} isError />}
      {needsShelter && (
        <PledgeShelterChoice
          onSaved={() => {
            setNeedsShelter(false);
            void getCode();
          }}
        />
      )}
      {offer.availability_limit != null && <p>{notReserved}</p>}
      <p>
        The business sees your first name
        {forPet ? ", last initial and pet’s name." : " and last initial."}
      </p>
      <StickyAction>
        <Button
          type="button"
          variant="primary"
          block
          disabled={
            busy ||
            previewing ||
            previewFailed ||
            versionChanged ||
            !selected?.claimable ||
            (forPet && !selected.pet_id)
          }
          onClick={getCode}
        >
          {busy ? "Getting your code…" : "Get my code"}
        </Button>
      </StickyAction>
    </section>
  );
}

export function MarketplaceOfferDetail({
  offer: loaded,
  refreshOffer,
  ...session
}: ClaimSession & { offer: PublicStructuredOffer; refreshOffer: () => void }) {
  // The claim check can learn that the last one went after this page loaded.
  const [allClaimed, setAllClaimed] = useState(false);
  const onAllClaimed = useCallback(() => setAllClaimed(true), []);
  const offer = allClaimed ? { ...loaded, remaining_quantity: 0 } : loaded;
  const destination = offer.destination_url?.trim();
  const inStore = isInStore(offer.applicability);
  const addresses =
    useOfferAddresses(inStore ? [offer.offer_id] : []).get(offer.offer_id) ??
    [];
  const price = useOfferPrices([offer.offer_id]).get(offer.offer_id);
  // The business name links only to a published profile (Directory Phase A).
  const published = usePublishedPartnerIds();
  const profileId =
    offer.organization_id && published?.has(offer.organization_id)
      ? offer.organization_id
      : undefined;
  // On phones the value and the claim button come before the picture and the
  // business details. Decided once, so turning the phone never remounts the
  // claim panel and loses a code on screen.
  const [phone] = useState(isPhone);
  const media = (
    <>
      <OfferMedia
        name={offer.business_name}
        logoPath={offer.business_logo_path}
        photoPath={offer.image_path}
        side={offer.market_side}
      />
    </>
  );
  const intro = (
    <>
      <BusinessIdentity
        name={offer.business_name}
        logoPath={offer.business_logo_path}
        organizationId={profileId}
        detail="Participating business"
        showLogo={false}
      />
      <div className="marketChips">
        <StatusChip>{marketSideNames[offer.market_side]}</StatusChip>
      </div>
      <h1>{offer.title}</h1>
      {offer.summary !== offer.title && <p>{offer.summary}</p>}
    </>
  );
  const facts = <StructuredOfferFacts offer={offer} />;
  const where = (
    <>
      {addresses.length > 0 && (
        <section aria-label="Where to use it">
          <ShopAddressList name={offer.business_name} addresses={addresses} />
        </section>
      )}
      <PoweredBy />
    </>
  );
  const benefits = (
    <>
      <section>
        <h2>Benefits and eligibility</h2>
        <StructuredBenefits offer={offer} />
        <GuardianPrices price={price} offer={offer} />
        <p>
          Certified benefits are based on verified shelter adoption. Got a
          sign-up code from your shelter?{" "}
          <Link to="/adopted">Add your pet with it</Link>.
        </p>
      </section>
    </>
  );
  const limits = (
    <>
      <OfferClaimLimits
        limits={offer}
        side={offer.market_side}
        headingLevel={2}
      />
    </>
  );
  const terms = (
    <>
      <section>
        <h2>Terms</h2>
        <p className="marketOfferTerms">{offer.terms}</p>
        {!!offer.applicability.length && (
          <p>
            {offer.applicability
              .map(
                (value) =>
                  applicabilityNames[
                    value as keyof typeof applicabilityNames
                  ] ?? value.replaceAll("_", " "),
              )
              .join(" · ")}
          </p>
        )}
        {offer.redemption_instructions && (
          <p className="marketOfferTerms">{offer.redemption_instructions}</p>
        )}
      </section>
      {offer.details && offer.details !== offer.summary && (
        <p>{offer.details}</p>
      )}
      {offer.disclosure && (
        <p className="marketDisclosure">{offer.disclosure}</p>
      )}
      <OfferGiveBack offerId={offer.offer_id} />
      {destination && isSafeHttpsUrl(destination) && (
        <a
          className="marketSource"
          href={destination}
          target="_blank"
          rel="noreferrer"
        >
          Visit provider website <ArrowUpRight aria-hidden="true" />
        </a>
      )}
    </>
  );
  const claim = (
    <>
      <ClaimPanel
        offer={offer}
        addresses={addresses}
        refreshOffer={refreshOffer}
        onAllClaimed={onAllClaimed}
        {...session}
      />
    </>
  );
  return (
    <section
      className="marketJ1 marketDetail shell"
      data-side={offer.market_side}
    >
      <Link className="marketBack" to="/marketplace">
        ← Marketplace
      </Link>
      <div className="marketDetailLayout">
        {phone ? (
          <>
            <div className="marketDetailHead">
              {intro}
              {facts}
            </div>
            <div className="marketDetailInfo">
              {benefits}
              {limits}
              {claim}
            </div>
            <div className="marketDetailHead">
              {media}
              {where}
            </div>
            <div className="marketDetailInfo">{terms}</div>
          </>
        ) : (
          <>
            <div className="marketDetailHead">
              {media}
              {intro}
              {facts}
              {where}
            </div>
            <div className="marketDetailInfo">
              {benefits}
              {limits}
              {terms}
              {claim}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
