import { useEffect, useState } from "react";
import { Badge, Button, Card } from "../design/ui";
import {
  currentOfferVersion,
  loadManagedOffers,
  type ManagedOffer,
} from "../lib/managed-offers";
import { structuredOfferPath } from "../lib/structured-offer";
import "./your-offers.css";

const statusNames: Record<string, string> = {
  draft: "Draft",
  active: "Live",
  paused: "Paused",
  expired: "Ended",
  archived: "Archived",
};

/** The business's own offers, beside its profile (W-016). */
export function YourOffers({ organizationId }: { organizationId: string }) {
  const [result, setResult] = useState<{
    id: string;
    offers?: ManagedOffer[];
  }>();

  useEffect(() => {
    let current = true;
    void loadManagedOffers(organizationId).then(
      (offers) => current && setResult({ id: organizationId, offers }),
      () => current && setResult({ id: organizationId }),
    );
    return () => {
      current = false;
    };
  }, [organizationId]);

  const loaded = result?.id === organizationId ? result : undefined;
  const offers = loaded?.offers;

  return (
    <Card
      as="section"
      aria-labelledby="your-offers-title"
      className="yourOffers"
    >
      <h2 id="your-offers-title">Your offers</h2>
      {!loaded && <p role="status">Loading your offers…</p>}
      {loaded && !offers && (
        <p>
          We couldn’t load your offers here. You can still open them from the
          offers page.
        </p>
      )}
      {offers && offers.length === 0 && (
        <p>
          No offers yet. Your first one is what shelter pet Guardians will see.
        </p>
      )}
      {offers && offers.length > 0 && (
        <ul role="list">
          {offers.slice(0, 3).map((offer) => (
            <li key={offer.id}>
              <span>{currentOfferVersion(offer)?.title ?? offer.title}</span>
              <Badge tone={offer.status === "active" ? "success" : "neutral"}>
                {statusNames[offer.status] ?? offer.status}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {loaded && (
        <Button to={structuredOfferPath} variant="secondary">
          {offers && offers.length === 0
            ? "Create your first ShelterCARD offer"
            : "Manage offers"}
        </Button>
      )}
    </Card>
  );
}
