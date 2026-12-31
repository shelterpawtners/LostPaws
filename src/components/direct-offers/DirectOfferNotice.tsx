/** "New offer for Biscuit", once a day (issue 862). */
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "../../design/ui";
import { useDirectOffersOpen } from "../../lib/direct-offers";
import { supabase } from "../../lib/supabase";
import "./direct-offers.css";

type Row = {
  pet_id: string;
  pet_name: string;
  offer_count: number;
  business_names: string[];
};

export function DirectOfferNotice({ userId }: { userId: string }) {
  const open = useDirectOffersOpen();
  const { pathname } = useLocation();
  const [found, setFound] = useState<{ userId: string; rows: Row[] }>();

  useEffect(() => {
    if (!open) return;
    let current = true;
    void supabase!.rpc("my_direct_offer_notice").then(({ data }) => {
      if (current) setFound({ userId, rows: (data ?? []) as Row[] });
    });
    return () => {
      current = false;
    };
  }, [open, userId, pathname]);

  const rows = found?.userId === userId ? found.rows : [];
  if (!open || !rows.length) return null;

  function seen() {
    setFound({ userId, rows: [] });
    void supabase!.rpc("mark_direct_offer_notice_seen").then(() => undefined);
  }

  return (
    <aside className="directOfferNotice" aria-label="New offers">
      <div className="shell">
        <ul>
          {rows.map((row) => (
            <li key={row.pet_id}>
              <Link to={`/pets/${row.pet_id}/card#direct-offers`}>
                <b>
                  {row.offer_count === 1
                    ? "New offer"
                    : `${row.offer_count} new offers`}{" "}
                  for {row.pet_name}
                </b>
              </Link>{" "}
              from {row.business_names.join(", ")}
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={seen}>
          Close
        </Button>
      </div>
    </aside>
  );
}
