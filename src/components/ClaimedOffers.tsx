import { useCallback, useEffect, useRef, useState } from "react";
import type { Database } from "../../supabase/types/database";
import { Badge, Button, Card } from "../design/ui";
import type { BadgeTone } from "../design/ui/Badge";
import { loadCatalogOrganizations } from "../lib/business-catalog";
import { supabase } from "../lib/supabase";
import { FormStatus } from "./FormStatus";
import { counterRefusals } from "./redemption-refusals";

export type ClaimedOffer =
  Database["public"]["Functions"]["business_offer_claims"]["Returns"][number];

const pageSize = 25;
const managerRoles = ["owner", "administrator", "publisher"];

const states: Record<string, { label: string; tone: BadgeTone }> = {
  claimed: { label: "Claimed", tone: "info" },
  expired: { label: "Expired", tone: "neutral" },
  redeemed: { label: "Used", tone: "success" },
  reversed: { label: "Reversed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  disputed: { label: "Disputed", tone: "warning" },
};

function day(value: string) {
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

export function ClaimedOfferCard({
  claim,
  busy,
  onMark,
}: {
  claim: ClaimedOffer;
  busy?: boolean;
  onMark?: () => void;
}) {
  const state = states[claim.display_state] ?? {
    label: claim.display_state,
    tone: "neutral" as const,
  };
  return (
    <Card as="li">
      <div className="redemptionRecentHead">
        <strong>{claim.offer_title}</strong>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      <p>
        {[claim.guardian_name, claim.pet_name && `for ${claim.pet_name}`]
          .filter(Boolean)
          .join(" ")}
      </p>
      <p>
        Claimed {day(claim.claimed_at)}. Use by {day(claim.expires_at)}.
      </p>
      {claim.redeem_code && <p>Code {claim.redeem_code}</p>}
      {onMark && claim.display_state === "claimed" && (
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          aria-label={`Mark as used: ${claim.offer_title} for ${claim.guardian_name}`}
          onClick={onMark}
        >
          Mark as used
        </Button>
      )}
    </Card>
  );
}

function ClaimedList({
  organizationId,
  title,
  refreshKey,
  onMarked,
}: {
  organizationId: string;
  title: string;
  refreshKey: number;
  onMarked: () => void;
}) {
  const [rows, setRows] = useState<ClaimedOffer[]>();
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [refused, setRefused] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const linked = useRef(window.location.hash === "#claimed-offers");

  const load = useCallback(
    async (after?: ClaimedOffer) => {
      if (!supabase) return;
      setBusy(true);
      setMessage("");
      setRefused(false);
      const { data, error } = await supabase.rpc("business_offer_claims", {
        p_organization_id: organizationId,
        p_limit: pageSize,
        ...(after && {
          p_before: after.claimed_at,
          p_before_claim_id: after.claim_id,
        }),
      });
      setBusy(false);
      setDenied(error?.code === "42501");
      setFailed(Boolean(error));
      if (error) return;
      const page = data ?? [];
      setRows((shown) => (after ? [...(shown ?? []), ...page] : page));
      setMore(page.length === pageSize);
      if (!after) return;
      setMessage(
        page.length
          ? "Older claimed offers added."
          : "No older claimed offers.",
      );
      // The button goes away on the last page; keep focus in the section.
      if (page.length < pageSize) heading.current?.focus();
    },
    [organizationId],
  );
  useEffect(() => void load(), [load, refreshKey]);
  useEffect(() => {
    if (!rows || !linked.current) return;
    linked.current = false;
    heading.current?.focus();
  }, [rows]);

  async function mark(claim: ClaimedOffer) {
    if (
      !supabase ||
      busy ||
      !window.confirm(
        `Mark ${claim.offer_title} for ${claim.guardian_name} as used? The code can’t be used again.`,
      )
    )
      return;
    setBusy(true);
    setMessage("");
    const { error } = await supabase.rpc("mark_claim_redeemed", {
      p_claim_id: claim.claim_id,
    });
    setBusy(false);
    if (error && error.hint !== "claim_closed") {
      setRefused(true);
      setMessage(
        counterRefusals.includes(error.hint ?? "")
          ? error.message
          : "We could not confirm that the offer was marked used. Check your connection and try again.",
      );
      return;
    }
    await load();
    if (!error) onMarked();
    setMessage(
      error
        ? "That offer is no longer open. The list is up to date now."
        : `${claim.offer_title} for ${claim.guardian_name} is marked as used.`,
    );
    // The button that was pressed is gone; keep focus in the section.
    heading.current?.focus();
  }

  if (denied || (!rows && !failed)) return null;
  return (
    <section className="redemptionRecent" aria-label={title}>
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      <p>
        Mark an offer used once the customer gets it. You see the code after
        that.
      </p>
      <FormStatus message={message} isError={refused} />
      {rows?.length === 0 && <p>No one has claimed an offer yet.</p>}
      {!!rows?.length && (
        <ul>
          {rows.map((claim) => (
            <ClaimedOfferCard
              key={claim.claim_id}
              claim={claim}
              busy={busy}
              onMark={() => void mark(claim)}
            />
          ))}
        </ul>
      )}
      {failed ? (
        <p role="status">
          Claimed offers could not load.{" "}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void load(rows?.at(-1))}
          >
            Retry
          </Button>
        </p>
      ) : (
        more && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => void load(rows?.at(-1))}
          >
            Load older
          </Button>
        )
      )}
    </section>
  );
}

/** Shown for the businesses the signed-in person can manage. */
export function ClaimedOffers({
  refreshKey,
  onMarked,
}: {
  refreshKey: number;
  onMarked: () => void;
}) {
  const [businesses, setBusinesses] = useState<{ id: string; name: string }[]>(
    [],
  );
  useEffect(() => {
    let current = true;
    void (async () => {
      const userId = (await supabase?.auth.getSession())?.data.session?.user.id;
      if (!userId) return;
      const { orgs } = await loadCatalogOrganizations(userId);
      if (current)
        setBusinesses(
          orgs
            .filter(({ role }) => managerRoles.includes(role))
            .map(({ id, public_name }) => ({ id, name: public_name })),
        );
      // Without the membership read there is nothing to list here.
    })().catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  return (
    <div id="claimed-offers">
      {businesses.map(({ id, name }) => (
        <ClaimedList
          key={id}
          organizationId={id}
          title={
            businesses.length > 1
              ? `Claimed offers at ${name}`
              : "Claimed offers"
          }
          refreshKey={refreshKey}
          onMarked={onMarked}
        />
      ))}
    </div>
  );
}
