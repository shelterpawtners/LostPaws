import { useEffect, useState } from "react";
import { HandHeart } from "lucide-react";
import { Badge, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import {
  addDays,
  addMonths,
  chosenBps,
  formatPercentBps,
  formatUsdCents,
  formatUsdMinor,
  giveBackCostLine,
  giveBackDisclosure,
  giveBackInvitation,
  giveBackLimits,
  latestPledgeEnd,
  parsePercentBps,
  parseShelterDonation,
  parseTypicalSale,
  pledgeAmountMinor,
  pledgeImpactLine,
  pledgeLimits,
  pledgeStatusLine,
  pledgeTiles,
  smallestPledge,
  suggestedPledgeBps,
  type ShelterDonationInput,
} from "../../lib/giveback";
import "./Giving.css";

type Recipient = {
  id: string;
  public_name: string;
  designation: string | null;
};

/** The Pawtner's default shelter or rescue (GB-3, issue 695). A pre-selection only. */
export type DefaultRecipient = Recipient & { listing_id: string | null };

function recipientLabel({ public_name, designation }: Recipient) {
  return designation ? `${public_name} ${designation}` : public_name;
}

/** Every authorized recipient is paid through Every.org (GB 1A; enforced in the database). */
const givingPartnerName = "Every.org";

/** The estimate the impact line starts from; the business can change it. */
const defaultRewardsPerMonth = 20;

export function detroitToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Detroit",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Read the step's fields back out of the builder form. */
export function giveBackInputFrom(form: FormData): ShelterDonationInput {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  return {
    on: text("giveOn"),
    typicalSale: text("giveTypical"),
    choice: text("givePercent"),
    customPercent: text("giveCustom"),
    cap: text("giveCap"),
    recipientId: text("giveRecipient"),
    makeDefault: text("giveMakeDefault"),
    startsOn: text("giveStarts"),
    endsOn: text("giveEnds"),
  };
}

export type ShelterDonationState = ShelterDonationInput & {
  /** Rewards a month the business expects; for the impact line only, never saved. */
  estimate: string;
  /** Once the business types a cap, it stops following the suggestion. */
  capTouched: boolean;
  /** "default" sends this reward's gift to the account default; "other" picks another. */
  recipientMode: "default" | "other";
};

export function initialDonationState(
  today = detroitToday(),
): ShelterDonationState {
  return {
    on: "",
    typicalSale: "",
    choice: String(suggestedPledgeBps),
    customPercent: "",
    cap: "",
    recipientId: "",
    makeDefault: "",
    startsOn: today,
    endsOn: addDays(addMonths(today, 6), -1),
    estimate: String(defaultRewardsPerMonth),
    capTouched: false,
    recipientMode: "other",
  };
}

/** Whole rewards a month for the estimate, 1 to 10,000. */
function rewardsPerMonth(text: string) {
  const value = /^\d{1,5}$/.test(text.trim()) ? Number(text) : NaN;
  return value >= 1 && value <= 10_000 ? value : null;
}

/** The cap that covers the estimate, within the database limits. */
export function suggestedCapMinor(amountMinor: number, estimate: number) {
  return Math.min(
    Math.max(amountMinor * estimate, amountMinor),
    giveBackLimits.maxCapMinor,
  );
}

function centsText(minor: number) {
  return minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100);
}

/** Apply a change; an untouched cap keeps following the suggestion. */
export function withCap(
  previous: ShelterDonationState,
  patch: Partial<ShelterDonationState>,
): ShelterDonationState {
  const next = { ...previous, ...patch };
  if ("cap" in patch) return { ...next, capTouched: true };
  if (next.capTouched) return next;
  const typical = parseTypicalSale(next.typicalSale);
  const bps = chosenBps(next);
  const estimate = rewardsPerMonth(next.estimate);
  if (typical === null || bps === null || estimate === null) return next;
  const amount = pledgeAmountMinor(typical, bps);
  return amount < 1
    ? next
    : { ...next, cap: centsText(suggestedCapMinor(amount, estimate)) };
}

/**
 * Reward builder step 5, "Shelter donation", while givingCommitmentsEnabled is
 * on (GB-2, issue 583). Optional and off until the business turns it on.
 * Recipients come only from list_giveback_recipients (written authorization;
 * no default, 4A). The preview is the exact 5A disclosure Guardians will read.
 */
export function GiveBackStep({
  businessName,
  organizationId,
}: {
  businessName: string;
  organizationId: string;
}) {
  const [recipients, setRecipients] = useState<Recipient[]>();
  const [fallback, setFallback] = useState<DefaultRecipient | null>(null);
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState<ShelterDonationState>(() =>
    initialDonationState(),
  );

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

  // The account default is pre-selected; the business confirms it on each reward.
  useEffect(() => {
    let current = true;
    if (!supabase || !organizationId) return;
    void supabase
      .rpc("partner_default_recipient", { p_organization_id: organizationId })
      .then(({ data, error }) => {
        const row =
          !error && Array.isArray(data)
            ? (data[0] as
                (DefaultRecipient & { is_authorized: boolean }) | undefined)
            : undefined;
        if (!current || !row?.is_authorized) return;
        setFallback(row);
        setState((previous) =>
          previous.recipientId
            ? previous
            : { ...previous, recipientId: row.id, recipientMode: "default" },
        );
      });
    return () => {
      current = false;
    };
  }, [organizationId]);

  return (
    <GiveBackFields
      businessName={businessName}
      defaultRecipient={fallback}
      recipients={failed ? null : recipients}
      state={state}
      onChange={(patch) => setState((previous) => withCap(previous, patch))}
    />
  );
}

/** The step's view; pure, so it renders the same on the server and in tests. */
export function GiveBackFields({
  businessName,
  defaultRecipient = null,
  recipients,
  state,
  onChange,
}: {
  businessName: string;
  /** The account default, when one is set and still authorized. */
  defaultRecipient?: DefaultRecipient | null;
  /** undefined while loading, null when the list could not be read. */
  recipients: Recipient[] | null | undefined;
  state: ShelterDonationState;
  onChange: (patch: Partial<ShelterDonationState>) => void;
}) {
  const body = () => {
    if (recipients === null)
      return (
        <p role="status">
          We couldn’t load the list of shelters and rescues. You can publish
          your reward and add a shelter donation later.
        </p>
      );
    if (!recipients) return <p role="status">Loading shelters and rescues…</p>;
    if (recipients.length === 0)
      return (
        <p>
          No shelter or rescue has agreed to receive pledges yet, so there’s
          nothing to set up. Donations coming soon. Skipping this step doesn’t
          change your reward.
        </p>
      );
    return (
      <>
        <label className="sdToggle">
          <input
            type="checkbox"
            name="giveOn"
            value="on"
            checked={state.on === "on"}
            onChange={(event) =>
              onChange({ on: event.target.checked ? "on" : "" })
            }
          />
          <span>Pledge a shelter donation with this reward</span>
        </label>
        {state.on === "on" ? (
          <DonationFields
            businessName={businessName}
            defaultRecipient={
              defaultRecipient &&
              recipients.some(({ id }) => id === defaultRecipient.id)
                ? defaultRecipient
                : null
            }
            recipients={recipients}
            state={state}
            onChange={onChange}
          />
        ) : (
          <p className="sdSkip">
            Skipping this step doesn’t change your reward. You can add a shelter
            donation later.
          </p>
        )}
      </>
    );
  };

  return (
    <section className="shelterDonation" aria-labelledby="sd-title">
      <div className="sdHead">
        <span className="sdIcon" aria-hidden="true">
          <HandHeart />
        </span>
        <div>
          <h3 id="sd-title">Shelter donation</h3>
          <p>{giveBackInvitation}</p>
          <p>
            Optional. Pledge 2% to 100% of a typical sale to a local shelter or
            rescue each time a Guardian uses this reward. You set it up once.
            Nobody enters sale amounts at the counter.
          </p>
          <p>
            The gift is recommended for the shelter on the pet’s ShelterCARD, or
            for your chosen recipient when the card has none. The smallest
            pledge is $1 for each reward.
          </p>
        </div>
      </div>
      {body()}
    </section>
  );
}

function perReward(minor: number) {
  const each = `${formatUsdCents(minor)} per reward`;
  return minor < giveBackLimits.minAmountMinor
    ? `${each}, under the $1 minimum`
    : each;
}

function DonationFields({
  businessName,
  defaultRecipient,
  recipients,
  state,
  onChange,
}: {
  businessName: string;
  defaultRecipient: DefaultRecipient | null;
  recipients: Recipient[];
  state: ShelterDonationState;
  onChange: (patch: Partial<ShelterDonationState>) => void;
}) {
  const typical = parseTypicalSale(state.typicalSale);
  const typicalMinor =
    typical !== null &&
    typical >= pledgeLimits.minTypicalMinor &&
    typical <= pledgeLimits.maxTypicalMinor
      ? typical
      : null;
  const bps = chosenBps(state);
  const amount =
    typicalMinor !== null && bps !== null
      ? pledgeAmountMinor(typicalMinor, bps)
      : null;
  const estimate = rewardsPerMonth(state.estimate);
  const recipient = recipients.find(({ id }) => id === state.recipientId);
  const parsed = parseShelterDonation(state);
  const terms = parsed.ok ? parsed.terms : null;
  const cap = parseTypicalSale(state.cap);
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
  const tileAmount = (tileBps: number | null) =>
    typicalMinor !== null && tileBps !== null
      ? perReward(pledgeAmountMinor(typicalMinor, tileBps))
      : "of a typical sale";
  const customBps = parsePercentBps(state.customPercent);
  const belowMinimum =
    amount !== null && amount < giveBackLimits.minAmountMinor;
  const touched =
    state.typicalSale.trim() !== "" &&
    (state.recipientId !== "" || state.capTouched);

  return (
    <div className="sdBody">
      <Field
        label="Typical sale"
        help="What a Guardian usually spends with you, in dollars. You enter it once, here."
      >
        <input
          name="giveTypical"
          inputMode="decimal"
          autoComplete="off"
          placeholder="60"
          value={state.typicalSale}
          onChange={(event) => onChange({ typicalSale: event.target.value })}
        />
      </Field>

      <fieldset className="sdTiles">
        <legend>Pledge for each reward used</legend>
        <div className="sdTileGrid">
          {pledgeTiles.map((tile) => (
            <label
              key={tile}
              className={
                "sdTile" +
                (tile === suggestedPledgeBps ? " sdTileSuggested" : "")
              }
            >
              <input
                type="radio"
                name="givePercent"
                value={String(tile)}
                aria-label={`${formatPercentBps(tile)}, ${tileAmount(tile)}${tile === suggestedPledgeBps ? ", suggested" : ""}`}
                checked={state.choice === String(tile)}
                onChange={() => onChange({ choice: String(tile) })}
              />
              <span className="sdTilePct">{formatPercentBps(tile)}</span>
              <span className="sdTileAmt">{tileAmount(tile)}</span>
              {tile === suggestedPledgeBps && (
                <Badge tone="success" className="sdTileBadge">
                  Suggested
                </Badge>
              )}
            </label>
          ))}
          <label className="sdTile sdTileCustom">
            <input
              type="radio"
              name="givePercent"
              value="custom"
              checked={state.choice === "custom"}
              onChange={() => onChange({ choice: "custom" })}
            />
            <span className="sdTilePct">Custom</span>
            <span className="sdTileAmt">
              {state.choice === "custom" && customBps !== null
                ? tileAmount(customBps)
                : "Your own percentage"}
            </span>
          </label>
        </div>
        {state.choice === "custom" && (
          <div className="sdCustom">
            <Field
              label="Custom percentage"
              help="From 2% to 100% of the typical sale. 100% is a full match."
            >
              <input
                name="giveCustom"
                inputMode="decimal"
                autoComplete="off"
                placeholder="7.5"
                value={state.customPercent}
                onChange={(event) =>
                  onChange({ customPercent: event.target.value })
                }
              />
            </Field>
          </div>
        )}
      </fieldset>

      <RecipientChoice
        defaultRecipient={defaultRecipient}
        recipients={recipients}
        state={state}
        onChange={onChange}
      />

      <div className="sdPair">
        <Field
          label="Rewards you expect a month"
          help="An estimate for the line below. It isn’t saved."
        >
          <input
            name="giveEstimate"
            inputMode="numeric"
            autoComplete="off"
            value={state.estimate}
            onChange={(event) => onChange({ estimate: event.target.value })}
          />
        </Field>
        <Field
          label="Monthly cap"
          help="The most you’ll pledge in one month, in dollars."
        >
          <input
            name="giveCap"
            inputMode="decimal"
            autoComplete="off"
            value={state.cap}
            onChange={(event) => onChange({ cap: event.target.value })}
          />
        </Field>
      </div>

      <div className="sdPair">
        <Field label="Starts">
          <input
            name="giveStarts"
            type="date"
            value={state.startsOn}
            onChange={(event) => onChange({ startsOn: event.target.value })}
          />
        </Field>
        <Field
          label="Ends"
          help={`Up to one year after it starts. We remind you ${pledgeLimits.reminderDays} days before it ends.`}
        >
          <input
            name="giveEnds"
            type="date"
            min={state.startsOn || undefined}
            max={
              /^\d{4}-\d{2}-\d{2}$/.test(state.startsOn)
                ? latestPledgeEnd(state.startsOn)
                : undefined
            }
            value={state.endsOn}
            onChange={(event) => onChange({ endsOn: event.target.value })}
          />
        </Field>
      </div>

      <p className="sdImpact" aria-live="polite">
        {belowMinimum
          ? `${smallestPledge} Choose a bigger percentage.`
          : amount !== null && estimate !== null
            ? pledgeImpactLine({
                rewardsPerMonth: estimate,
                amountMinor: amount,
                monthlyCapMinor: cap !== null && cap > 0 ? cap : null,
                recipientName:
                  recipient?.public_name ?? "your chosen recipient",
              })
            : "Enter a typical sale to see what you’d pledge each month."}
      </p>

      {!parsed.ok && touched && (
        <p className="giveBackProblem" role="alert">
          {parsed.problem}
        </p>
      )}
      {disclosure && terms && (
        <section
          className="giveBackPreview"
          aria-label="What Guardians will read"
        >
          <h4>What Guardians will read</h4>
          <p>
            <strong>{disclosure.lead}</strong> {disclosure.body}
          </p>
          <p className="giveBackCost">
            {giveBackCostLine(terms.monthly_cap_minor)} {pledgeStatusLine}
          </p>
          <p className="sdFine">
            {`Saved as ${formatUsdCents(terms.amount_minor)} for each reward used (${formatPercentBps(terms.pledge_percent_bps)} of ${formatUsdMinor(terms.typical_sale_minor)}). Nothing is charged now. ShelterPawtners never holds the money.`}
          </p>
        </section>
      )}
    </div>
  );
}

/**
 * Where this reward's gift goes (GB-3, issue 695). With an account default, the
 * business confirms it or picks another shelter or rescue for this reward.
 * Without one, it picks a recipient and may save it as the default.
 */
export function RecipientChoice({
  defaultRecipient,
  recipients,
  state,
  onChange,
}: {
  defaultRecipient: DefaultRecipient | null;
  recipients: Recipient[];
  state: ShelterDonationState;
  onChange: (patch: Partial<ShelterDonationState>) => void;
}) {
  const useDefault = !!defaultRecipient && state.recipientMode === "default";
  const picker = (
    <Field
      label={
        defaultRecipient
          ? "Choose the backup shelter or rescue"
          : "Backup shelter or rescue"
      }
      help="Used when a pet’s card has no shelter. Only shelters and rescues that have agreed in writing are listed."
    >
      <select
        name="giveRecipient"
        value={state.recipientId}
        onChange={(event) => onChange({ recipientId: event.target.value })}
      >
        <option value="">Choose a shelter or rescue</option>
        {recipients.map((item) => (
          <option key={item.id} value={item.id}>
            {recipientLabel(item)}
          </option>
        ))}
      </select>
    </Field>
  );
  const saveAsDefault =
    state.recipientId && state.recipientId !== defaultRecipient?.id ? (
      <label className="sdToggle sdMakeDefault">
        <input
          type="checkbox"
          name="giveMakeDefault"
          value="on"
          checked={state.makeDefault === "on"}
          onChange={(event) =>
            onChange({ makeDefault: event.target.checked ? "on" : "" })
          }
        />
        <span>
          {defaultRecipient
            ? "Make this my default shelter for future rewards"
            : "Save this as my default shelter for future rewards"}
        </span>
      </label>
    ) : null;

  if (!defaultRecipient)
    return (
      <>
        {picker}
        {saveAsDefault}
      </>
    );

  return (
    <fieldset className="sdRecipient">
      <legend>Backup shelter for a pet whose card has none</legend>
      <label className="sdChoice">
        <input
          type="radio"
          name="giveRecipientMode"
          value="default"
          checked={useDefault}
          onChange={() =>
            onChange({
              recipientMode: "default",
              recipientId: defaultRecipient.id,
              makeDefault: "",
            })
          }
        />
        <span>
          <strong>Your default: {recipientLabel(defaultRecipient)}</strong>
          <small>Confirm to use it for this reward.</small>
        </span>
      </label>
      <label className="sdChoice">
        <input
          type="radio"
          name="giveRecipientMode"
          value="other"
          checked={!useDefault}
          onChange={() => onChange({ recipientMode: "other", recipientId: "" })}
        />
        <span>
          <strong>A different shelter or rescue</strong>
          <small>Only for this reward, unless you make it your default.</small>
        </span>
      </label>
      {useDefault ? (
        <input type="hidden" name="giveRecipient" value={defaultRecipient.id} />
      ) : (
        <>
          {picker}
          {saveAsDefault}
        </>
      )}
    </fieldset>
  );
}
