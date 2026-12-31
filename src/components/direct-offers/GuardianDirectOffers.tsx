/** The offers businesses have put on one pet's ShelterCARD (issue 862). */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Field, Notice } from "../../design/ui";
import { reportReasons, useDirectOffersOpen } from "../../lib/direct-offers";
import {
  benefitDescription,
  type PublicBenefit,
} from "../../lib/structured-offer";
import { supabase } from "../../lib/supabase";
import "./direct-offers.css";

type Offer = {
  delivery_id: string;
  organization_id: string;
  business_name: string;
  offer_id: string;
  title: string;
  summary: string | null;
  ends_at: string | null;
  benefit: PublicBenefit | null;
  claimable: boolean;
  open_claim_id: string | null;
};
type Stopped = { organization_id: string; business_name: string };

export function GuardianDirectOffers({
  petId,
  petName,
}: {
  petId: string;
  petName: string;
}) {
  const open = useDirectOffersOpen();
  const [offers, setOffers] = useState<Offer[]>();
  const [stopped, setStopped] = useState<Stopped[]>([]);
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    const [mine, blocked] = await Promise.all([
      supabase!.rpc("my_direct_offers", { p_pet_id: petId }),
      supabase!.rpc("my_stopped_direct_offer_businesses"),
    ]);
    if (mine.error || blocked.error) throw mine.error ?? blocked.error;
    setOffers((mine.data ?? []) as unknown as Offer[]);
    setStopped((blocked.data ?? []) as Stopped[]);
  }, [petId]);

  useEffect(() => {
    if (!open) return;
    void load().catch(() =>
      setStatus("Offers for this pet didn’t load. Reload the page."),
    );
  }, [open, load]);

  // The notice links here; the section appears after the page does.
  const ready = Boolean(offers);
  useEffect(() => {
    if (ready && window.location.hash === "#direct-offers")
      document.getElementById("direct-offers")?.scrollIntoView();
  }, [ready]);

  if (!open) return null;
  if (!offers?.length && !stopped.length && !status) return null;

  async function allow(organizationId: string, name: string, value: boolean) {
    setStatus("Saving…");
    const { error } = await supabase!.rpc("set_direct_offers_from", {
      p_organization_id: organizationId,
      p_allowed: value,
    });
    if (!error) await load().catch(() => undefined);
    setStatus(
      error
        ? "That didn’t save. Try again."
        : value
          ? `Offers from ${name} are on again.`
          : `You will get no more offers from ${name}.`,
    );
  }

  return (
    <section
      className="directOffers"
      id="direct-offers"
      aria-labelledby="direct-offers-title"
    >
      <h2 id="direct-offers-title">Sent to {petName}</h2>
      <ul>
        {offers?.map((offer) => (
          <Card as="li" key={offer.delivery_id} className="directOffer">
            <p>{offer.business_name}</p>
            <h3>{offer.title}</h3>
            <p>
              {[
                benefitDescription(offer.benefit),
                offer.ends_at &&
                  `Ends ${new Date(offer.ends_at).toLocaleDateString()}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {offer.summary && <p>{offer.summary}</p>}
            {(offer.claimable || offer.open_claim_id) && (
              <Button
                to={`/offers/structured/${offer.offer_id}?pet=${petId}`}
                onClick={() =>
                  void supabase!
                    .rpc("open_direct_offer", {
                      p_delivery_id: offer.delivery_id,
                    })
                    .then(() => undefined)
                }
              >
                {offer.open_claim_id ? "See your code" : "Claim"}
              </Button>
            )}
            <div className="directOfferActions">
              <Button
                variant="secondary"
                onClick={() =>
                  void allow(offer.organization_id, offer.business_name, false)
                }
              >
                Stop offers from this business
              </Button>
              <Report offer={offer} />
            </div>
          </Card>
        ))}
      </ul>
      {stopped.length > 0 && (
        <details>
          <summary>Businesses you stopped ({stopped.length})</summary>
          <ul>
            {stopped.map((business) => (
              <li key={business.organization_id}>
                {business.business_name}{" "}
                <Button
                  variant="secondary"
                  onClick={() =>
                    void allow(
                      business.organization_id,
                      business.business_name,
                      true,
                    )
                  }
                >
                  Allow again
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p>
        <Link to={`/pets/${petId}#pet-directory`}>
          Turn direct offers off for {petName}
        </Link>
      </p>
      <p role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}

function Report({ offer }: { offer: Offer }) {
  const [reason, setReason] = useState("misleading");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [failed, setFailed] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailed(false);
    const { data, error } = await supabase!.rpc("report_direct_offer", {
      p_delivery_id: offer.delivery_id,
      p_reason: reason,
      p_note: note.trim() || undefined,
    });
    setBusy(false);
    if (error) setFailed(true);
    else setReference(String(data));
  }

  return (
    <details className="directOfferReport">
      <summary>Report</summary>
      {reference ? (
        <Notice tone="success">
          Thank you. Your support case is {reference}.
        </Notice>
      ) : (
        <form onSubmit={send}>
          <Field label="What is wrong">
            <select
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              {reportReasons.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="More detail (optional)">
            <textarea
              value={note}
              maxLength={1000}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <Button type="submit" disabled={busy}>
            Send report
          </Button>
          {failed && <p role="alert">The report didn’t send. Try again.</p>}
        </form>
      )}
    </details>
  );
}
