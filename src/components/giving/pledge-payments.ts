// Issue 607: a business's recorded pledge payments for one statement month.
// Pure rules; the database checks every payment and step again.
import type { Database } from "../../../supabase/types/database";
import { supabase } from "../../lib/supabase";

type Tables = Database["public"]["Tables"];
export type PledgePayment = Pick<
  Tables["partner_giveback_payments"]["Row"],
  | "id"
  | "partner_organization_id"
  | "donation_recipient_id"
  | "amount_minor"
  | "paid_on"
  | "evidence_reference"
> & { step: PaymentStep };

export const stepText = {
  paid_to_giving_partner: "Paid to Every.org",
  granted: "Sent on to the shelter’s charity",
  confirmed_by_recipient: "Received, confirmed by the charity",
  voided: "Removed",
} as const;
export type PaymentStep = keyof typeof stepText;

/** The steps an administrator can record next. A confirmed payment is final. */
export const nextSteps = (step: PaymentStep): PaymentStep[] =>
  step === "paid_to_giving_partner"
    ? ["granted", "voided"]
    : step === "granted"
      ? ["confirmed_by_recipient", "voided"]
      : [];

/** "12.50" or "$1,012.50" to whole cents; null when it is not an amount. */
export function parseCents(text: string) {
  const match = /^\$?(\d{1,3}(?:,\d{3})+|\d{1,7})(?:\.(\d{1,2}))?$/.exec(
    text.trim(),
  );
  if (!match) return null;
  return (
    Number(match[1].replaceAll(",", "")) * 100 +
    Number((match[2] ?? "").padEnd(2, "0"))
  );
}

export type PaymentForm = { amount: string; paidOn: string; proof: string };

export function paymentProblems(
  form: PaymentForm,
  outstandingMinor: number,
  today: string,
) {
  const problems: Partial<Record<keyof PaymentForm, string>> = {};
  const cents = parseCents(form.amount);
  if (!cents) problems.amount = "Enter an amount, such as 12.50.";
  else if (cents > outstandingMinor)
    problems.amount = "That is more than what is still owed.";
  if (!form.paidOn) problems.paidOn = "Enter the date you paid.";
  else if (form.paidOn > today)
    problems.paidOn = "The date can’t be in the future.";
  if (!form.proof.trim())
    problems.proof = "Enter the receipt or transfer number.";
  return problems;
}

/** The month's payments with the latest step of each. */
export async function loadPayments(month: string, organizationId?: string) {
  let query = supabase!
    .from("partner_giveback_payments")
    .select(
      "id,partner_organization_id,donation_recipient_id,amount_minor,paid_on,evidence_reference,partner_giveback_payment_events(id,event_type)",
    )
    .eq("statement_month", `${month}-01`)
    .eq("is_demo", false)
    .order("created_at");
  if (organizationId)
    query = query.eq("partner_organization_id", organizationId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map(
    ({
      partner_giveback_payment_events: events,
      ...payment
    }): PledgePayment => ({
      ...payment,
      step: (events.reduce<(typeof events)[number] | undefined>(
        (last, event) => (!last || event.id > last.id ? event : last),
        undefined,
      )?.event_type ?? "paid_to_giving_partner") as PaymentStep,
    }),
  );
}
