/** A business sends one of its live pet offers and sees how it did (issue 862). */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  Button,
  Field,
  LoadingState,
  Notice,
  PageHeader,
} from "../../design/ui";
import {
  loadCatalogOrganizations,
  type CatalogOrganization,
} from "../../lib/business-catalog";
import {
  countText,
  sendProblem,
  sendProblems,
  useDirectOffersOpen,
} from "../../lib/direct-offers";
import {
  currentOfferVersion,
  loadManagedOffers,
  type ManagedOffer,
} from "../../lib/managed-offers";
import {
  resolveDefaultOrgId,
  selectedOrgStorageKey,
} from "../../lib/organization-selection";
import {
  petTypeLabel,
  petTypes,
  placeLabel,
  type DirectoryListing,
} from "../../lib/pet-directory";
import { supabase } from "../../lib/supabase";
import { NotFoundPage } from "../NotFoundPage";
import "./direct-offers.css";

export function BusinessDirectOffersPage({ userId }: { userId: string }) {
  const open = useDirectOffersOpen();
  const [orgs, setOrgs] = useState<CatalogOrganization[] | null>();
  const [orgId, setOrgId] = useState("");

  useEffect(() => {
    let current = true;
    loadCatalogOrganizations(userId).then(
      (account) => {
        if (!current) return;
        let first = account.orgs[0]?.id ?? "";
        try {
          first = resolveDefaultOrgId(account.orgs, userId);
        } catch {
          // Browser storage can be unavailable. The selector still works.
        }
        setOrgs(account.orgs);
        setOrgId(first);
      },
      () => current && setOrgs(null),
    );
    return () => {
      current = false;
    };
  }, [userId]);

  if (open === undefined) return <LoadingState>Loading</LoadingState>;
  if (!open) return <NotFoundPage />;
  return (
    <div className="section shell narrow directOfferPage">
      <Link className="textButton" to="/business">
        Back to business profile
      </Link>
      <PageHeader
        title="Direct offers"
        lead="Put one of your live pet offers on local pets’ ShelterCARDs. Free during the founding period."
      />
      {orgs === undefined && <LoadingState>Loading</LoadingState>}
      {orgs === null && (
        <Notice tone="danger">
          That didn’t load. Check your connection and try again.
        </Notice>
      )}
      {orgs && !orgs.length && <p>You are not on a business team yet.</p>}
      {orgs && orgs.length > 1 && (
        <Field label="Business">
          <select
            value={orgId}
            onChange={(event) => {
              setOrgId(event.target.value);
              try {
                localStorage.setItem(
                  selectedOrgStorageKey(userId),
                  event.target.value,
                );
              } catch {
                /* Selection still works for this visit. */
              }
            }}
          >
            {orgs.map((org) => (
              <option key={org.id} value={org.id}>
                {org.public_name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {orgId && <Business key={orgId} organizationId={orgId} />}
    </div>
  );
}

type Status = { can_send: boolean; reason: string | null };
type Send = {
  send_id: string;
  offer_title: string;
  target_name: string | null;
  one_pet: boolean;
  pet_type: string | null;
  city: string | null;
  sent_at: string;
  reached: number | null;
  opened: number | null;
  claimed: number;
  used: number;
};

function Business({ organizationId }: { organizationId: string }) {
  const [status, setStatus] = useState<Status>();
  const [offers, setOffers] = useState<ManagedOffer[]>([]);
  const [sends, setSends] = useState<Send[]>([]);
  const [failed, setFailed] = useState(false);

  const loadSends = useCallback(async () => {
    const { data, error } = await supabase!.rpc("business_direct_offer_sends", {
      p_organization_id: organizationId,
    });
    if (error) throw error;
    setSends((data ?? []) as Send[]);
  }, [organizationId]);

  useEffect(() => {
    let current = true;
    void (async () => {
      const { data, error } = await supabase!.rpc(
        "business_direct_offers_status",
        { p_organization_id: organizationId },
      );
      if (error) throw error;
      const answer = (data as Status[])[0];
      const all = answer.can_send
        ? await loadManagedOffers(organizationId)
        : [];
      await loadSends();
      if (!current) return;
      setOffers(
        all.filter(
          (offer) => offer.side === "pets" && offer.status === "active",
        ),
      );
      setStatus(answer);
    })().catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [organizationId, loadSends]);

  if (failed)
    return (
      <Notice tone="danger">
        That didn’t load. Check your connection and try again.
      </Notice>
    );
  if (!status) return <LoadingState>Loading</LoadingState>;
  return (
    <>
      {!status.can_send ? (
        <Notice tone="info">
          {sendProblems[status.reason ?? ""] ??
            "Only an owner, administrator or publisher can send offers."}
        </Notice>
      ) : offers.length ? (
        <SendForm
          organizationId={organizationId}
          offers={offers}
          onSent={() => void loadSends().catch(() => undefined)}
        />
      ) : (
        <p>
          Publish a pet offer first, then send it from here.{" "}
          <Link to="/business">Your offers</Link>
        </p>
      )}
      <section aria-labelledby="sends-title">
        <h2 id="sends-title">What you have sent</h2>
        {!sends.length ? (
          <p>Nothing sent yet.</p>
        ) : (
          <ul className="directSends">
            {sends.map((send) => (
              <li key={send.send_id}>
                <h3>{send.offer_title}</h3>
                <p>
                  {send.one_pet
                    ? `To ${send.target_name ?? "one pet"}`
                    : `To ${send.pet_type ? petTypeLabel(send.pet_type).toLowerCase() + "s" : "all pets"}${send.city ? ` in ${send.city}` : ""}`}
                  , {new Date(send.sent_at).toLocaleDateString()}
                </p>
                <dl>
                  {(
                    [
                      ["Passed on to", countText(send.reached)],
                      ["Opened", countText(send.opened)],
                      ["Claimed", String(send.claimed)],
                      ["Used", String(send.used)],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function SendForm({
  organizationId,
  offers,
  onSent,
}: {
  organizationId: string;
  offers: ManagedOffer[];
  onSent: () => void;
}) {
  const [offerId, setOfferId] = useState(offers[0].id);
  const [onePet, setOnePet] = useState(false);
  const [petType, setPetType] = useState("");
  const [city, setCity] = useState("");
  const [listingId, setListingId] = useState("");
  const [cities, setCities] = useState<string[]>([]);
  const [pets, setPets] = useState<DirectoryListing[]>([]);
  const [reach, setReach] = useState<{ key: string; text: string }>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  // One id for each thing sent, so a retry never sends twice.
  const request = useRef<{ key: string; id: string }>(undefined);
  const key = JSON.stringify([offerId, onePet, petType, city, listingId]);
  const target = onePet
    ? { listing_id: listingId }
    : {
        ...(petType && { pet_type: petType }),
        ...(city && { city }),
      };
  const ready = !onePet || Boolean(listingId);

  useEffect(() => {
    void supabase!
      .rpc("public_pet_directory_cities")
      .then(({ data }) =>
        setCities((data ?? []).map((row: { city: string }) => row.city)),
      );
  }, []);

  useEffect(() => {
    if (!onePet) return;
    let current = true;
    void supabase!
      .rpc("public_pet_directory", {
        p_type: petType || null,
        p_city: city || null,
      })
      .then(({ data }) => {
        if (current)
          setPets(
            ((data ?? []) as DirectoryListing[]).filter((p) => !p.adoptable),
          );
      });
    return () => {
      current = false;
    };
  }, [onePet, petType, city]);

  useEffect(() => {
    if (!ready) return;
    let current = true;
    void supabase!
      .rpc("direct_offer_reach", {
        p_organization_id: organizationId,
        p_offer_id: offerId,
        p_target: target,
      })
      .then(({ data, error: refusal }) => {
        if (!current) return;
        const row = (
          data as { reached: number | null; fewer_than_five: boolean }[] | null
        )?.[0];
        setReach({
          key,
          text: refusal
            ? sendProblem(refusal)
            : row?.fewer_than_five
              ? "We don’t show exact counts under 5 pets."
              : `This would go to ${row?.reached ?? 0} pets.`,
        });
      });
    return () => {
      current = false;
    };
    // The key stands for the offer and the target.
  }, [key, ready, organizationId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!ready) return setError("Choose a pet.");
    if (request.current?.key !== key)
      request.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setResult("");
    const { error: refusal } = await supabase!.rpc("send_direct_offer", {
      p_organization_id: organizationId,
      p_offer_id: offerId,
      p_target: target,
      p_request_id: request.current.id,
    });
    setBusy(false);
    if (refusal) return setError(sendProblem(refusal));
    setResult(
      "We passed this on. It arrives unless the Guardian has turned offers off.",
    );
    onSent();
  }

  return (
    <form className="directSendForm" onSubmit={send}>
      <Field label="Offer">
        <select
          value={offerId}
          onChange={(event) => setOfferId(event.target.value)}
        >
          {offers.map((offer) => (
            <option key={offer.id} value={offer.id}>
              {currentOfferVersion(offer)?.title ?? offer.title}
            </option>
          ))}
        </select>
      </Field>
      <fieldset>
        <legend>Send to</legend>
        {[false, true].map((value) => (
          <label key={String(value)}>
            <input
              type="radio"
              name="target"
              checked={onePet === value}
              onChange={() => setOnePet(value)}
            />{" "}
            {value ? "One pet" : "A group of pets"}
          </label>
        ))}
      </fieldset>
      <div className="directSendFilters">
        <Field label="Type of pet">
          <select
            value={petType}
            onChange={(event) => {
              setPetType(event.target.value);
              setListingId("");
            }}
          >
            <option value="">All pets</option>
            {petTypes.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="City">
          <select
            value={city}
            onChange={(event) => {
              setCity(event.target.value);
              setListingId("");
            }}
          >
            <option value="">All cities</option>
            {cities.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {onePet && (
        <Field
          label="Pet"
          help="From the public pet directory. Narrow by type or city if yours is missing."
        >
          <select
            value={listingId}
            onChange={(event) => setListingId(event.target.value)}
          >
            <option value="">Choose a pet</option>
            {pets.map((pet) => (
              <option key={pet.listing_id} value={pet.listing_id}>
                {[
                  pet.pet_name ?? "Shelter pet",
                  petTypeLabel(pet.pet_type),
                  placeLabel(pet.city, pet.place),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </option>
            ))}
          </select>
        </Field>
      )}
      <p aria-live="polite">{ready && reach?.key === key ? reach.text : ""}</p>
      <p>A pet gets one direct offer from your business in 15 days.</p>
      <Button type="submit" disabled={busy}>
        {busy ? "Sending…" : "Send offer"}
      </Button>
      {result && <Notice tone="success">{result}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
    </form>
  );
}
