import type { ReactNode } from "react";
import { Badge } from "../../design/ui";
import { calendarDay } from "../../lib/detroit-month";
import { formatUsdMinor } from "../../lib/giveback";
import { stepText, type PledgePayment } from "./pledge-payments";

const tones = {
  paid_to_giving_partner: "info",
  granted: "info",
  confirmed_by_recipient: "success",
  voided: "neutral",
} as const;

/** Recorded payments and how far each one got. */
export function PaymentList({
  payments,
  nameOf,
  actions,
}: {
  payments: PledgePayment[];
  nameOf: (payment: PledgePayment) => string;
  actions?: (payment: PledgePayment) => ReactNode;
}) {
  return (
    <ul className="pledgePayments">
      {payments.map((payment) => (
        <li key={payment.id}>
          <p>
            <strong>{formatUsdMinor(payment.amount_minor)}</strong>{" "}
            {nameOf(payment)}{" "}
            <Badge tone={tones[payment.step]}>{stepText[payment.step]}</Badge>
          </p>
          <p>
            Paid {calendarDay(payment.paid_on)} · {payment.evidence_reference}
          </p>
          {actions?.(payment)}
        </li>
      ))}
    </ul>
  );
}
