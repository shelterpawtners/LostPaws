import { useEffect, useState } from "react";
import { Button } from "../design/ui";
import { loadManagedOffers, type ManagedOffer } from "../lib/managed-offers";
import {
  loadOfferClaimRows,
  summarizeOfferClaims,
  type OfferActivity,
} from "../lib/offer-activity";

type State =
  | { state: "loading" | "failed" }
  | {
      state: "ready";
      offers: ManagedOffer[];
      activity: Map<string, OfferActivity>;
    };

const statusLabel: Record<string, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Live",
  paused: "Paused",
  expired: "Ended",
  hidden: "Hidden",
  archived: "Archived",
};

/**
 * Pawtner home (W-075): how many shelter pet Guardians saved each offer
 * (claims) and how many the business confirmed at the counter (uses).
 */
export function PawtnerOfferActivity({
  organizationId,
}: {
  organizationId: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<State>({ state: "loading" });

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const offers = (await loadManagedOffers(organizationId)).filter(
          ({ status }) => status !== "draft",
        );
        const rows = await loadOfferClaimRows(offers.map(({ id }) => id));
        if (current)
          setData({
            state: "ready",
            offers,
            activity: summarizeOfferClaims(rows),
          });
      } catch {
        if (current) setData({ state: "failed" });
      }
    })();
    return () => {
      current = false;
    };
  }, [organizationId, attempt]);

  return (
    <section
      className="pawtnerOfferActivity"
      aria-labelledby="pawtner-offer-activity-title"
    >
      <h4 id="pawtner-offer-activity-title">Offer activity</h4>
      <p className="pawtnerOfferActivityLead">
        A claim is a shelter pet Guardian saving your offer. A use is a claim
        you confirmed at the counter.
      </p>
      {data.state === "loading" && <p role="status">Loading offer activity…</p>}
      {data.state === "failed" && (
        <>
          <p role="alert">We couldn’t load offer activity.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setData({ state: "loading" });
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </Button>
        </>
      )}
      {data.state === "ready" &&
        (data.offers.length ? (
          <ul className="pawtnerOfferActivityList" role="list">
            {data.offers.map((offer) => {
              const { claims, uses } = data.activity.get(offer.id) ?? {
                claims: 0,
                uses: 0,
              };
              return (
                <li key={offer.id}>
                  <span className="pawtnerOfferActivityTitle">
                    {offer.title}
                    <span className="pawtnerOfferActivityStatus">
                      {statusLabel[offer.status] ?? offer.status}
                    </span>
                  </span>
                  <dl className="pawtnerOfferActivityCounts">
                    <div>
                      <dt>Claims</dt>
                      <dd>{claims}</dd>
                    </div>
                    <div>
                      <dt>Uses</dt>
                      <dd>{uses}</dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>No offers published yet. Claims and uses appear here.</p>
        ))}
    </section>
  );
}
