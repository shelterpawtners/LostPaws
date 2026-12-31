import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, type BadgeTone } from "../../design/ui";
import { priceText } from "../../lib/offer-price";
import { supabase } from "../../lib/supabase";
import { requestDate } from "../requests/OrganizationAccessRequests";
import { Facts, ReasonedActions } from "../workspace";
import { loadAll } from "./load-all";

export const transactionStateText = {
  claimed: "Claimed",
  redeemed: "Redeemed",
  reversed: "Reversed",
  disputed: "Disputed",
  expired: "Expired",
  cancelled: "Cancelled",
} as const;
export type TransactionState = keyof typeof transactionStateText;

const tones: Record<TransactionState, BadgeTone> = {
  claimed: "info",
  redeemed: "success",
  reversed: "warning",
  disputed: "danger",
  expired: "neutral",
  cancelled: "neutral",
};

/** One row of platform_transactions: a claim and its redemption, if any. */
export type Transaction = {
  claim_id: string;
  redemption_id: string | null;
  offer_id: string;
  offer_title: string;
  organization_id: string;
  business_name: string;
  member_id: string | null;
  member_name: string | null;
  /** Set when shelter staff made the claim for a pet in their care. */
  shelter_name?: string | null;
  pet_name: string | null;
  state: TransactionState;
  claimed_at: string;
  expires_at: string | null;
  redeemed_at: string | null;
  redeemed_by_name: string | null;
  retail_amount_minor: number | null;
  paid_amount_minor: number | null;
  reversed_at: string | null;
  reversal_reason: string | null;
  can_reverse: boolean;
};

export const transactionBadge = (row: Transaction) => (
  <Badge tone={tones[row.state]}>{transactionStateText[row.state]}</Badge>
);
/** A claim can belong to a shelter's pet, with no Guardian. */
export const memberName = (row: Transaction) =>
  row.member_name ??
  (row.member_id ? "Unnamed member" : (row.shelter_name ?? "No Guardian"));
const money = (minor: number | null) =>
  minor == null ? null : priceText(minor);

export function transactionFacts(row: Transaction) {
  return (
    <Facts
      items={[
        [
          "Offer",
          <Link to={`?page=offers&record=${row.offer_id}`}>
            {row.offer_title}
          </Link>,
        ],
        [
          "Business",
          <Link to={`?page=partners&record=${row.organization_id}`}>
            {row.business_name}
          </Link>,
        ],
        [row.shelter_name ? "Claimed for shelter" : "Member", memberName(row)],
        ["Pet", row.pet_name],
        ["Claimed", requestDate(row.claimed_at)],
        ["Code closes", row.expires_at && requestDate(row.expires_at)],
        ["Redeemed", row.redeemed_at && requestDate(row.redeemed_at)],
        ["Redeemed by", row.redeemed_by_name],
        ["Usual price", money(row.retail_amount_minor)],
        ["Paid", money(row.paid_amount_minor)],
        ["Reversed", row.reversed_at && requestDate(row.reversed_at)],
        ["Reversal reason", row.reversal_reason],
      ]}
    />
  );
}

export function ReverseAction({
  row,
  onDone,
}: {
  row: Transaction;
  onDone: (message: string) => void;
}) {
  if (!row.can_reverse || !row.redemption_id) return null;
  return (
    <ReasonedActions
      key={row.claim_id}
      subject={row.offer_title}
      choices={[
        {
          id: "reverse",
          label: "Reverse redemption",
          title: `Reverse the redemption of “${row.offer_title}”`,
          effect:
            "Only for a mistake or a full refund. The record stays, marked as reversed, and the code stays used.",
          variant: "cancel",
          run: (reason) =>
            supabase!.rpc("reverse_redemption", {
              p_redemption_id: row.redemption_id,
              p_reason: reason,
            }),
          done: "The redemption is reversed.",
        },
      ]}
      onDone={onDone}
    />
  );
}

export function useTransactions(args: Record<string, unknown> = {}) {
  const [rows, setRows] = useState<Transaction[]>();
  const [problem, setProblem] = useState("");
  const key = JSON.stringify(args);
  const load = useCallback(async () => {
    try {
      setRows(
        await loadAll<Transaction>("platform_transactions", JSON.parse(key)),
      );
      setProblem("");
    } catch {
      setProblem("Transactions could not be loaded.");
    }
  }, [key]);
  useEffect(() => {
    void load();
  }, [load]);
  return { rows, problem, load };
}

/** The transactions of one partner, offer, member or pet, for any width. */
export function TransactionList(filter: {
  p_organization_id?: string;
  p_offer_id?: string;
  p_member_id?: string;
  p_pet_id?: string;
}) {
  const { rows, problem, load } = useTransactions(filter);
  const [status, setStatus] = useState("");
  return (
    <div className="requestGroup">
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading transactions…</p>}
      {rows?.length === 0 && <p>No claims yet.</p>}
      <ul className="requestPeople" aria-label="Transactions">
        {rows?.map((row) => (
          <li key={row.claim_id}>
            <p>
              <b>{filter.p_offer_id ? memberName(row) : row.offer_title}</b>{" "}
              {transactionBadge(row)}
            </p>
            <p>
              {[
                !filter.p_offer_id && memberName(row),
                row.pet_name,
                `Claimed ${requestDate(row.claimed_at)}`,
                row.redeemed_at && `Redeemed ${requestDate(row.redeemed_at)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {row.reversal_reason && <p>Reversed: {row.reversal_reason}</p>}
            <ReverseAction
              row={row}
              onDone={(message) => {
                setStatus(message);
                void load();
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
