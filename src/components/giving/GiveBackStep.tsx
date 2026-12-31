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
  heroChoice,
  giveBackLimits,
  latestPledgeEnd,
  parsePercentBps,
  parseShelterDonation,
  parseTypicalSale,
  pledgeFor,
  pledgeImpactLine,
  pledgeIntro,
  pledgeLimits,
  pledgeStatusLine,
  pledgeTiles,
  suggestedPledgeBps,
  type PartnerPledge,
  type ShelterDonationInput,
} from "../../lib/giveback";
import { OfferPledge, pledgeForOffer } from "./PartnerPledges";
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
    covered: text("giveCovered"),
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
  /** Once the business types a sale, it stops following the offer's price. */
  typicalTouched: boolean;
  /** Once the business types a cap, it stops following the suggestion. */
  capTouched: boolean;
  /** "default" uses the account default; "other" picks a shelter, or leaves it to the Guardian. */
  recipientMode: "default" | "other";
};

export function initialDonationState(
  today = detroitToday(),
): ShelterDonationState {
  return {
    typicalSale: "",
    choice: String(suggestedPledgeBps),
    customPercent: "",
    cap: "",
    recipientId: "",
    makeDefault: "",
    startsOn: today,
    endsOn: addDays(addMonths(today, 6), -1),
    estimate: String(defaultRewardsPerMonth),
    typicalTouched: false,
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
  const estimate = rewardsPerMonth(next.estimate);
  const pledge = typical === null ? null : pledgeFor(typical, next);
  if (!pledge || estimate === null) return next;
  return {
    ...next,
    cap: centsText(suggestedCapMinor(pledge.amount, estimate)),
  };
}

/**
 * The shelter pledge every offer carries (issue 607, D-062), while
 * givingCommitmentsEnabled is on: reward builder step 5 and the pledge dialog in
 * Manage offers. Shelters come only from list_giveback_recipients (written
 * authorization; no default, 4A). The preview is the exact 5A disclosure
 * Guardians will read.
 */
export function GiveBackStep({
  businessName,
  organizationId,
  offerId,
  typicalSale = "",
  replacing = false,
}: {
  businessName: string;
  organizationId: string;
  /** The offer being edited, once it is saved. */
  offerId?: string;
  /** The offer's own price, as the starting typical sale. */
  typicalSale?: string;
  /** Set a new pledge even when one is running (Manage offers). */
  replacing?: boolean;
}) {
  const [running, setRunning] = useState<PartnerPledge[]>();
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

  // A pledge that already covers the offer is shown, not asked for again.
  useEffect(() => {
    if (replacing) return;
    let current = true;
    void supabase
      ?.rpc("partner_giveback_pledges", { p_organization_id: organizationId })
      .then(({ data, error }) => {
        if (current && !error && Array.isArray(data))
          setRunning(data as PartnerPledge[]);
      });
    return () => {
      current = false;
    };
  }, [organizationId, replacing]);

  useEffect(() => {
    if (parseTypicalSale(typicalSale) === null) return;
    setState((previous) =>
      previous.typicalTouched ? previous : withCap(previous, { typicalSale }),
    );
  }, [typicalSale]);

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

  const covering = running && pledgeForOffer(running, offerId ?? "");
  if (covering)
    return (
      <section className="shelterDonation" aria-labelledby="sd-title">
        <input type="hidden" name="giveCovered" value="on" />
        <h3 id="sd-title">
          {covering.offer_id
            ? "This offer has its pledge"
            : "Your pledge for all rewards covers this offer"}
        </h3>
        <OfferPledge pledge={covering} />
        <p>To change it, choose “Change pledge” in Manage offers.</p>
      </section>
    );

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
  const listed = recipients ?? [];
  return (
    <section className="shelterDonation" aria-labelledby="sd-title">
      <div className="sdHead">
        <span className="sdIcon" aria-hidden="true">
          <HandHeart />
        </span>
        <div>
          <h3 id="sd-title">Shelter pledge</h3>
          <p>{pledgeIntro}</p>
          <p>
            You set it up once. Nobody enters sale amounts at the counter. The
            gift is recommended for the shelter on the pet’s ShelterCARD. When
            the card has none, you choose the shelter or let the Guardian pick.
          </p>
        </div>
      </div>
      {recipients === undefined ? (
        <p role="status">Loading shelters and rescues…</p>
      ) : (
        <DonationFields
          businessName={businessName}
          defaultRecipient={
            defaultRecipient &&
            listed.some(({ id }) => id === defaultRecipient.id)
              ? defaultRecipient
              : null
          }
          recipients={listed}
          unavailable={recipients === null}
          state={state}
          onChange={onChange}
        />
      )}
    </section>
  );
}

function DonationFields({
  businessName,
  defaultRecipient,
  recipients,
  unavailable,
  state,
  onChange,
}: {
  businessName: string;
  defaultRecipient: DefaultRecipient | null;
  recipients: Recipient[];
  /** The list could not be read. */
  unavailable: boolean;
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
  const pledge = typicalMinor !== null ? pledgeFor(typicalMinor, state) : null;
  const estimate = rewardsPerMonth(state.estimate);
  const recipient = recipients.find(({ id }) => id === state.recipientId);
  const parsed = parseShelterDonation(state);
  const terms = parsed.ok ? parsed.terms : null;
  const cap = parseTypicalSale(state.cap);
  const disclosure =
    terms && (recipient || !state.recipientId)
      ? giveBackDisclosure({
          partnerName: businessName,
          amountMinor: terms.amount_minor,
          monthlyCapMinor: terms.monthly_cap_minor,
          startsOn: terms.starts_on,
          endsOn: terms.ends_on,
          recipientName: recipient?.public_name ?? null,
          recipientDesignation: recipient?.designation ?? null,
          givingPartnerName,
        })
      : null;
  const tileAmount = (choice: string) => {
    const each =
      typicalMinor !== null
        ? pledgeFor(typicalMinor, {
            choice,
            customPercent: state.customPercent,
          })
        : null;
    const amount = each && `${formatUsdCents(each.amount)} per reward`;
    if (choice === heroChoice)
      return ["$5 or 5%, whichever is more", amount].filter(Boolean).join(": ");
    return amount || "of a typical sale, $1 or more";
  };
  const customBps = parsePercentBps(state.customPercent);
  const touched = state.typicalTouched || state.capTouched;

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
          onChange={(event) =>
            onChange({ typicalSale: event.target.value, typicalTouched: true })
          }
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
                aria-label={`${formatPercentBps(tile)}, ${tileAmount(String(tile))}${tile === suggestedPledgeBps ? ", suggested" : ""}`}
                checked={state.choice === String(tile)}
                onChange={() => onChange({ choice: String(tile) })}
              />
              <span className="sdTilePct">{formatPercentBps(tile)}</span>
              <span className="sdTileAmt">{tileAmount(String(tile))}</span>
              {tile === suggestedPledgeBps && (
                <Badge tone="success" className="sdTileBadge">
                  Suggested
                </Badge>
              )}
            </label>
          ))}
          <label className="sdTile">
            <input
              type="radio"
              name="givePercent"
              value={heroChoice}
              aria-label={`Hero Pawtner, ${tileAmount(heroChoice)}`}
              checked={state.choice === heroChoice}
              onChange={() => onChange({ choice: heroChoice })}
            />
            <span className="sdTilePct">Hero</span>
            <span className="sdTileAmt">{tileAmount(heroChoice)}</span>
          </label>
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
                ? tileAmount("custom")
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
        unavailable={unavailable}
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
        {pledge && estimate !== null
          ? pledgeImpactLine({
              rewardsPerMonth: estimate,
              amountMinor: pledge.amount,
              monthlyCapMinor: cap !== null && cap > 0 ? cap : null,
              recipientName: recipient?.public_name ?? null,
            })
          : "Enter a typical sale to see what you’d pledge each month."}
      </p>
      {pledge?.hero && (
        <p className="sdFine">
          This is a Hero Pawtner pledge: $5 or 5% of the sale, whichever is
          more.
        </p>
      )}
      {pledge?.raised && !pledge.hero && (
        <p className="sdFine">
          {`${formatPercentBps(pledge.bps)} of this sale is less than $1, so you pledge the $1 minimum.`}
        </p>
      )}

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
            {`Saved as ${formatUsdCents(terms.amount_minor)} for each reward used, from ${formatPercentBps(terms.pledge_percent_bps)} of a ${formatUsdMinor(terms.typical_sale_minor)} sale. Nothing is charged now. ShelterPawtners never holds the money.`}
          </p>
        </section>
      )}
    </div>
  );
}

/**
 * Where this reward's gift goes (GB-3, issue 695). With an account default, the
 * business confirms it or picks another shelter or rescue for this reward.
 * Without one, it picks a shelter, or leaves it to the Guardian (the default).
 */
export function RecipientChoice({
  defaultRecipient,
  recipients,
  unavailable = false,
  state,
  onChange,
}: {
  defaultRecipient: DefaultRecipient | null;
  recipients: Recipient[];
  unavailable?: boolean;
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
      help={
        unavailable
          ? "We couldn’t load the list, so for now the Guardian picks."
          : "Used when a pet’s card has no shelter. Only shelters and rescues that have agreed in writing are listed."
      }
    >
      <select
        name="giveRecipient"
        value={state.recipientId}
        onChange={(event) => onChange({ recipientId: event.target.value })}
      >
        <option value="">Let the Guardian pick</option>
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
