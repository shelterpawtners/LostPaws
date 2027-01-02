import { useCallback, useEffect, useRef, useState } from "react";
import type { Database } from "../../supabase/types/database";
import { Badge, Button, Field } from "../design/ui";
import type { BadgeTone } from "../design/ui/Badge";
import { loadCatalogOrganizations } from "../lib/business-catalog";
import { benefitDescription } from "../lib/offer-benefits";
import { supabase } from "../lib/supabase";
import { Facts } from "./workspace/Facts";
import { RecordList } from "./workspace/RecordList";
import type { Column, SavedView } from "./workspace/grid";
import { counterRefusals } from "./redemption-refusals";
import "./workspace/workspace.css";

export type ClaimedOffer =
  Database["public"]["Functions"]["business_offer_claims"]["Returns"][number];

/** The server's largest page; search and filters need every row loaded. */
const pageSize = 100;
const rowLimit = 2000;
const managerRoles = ["owner", "administrator", "publisher"];

const states: Record<string, { label: string; tone: BadgeTone }> = {
  claimed: { label: "Open", tone: "info" },
  expired: { label: "Expired", tone: "neutral" },
  redeemed: { label: "Used", tone: "success" },
  reversed: { label: "Reversed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  disputed: { label: "Disputed", tone: "warning" },
};
const stateLabel = (claim: ClaimedOffer) =>
  states[claim.display_state]?.label ?? claim.display_state;

/** A sortable local date for the grid; empty when there is none. */
const isoDay = (value: string | null) =>
  value ? new Date(value).toLocaleDateString("en-CA") : "";
const day = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-US", { dateStyle: "medium" })
    : "";

const dateColumn = (
  id: string,
  label: string,
  at: (claim: ClaimedOffer) => string | null,
): Column<ClaimedOffer> => ({
  id,
  label,
  value: (claim) => isoDay(at(claim)),
  render: (claim) => day(at(claim)),
});

export const claimColumns: Column<ClaimedOffer>[] = [
  { id: "customer", label: "Customer", value: (c) => c.guardian_name ?? "" },
  { id: "pet", label: "Pet", value: (c) => c.pet_name ?? "" },
  {
    id: "petType",
    label: "Pet type",
    // Typed by people, so "dog" and "Dog" are one choice.
    value: (c) => {
      const type = (c.pet_species ?? "").trim().toLowerCase();
      return type.charAt(0).toUpperCase() + type.slice(1);
    },
    filter: true,
  },
  {
    id: "certified",
    label: "Certified",
    value: (c) => (c.certified ? "Yes" : "No"),
    filter: true,
  },
  { id: "offer", label: "Offer", value: (c) => c.offer_title, filter: true },
  {
    id: "status",
    label: "Status",
    value: stateLabel,
    render: (c) => (
      <Badge tone={states[c.display_state]?.tone ?? "neutral"}>
        {stateLabel(c)}
      </Badge>
    ),
  },
  dateColumn("claimed", "Claimed", (c) => c.claimed_at),
  dateColumn("useBy", "Use by", (c) => c.expires_at),
  dateColumn("usedOn", "Used on", (c) => c.redeemed_at),
  // The server sends a code only after it was used.
  { id: "code", label: "Code", value: (c) => c.redeem_code ?? "" },
];

export const claimViews: SavedView<ClaimedOffer>[] = [
  { id: "open", label: "Open", match: (c) => c.display_state === "claimed" },
  { id: "used", label: "Used", match: (c) => c.display_state === "redeemed" },
  { id: "all", label: "All", match: () => true },
];

type Checked =
  Database["public"]["Functions"]["validate_redemption_code"]["Returns"][number];

/** The customer's code is what shows they are at the counter. */
function RedeemClaim({
  claim,
  onDone,
}: {
  claim: ClaimedOffer;
  onDone: (message: string) => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [match, setMatch] = useState<Checked>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const who = claim.guardian_name;

  async function run(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      await work();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const refusal = (error: { hint?: string; message: string }) =>
    error.hint === "too_many_attempts" ||
    counterRefusals.includes(error.hint ?? "")
      ? error.message
      : "We could not reach the server. Check your connection and try again.";

  const check = () =>
    run(async () => {
      if (!supabase || !code.trim()) return;
      const { data, error } = await supabase.rpc("validate_redemption_code", {
        p_code: code.trim(),
      });
      if (error) return setMessage(refusal(error));
      const found = data?.[0];
      if (!found)
        return setMessage(
          "That code did not work. Ask the customer to open their code again.",
        );
      if (found.claim_id !== claim.claim_id)
        return setMessage(
          `That code is for a different claim: ${found.offer_title}. Pick that claim, or use the code box at the top of the page.`,
        );
      setMatch(found);
    });

  const mark = () =>
    run(async () => {
      if (
        !supabase ||
        !window.confirm(
          `Mark ${claim.offer_title} for ${who} as used? The code can’t be used again.`,
        )
      )
        return;
      const { error } = await supabase.rpc("confirm_redemption", {
        p_code: code.trim(),
        p_location_id: null,
        p_attribution: {},
      });
      if (error) {
        setMatch(undefined);
        return setMessage(
          error.hint === "code_invalid"
            ? "That code is no longer open. Check it again."
            : refusal(error),
        );
      }
      await onDone(`${claim.offer_title} for ${who} is marked as used.`);
    });

  return (
    <form
      className="redemptionPick"
      onSubmit={(event) => {
        event.preventDefault();
        void check();
      }}
    >
      <Field label="Customer’s code" help="Ask the customer to show it.">
        <input
          value={code}
          disabled={busy}
          onChange={(event) => {
            setCode(event.target.value);
            setMatch(undefined);
            setMessage("");
          }}
          autoCapitalize="characters"
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="go"
        />
      </Field>
      {!match && (
        <Button type="submit" disabled={busy || !code.trim()}>
          Check code
        </Button>
      )}
      <p role="status" aria-live="polite">
        {match ? "Code matches. Give the offer, then mark it used." : message}
      </p>
      {match && (
        <>
          {benefitDescription(match.benefit) && (
            <p className="redemptionBenefit">
              <span>Give the customer</span>{" "}
              <strong>{benefitDescription(match.benefit)}</strong>
            </p>
          )}
          <Button
            type="button"
            variant="publish"
            disabled={busy}
            onClick={() => void mark()}
          >
            Mark as used
          </Button>
        </>
      )}
    </form>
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
  const [capped, setCapped] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [denied, setDenied] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const linked = useRef(window.location.hash === "#claimed-offers");

  const load = useCallback(async () => {
    if (!supabase) return;
    const all: ClaimedOffer[] = [];
    let page: ClaimedOffer[] = [];
    do {
      const last = all.at(-1);
      const { data, error } = await supabase.rpc("business_offer_claims", {
        p_organization_id: organizationId,
        p_limit: pageSize,
        ...(last && {
          p_before: last.claimed_at,
          p_before_claim_id: last.claim_id,
        }),
      });
      setDenied(error?.code === "42501");
      setFailed(Boolean(error));
      if (error) return;
      page = data ?? [];
      all.push(...page);
    } while (page.length === pageSize && all.length < rowLimit);
    setRows(all);
    setCapped(page.length === pageSize);
  }, [organizationId]);
  useEffect(() => void load(), [load, refreshKey]);
  useEffect(() => {
    if (!rows || !linked.current) return;
    linked.current = false;
    heading.current?.focus();
  }, [rows]);

  if (denied) return null;
  return (
    <section className="redemptionRecent redemptionClaims" aria-label={title}>
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {failed && (
        <p role="status">
          Claimed offers could not load.{" "}
          <Button type="button" variant="ghost" size="sm" onClick={load}>
            Retry
          </Button>
        </p>
      )}
      {!rows && !failed && <p role="status">Loading claimed offers…</p>}
      {rows && (
        <>
          <p>
            Find the customer, open their row and check their code. Only claims
            on this business’s offers are listed.
          </p>
          {capped && <p>Showing the newest {rows.length} claims.</p>}
          <div className="workspace workspace--bare">
            <RecordList
              label={title}
              rows={rows}
              rowId={(claim) => claim.claim_id}
              rowName={(claim) =>
                `${claim.guardian_name}, ${claim.offer_title}`
              }
              columns={claimColumns}
              views={claimViews}
              selectedId={selected}
              onSelect={(id) => {
                setSelected(id);
                setDone("");
              }}
              panelStatus={done}
              csvName={`claims-${organizationId}`}
              exportable={false}
              emptyText="No one has claimed an offer yet."
              panel={(claim) => (
                <>
                  <Facts
                    items={claimColumns
                      .slice(1)
                      .map((c) => [
                        c.label,
                        c.render?.(claim) ?? c.value(claim),
                      ])}
                  />
                  {claim.display_state === "claimed" && (
                    <RedeemClaim
                      claim={claim}
                      onDone={async (message) => {
                        await load();
                        setDone(message);
                        onMarked();
                      }}
                    />
                  )}
                </>
              )}
            />
          </div>
        </>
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
