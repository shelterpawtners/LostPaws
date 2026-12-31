import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { loadAll } from "./load-all";
import { offerBadge, type AdminOffer } from "./offers";

/** One business's offers; each opens its own record. */
export function PartnerOffers({ organizationId }: { organizationId: string }) {
  const [rows, setRows] = useState<AdminOffer[]>();
  const [problem, setProblem] = useState(false);
  useEffect(() => {
    let current = true;
    loadAll<AdminOffer>("platform_offers", {
      p_organization_id: organizationId,
    }).then(
      (found) => current && setRows(found),
      () => current && setProblem(true),
    );
    return () => {
      current = false;
    };
  }, [organizationId]);
  return (
    <div className="requestGroup">
      {problem && <p role="alert">Offers could not be loaded.</p>}
      {!rows && !problem && <p>Loading offers…</p>}
      {rows?.length === 0 && <p>No offers yet.</p>}
      <ul className="requestPeople" aria-label="Offers">
        {rows?.map((offer) => (
          <li key={offer.offer_id}>
            <p>
              <Link to={`?page=offers&record=${offer.offer_id}`}>
                {offer.title}
              </Link>{" "}
              {offerBadge(offer)}
            </p>
            <p>
              {offer.claimed_count} claimed · {offer.redeemed_count} redeemed
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
