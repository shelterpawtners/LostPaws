import { useEffect, useState } from "react";
import { Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import {
  giveBackCostLine,
  giveBackDisclosure,
  parseGiveBack,
  type GiveBackInput,
} from "../../lib/giveback";
import "./Giving.css";

type Recipient = {
  id: string;
  public_name: string;
  designation: string | null;
};

/** Every authorized recipient is paid through Every.org (GB 1A; enforced in the database). */
const givingPartnerName = "Every.org";

export function detroitToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Detroit",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Read the step's fields back out of the builder form. */
export function giveBackInputFrom(form: FormData): GiveBackInput {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  return {
    amount: text("giveAmount"),
    cap: text("giveCap"),
    recipientId: text("giveRecipient"),
    startsOn: text("giveStarts"),
    endsOn: text("giveEnds"),
  };
}

/**
 * Reward builder step 5 while givingCommitmentsEnabled is on (GB-2, issue 581).
 * Optional: leaving the amount empty means no give-back. Recipients come only
 * from list_giveback_recipients (written authorization; no default, 4A). The
 * preview is the exact 5A disclosure Guardians will read.
 */
export function GiveBackStep({ businessName }: { businessName: string }) {
  const [recipients, setRecipients] = useState<Recipient[]>();
  const [failed, setFailed] = useState(false);
  const [input, setInput] = useState<GiveBackInput>({
    amount: "",
    cap: "",
    recipientId: "",
    startsOn: detroitToday(),
    endsOn: "",
  });

  useEffect(() => {
    let current = true;
    if (!supabase) {
      setFailed(true);
      return;
    }
    void supabase.rpc("list_giveback_recipients").then(({ data, error }) => {
      if (!current) return;
      setFailed(!!error);
      setRecipients((data as Recipient[] | null) ?? []);
    });
    return () => {
      current = false;
    };
  }, []);

  return (
    <GiveBackFields
      businessName={businessName}
      recipients={failed ? null : recipients}
      input={input}
      onChange={(key, value) =>
        setInput((previous) => ({ ...previous, [key]: value }))
      }
    />
  );
}

/** The step's view; pure, so it renders the same on the server and in tests. */
export function GiveBackFields({
  businessName,
  recipients,
  input,
  onChange,
}: {
  businessName: string;
  /** undefined while loading, null when the list could not be read. */
  recipients: Recipient[] | null | undefined;
  input: GiveBackInput;
  onChange: (key: keyof GiveBackInput, value: string) => void;
}) {
  const set = (key: keyof GiveBackInput) => (value: string) =>
    onChange(key, value);

  if (recipients === null)
    return (
      <p role="status">
        We couldn’t load the list of recipients. You can publish your reward and
        add a give-back later.
      </p>
    );
  if (!recipients) return <p role="status">Loading recipients…</p>;
  if (recipients.length === 0)
    return (
      <p>
        No shelter or rescue partner has agreed to receive gifts yet, so there’s
        nothing to set up. Donations coming soon. Skipping this step doesn’t
        change your reward.
      </p>
    );

  const parsed = parseGiveBack(input);
  const recipient = recipients.find(({ id }) => id === input.recipientId);
  const terms = parsed.ok ? parsed.terms : null;
  const disclosure =
    terms && recipient
      ? giveBackDisclosure({
          partnerName: businessName,
          amountMinor: terms.amount_minor,
          monthlyCapMinor: terms.monthly_cap_minor,
          startsOn: terms.starts_on,
          endsOn: terms.ends_on,
          recipientName: recipient.public_name,
          recipientDesignation: recipient.designation,
          givingPartnerName,
        })
      : null;

  return (
    <div className="giveBackStep">
      <p>
        Pledge a fixed amount for each ShelterCARD reward a Guardian uses. You
        pay it monthly to {givingPartnerName} by bank transfer. ShelterPawtners
        never handles the money. Leave the amount empty to skip.
      </p>
      <div className="giveBackFields">
        <Field
          label="Amount per reward used"
          help="In dollars, for example 1 or 0.50."
        >
          <input
            name="giveAmount"
            inputMode="decimal"
            autoComplete="off"
            value={input.amount}
            onChange={(event) => set("amount")(event.target.value)}
          />
        </Field>
        <Field label="Monthly cap" help="The most you’ll give in one month.">
          <input
            name="giveCap"
            inputMode="decimal"
            autoComplete="off"
            value={input.cap}
            onChange={(event) => set("cap")(event.target.value)}
          />
        </Field>
        <Field
          label="Who receives the gift"
          help="Only partners that have agreed in writing are listed."
        >
          <select
            name="giveRecipient"
            value={input.recipientId}
            onChange={(event) => set("recipientId")(event.target.value)}
          >
            <option value="">Choose a recipient</option>
            {recipients.map(({ id, public_name, designation }) => (
              <option key={id} value={id}>
                {designation ? `${public_name} ${designation}` : public_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Starts">
          <input
            name="giveStarts"
            type="date"
            value={input.startsOn}
            onChange={(event) => set("startsOn")(event.target.value)}
          />
        </Field>
        <Field label="Ends" help="Up to one year after it starts.">
          <input
            name="giveEnds"
            type="date"
            value={input.endsOn}
            onChange={(event) => set("endsOn")(event.target.value)}
          />
        </Field>
      </div>
      {!parsed.ok && input.amount && (
        <p className="giveBackProblem">{parsed.problem}</p>
      )}
      {disclosure && terms && (
        <section
          className="giveBackPreview"
          aria-label="What Guardians will read"
        >
          <h3>What Guardians will read</h3>
          <p>
            <strong>{disclosure.lead}</strong> {disclosure.body}
          </p>
          <p className="giveBackCost">
            {giveBackCostLine(terms.monthly_cap_minor)}
          </p>
        </section>
      )}
    </div>
  );
}
