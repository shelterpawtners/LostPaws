import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import {
  pendingSignupCodeCount,
  pendingSignupCodeLabel,
  type AdoptedOutPet,
} from "../../lib/adopted-out";
import { loadShelterOrgs } from "../../lib/shelter-organizations";
import { supabase } from "../../lib/supabase";

type Pending =
  { state: "loading" | "failed" } | { state: "ready"; count: number };

/**
 * Shelter dashboard card (W-053): the adopted-out list, with how many
 * sign-up codes adopters have not used yet across the user's shelters.
 */
export function AdoptedOutCard({ userId }: { userId: string }) {
  const [pending, setPending] = useState<Pending>({ state: "loading" });

  useEffect(() => {
    let current = true;
    const client = supabase;
    if (!client) {
      setPending({ state: "failed" });
      return;
    }
    void (async () => {
      try {
        const orgs = await loadShelterOrgs(userId);
        const lists = await Promise.all(
          orgs.map(async ({ id }) => {
            const { data, error } = await client.rpc("list_adopted_out_pets", {
              p_shelter_organization_id: id,
            });
            if (error) throw error;
            return (data ?? []) as AdoptedOutPet[];
          }),
        );
        if (current)
          setPending({
            state: "ready",
            count: pendingSignupCodeCount(lists.flat()),
          });
      } catch {
        if (current) setPending({ state: "failed" });
      }
    })();
    return () => {
      current = false;
    };
  }, [userId]);

  return (
    <Link
      className="next primary"
      to="/shelter/adoptions"
      data-testid="adopted-out-card"
    >
      <ClipboardCheck aria-hidden="true" />
      <div>
        <b>Adopted out</b>
        <p>
          Record an adoption and give the adopter a one-time sign-up code for
          ShelterCARD.
        </p>
        <p>
          <strong>
            {pending.state === "ready"
              ? pendingSignupCodeLabel(pending.count)
              : pending.state === "loading"
                ? "Checking sign-up codes…"
                : "Open the list to see sign-up codes."}
          </strong>
        </p>
      </div>
      <ArrowRight aria-hidden="true" />
    </Link>
  );
}
