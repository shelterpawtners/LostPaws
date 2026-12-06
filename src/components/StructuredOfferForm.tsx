import { FormStep, FormSteps } from "./FormSteps";
import { ActionButton } from "./ActionButton";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  marketSideNames,
  sortCatalogGroups,
  sortCatalogItems,
  type BusinessCatalog,
  type MarketSide,
} from "../lib/business-catalog";
import {
  applicabilityNames,
  displayOfferDate,
  localOfferDate,
  offerIssueMessage,
  offerOperationFailure,
  rewardForms,
  type DraftPreview,
  type DraftRevision,
  type PublishedOffer,
  type RewardForm,
  type RunOfferOperation,
  type StructuredDraft,
  type StructuredScope,
} from "../lib/structured-offer";
import {
  benefitInputValue,
  defaultApplicability,
  defaultCurrency,
  makeStructuredDraft,
  rewardKindNames,
  rewardKinds,
  type OfferKind,
} from "../lib/structured-offer-form";
import { claimLimitFields } from "../lib/offer-claim-limits";
import { supabase } from "../lib/supabase";
import { FieldHelp } from "./FieldHelp";
import { StructuredOfferPreview } from "./StructuredOfferPreview";

const offerSteps = [
  { id: "required", label: "Required offer details" },
  { id: "optional", label: "Optional offer details" },
];

export type ExistingOfferDraft = DraftRevision & {
  side: MarketSide;
  data: StructuredDraft;
};

export function StructuredOfferForm({
  organizationId,
  catalog,
  sides,
  initial,
  template,
  run,
  reloadDraft,
  finish,
}: {
  organizationId: string;
  catalog: BusinessCatalog;
  sides: MarketSide[];
  initial?: ExistingOfferDraft;
  template?: Pick<ExistingOfferDraft, "side" | "data">;
  run: RunOfferOperation;
  reloadDraft: (versionId: string, side: MarketSide) => void;
  finish: () => void;
}) {
  const initialData = initial?.data ?? template?.data;
  const [endChoice, setEndChoice] = useState(
    initialData?.ends_at ? "date" : initialData?.open_ended ? "open" : "",
  );
  const [eventId, setEventId] = useState(initialData?.event_id ?? "");
  const [events, setEvents] = useState<{ id: string; title: string }[]>([]);
  const [eventRead, setEventRead] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [side, setSide] = useState<MarketSide | "">(
    initial?.side ?? template?.side ?? (sides.length === 1 ? sides[0] : ""),
  );
  const [scope, setScope] = useState<StructuredScope["kind"]>(
    initialData?.scope?.kind ?? "all",
  );
  const [reward, setReward] = useState<RewardForm | "">(
    initialData?.reward_form ?? "",
  );
  const [kind, setKind] = useState<OfferKind | "">(
    initialData?.benefits?.certified?.kind ?? "",
  );
  const [draft, setDraft] = useState<DraftRevision | undefined>(initial);
  const [preview, setPreview] = useState<DraftPreview>();
  const [reconnect, setReconnect] = useState(false);
  const [checkedTerms, setCheckedTerms] = useState(false);
  const [busy, setBusy] = useState<"draft" | "preview" | "publish">();
  const [step, setStep] = useState("required");
  const [formValues, setFormValues] = useState<FormData>();
  const [grouping, setGrouping] = useState(
    initialData?.scope?.kind === "group",
  );
  const [draftStatus, setDraftStatus] = useState("");
  const editor = useRef<HTMLFormElement>(null);
  const formId = useId();
  const [error, setError] =
    useState<ReturnType<typeof offerOperationFailure>>();
  const [published, setPublished] = useState<PublishedOffer>();
  const [rewardPick, setRewardPick] = useState(
    initialData?.benefits?.certified &&
      "free_item_id" in initialData.benefits.certified
      ? (initialData.benefits.certified.free_item_id ?? "")
      : "",
  );
  const request = useRef<{ fingerprint: string; id: string }>(null);
  const pending = useRef(false);
  const previewTitle = useRef<HTMLHeadingElement>(null);
  const responseTitle = useRef<HTMLHeadingElement>(null);
  const failure = useRef<HTMLDivElement>(null);
  const initialScope = initialData?.scope;
  const groups = sortCatalogGroups(
    catalog.groups.filter(
      (group) => group.market_side === side && group.status === "active",
    ),
  );
  const items = sortCatalogItems(
    catalog.items.filter(
      (item) => item.market_side === side && item.status === "active",
    ),
  );
  const canPublish =
    !!preview &&
    (preview.ready ||
      (preview.issues.length > 0 &&
        preview.issues.every(
          (issue) => issue === "merchant_terms_not_acknowledged",
        )));

  useEffect(() => {
    if (preview) previewTitle.current?.focus();
  }, [preview]);
  useEffect(() => {
    if (!supabase) {
      setEventRead("failed");
      return;
    }
    let current = true;
    void supabase
      .from("events")
      .select("id,title")
      .eq("status", "active")
      .not("published_at", "is", null)
      .eq("is_demo", false)
      .order("title")
      .order("id")
      .then(({ data, error }) => {
        if (!current) return;
        setEvents(data ?? []);
        setEventRead(error ? "failed" : "ready");
      });
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => {
    if (published) responseTitle.current?.focus();
  }, [published]);
  useEffect(() => {
    if (error) failure.current?.focus();
  }, [error]);

  useEffect(() => {
    if (editor.current) setFormValues(new FormData(editor.current));
  }, [side, scope, reward, kind, rewardPick, endChoice]);

  const missing = [
    !side && "Select a market side.",
    !String(formValues?.get("title") ?? "").trim() && "Enter an offer title.",
    !String(formValues?.get("summary") ?? "").trim() &&
      "Enter an offer summary.",
    !String(formValues?.get("terms") ?? "").trim() && "Enter merchant terms.",
    side === "pets" &&
      !String(formValues?.get("redemption") ?? "").trim() &&
      "Enter redemption instructions.",
    scope === "group" &&
      !formValues?.get("groupId") &&
      "Choose an active catalog group.",
    scope === "items" &&
      !formValues?.getAll("itemIds").length &&
      "Choose at least one active catalog item.",
    (!reward || !kind) && "Choose a reward form and benefit type.",
  ].filter((item): item is string => Boolean(item));

  if (!missing.length && side && formValues) {
    const required = makeStructuredDraft({
      form: formValues,
      side,
      scopeKind: scope,
      rewardForm: reward,
      benefitKind: kind,
      initial: initialData,
    });
    if ("error" in required) missing.push(required.error);
  }

  function fieldsChanged() {
    if (editor.current) setFormValues(new FormData(editor.current));
    setDraftStatus("");
    if (!error?.stale) setError(undefined);
    setPreview(undefined);
    setCheckedTerms(false);
  }

  async function saveDraft(formElement: HTMLFormElement, withPreview: boolean) {
    if (pending.current || error?.stale) return;
    if (!side) {
      setError({
        message: "Select a market side to save this draft.",
        issues: [],
        stale: false,
      });
      return;
    }
    const form = new FormData(formElement);
    // An untouched existing link survives an unavailable event lookup.
    if (
      initial &&
      eventId &&
      eventId === initialData?.event_id &&
      !events.some(({ id }) => id === eventId)
    )
      form.delete("eventId");
    const result = makeStructuredDraft({
      form,
      side,
      scopeKind: scope,
      rewardForm: reward,
      benefitKind: kind,
      initial: initialData,
      partial: !withPreview,
    });
    if ("error" in result) {
      setError({ message: result.error, issues: [], stale: false });
      return;
    }
    const version = draft;
    pending.current = true;
    setBusy(withPreview ? "preview" : "draft");
    setDraftStatus("");
    setError(undefined);
    setPreview(undefined);
    setCheckedTerms(false);
    try {
      const saved = version
        ? {
            ...version,
            ...(await run("save_structured_offer_draft", {
              p_offer_version_id: version.offer_version_id,
              p_expected_revision: version.draft_revision,
              p_draft: result.draft,
            })),
          }
        : await createDraft(side, result.draft);
      setDraft(saved);
      if (!withPreview) {
        setDraftStatus(
          result.draft.benefits || !reward || !kind
            ? "Draft saved."
            : "Draft saved. Complete the benefit fields to save those changes.",
        );
        return;
      }
      const response = await run("preview_structured_offer", {
        p_offer_version_id: saved.offer_version_id,
      });
      setPreview(response);
      setReconnect(
        response.issues.includes("scope_group_reconnection_required"),
      );
    } catch (problem) {
      setError(offerOperationFailure(problem));
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  }

  function createDraft(marketSide: MarketSide, data: StructuredDraft) {
    const fingerprint = JSON.stringify([marketSide, data]);
    if (request.current?.fingerprint !== fingerprint)
      request.current = { fingerprint, id: crypto.randomUUID() };
    return run("create_structured_offer", {
      p_organization_id: organizationId,
      p_market_side: marketSide,
      p_draft: data,
      p_request_id: request.current.id,
    });
  }

  async function publish() {
    if (
      !draft ||
      !canPublish ||
      !checkedTerms ||
      pending.current ||
      error?.stale
    )
      return;
    pending.current = true;
    setBusy("publish");
    setError(undefined);
    try {
      const versionId = draft.offer_version_id;
      const ack = await run("acknowledge_structured_offer_terms", {
        p_offer_version_id: versionId,
        p_expected_revision: draft.draft_revision,
      });
      setDraft({
        offer_version_id: versionId,
        draft_revision: ack.draft_revision,
      });
      const response = await run("publish_structured_offer", {
        p_offer_version_id: versionId,
        p_expected_revision: ack.draft_revision,
      });
      setPublished(response);
    } catch (problem) {
      const refusal = offerOperationFailure(problem);
      setError(refusal);
      if (refusal.issues.includes("scope_group_reconnection_required"))
        setReconnect(true);
      setCheckedTerms(false);
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  }

  if (published)
    return (
      <section
        className="panel structuredOfferPanel"
        aria-labelledby="publish-result-title"
      >
        <h2 id="publish-result-title" ref={responseTitle} tabIndex={-1}>
          {published.version_status === "scheduled"
            ? "Offer scheduled"
            : "Offer published"}
        </h2>
        <p>{preview?.offer.title}</p>
        {published.version_status === "scheduled" &&
          preview?.offer.starts_at && (
            <p>
              Starts {displayOfferDate(preview.offer.starts_at, "as scheduled")}
              .
            </p>
          )}
        <button type="button" className="btn quiet" onClick={finish}>
          Create another offer
        </button>
      </section>
    );

  return (
    <div className="structuredOfferBuilder">
      <div className="structuredOfferBuilderMain">
        <form
          id={formId}
          className="structuredOfferEditor"
          aria-label="Offer details"
          ref={editor}
          onChange={fieldsChanged}
          noValidate
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void saveDraft(event.currentTarget, true);
          }}
        >
          <FormSteps
            label="Offer builder steps"
            steps={offerSteps}
            current={step}
            onChange={setStep}
            disabled={!!busy}
          />
          <fieldset disabled={!!busy} className="structuredOfferEditorFields">
            <FormStep
              id="required"
              current="required"
              title="Required offer details"
            >
              <div className="structuredOfferFields">
                {" "}
                <section
                  className="panel structuredOfferPanel"
                  aria-labelledby="structured-market-title"
                >
                  <h2 id="structured-market-title">Market side and catalog</h2>
                  {draft && side ? (
                    <p>
                      Market side <strong>{marketSideNames[side]}</strong>
                    </p>
                  ) : (
                    <label>
                      Market side
                      <select
                        required
                        value={side}
                        onChange={(event) => {
                          setSide(event.currentTarget.value as MarketSide | "");
                          setScope("all");
                          setRewardPick("");
                        }}
                      >
                        <option value="">Choose a market side</option>
                        {sides.map((option) => (
                          <option key={option} value={option}>
                            {marketSideNames[option]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <p>The market side is fixed when you first save the offer.</p>
                  {side && (
                    <>
                      <label>
                        Offer scope
                        <select
                          required
                          value={scope}
                          onChange={(event) =>
                            setScope(
                              event.currentTarget
                                .value as StructuredScope["kind"],
                            )
                          }
                        >
                          <option value="all">All items on this side</option>
                          {grouping && (
                            <option value="group">A catalog group</option>
                          )}
                          <option value="items">Selected catalog items</option>
                        </select>
                      </label>
                      <details
                        open={grouping}
                        onToggle={(event) => {
                          const open = event.currentTarget.open;
                          setGrouping(open);
                          if (!open && scope === "group") {
                            setScope("all");
                            fieldsChanged();
                          }
                        }}
                      >
                        <summary>Organize items (optional)</summary>
                        <FieldHelp field="catalog groups">
                          Organize items into a group when the same offer needs
                          to apply to them together.
                        </FieldHelp>
                      </details>
                      {scope === "group" && (
                        <>
                          <label>
                            Catalog group
                            <select
                              name="groupId"
                              required
                              defaultValue={
                                initialScope?.kind === "group"
                                  ? initialScope.group_id
                                  : ""
                              }
                            >
                              <option value="">Choose a group</option>
                              {groups.map((group) => (
                                <option key={group.id} value={group.id}>
                                  {group.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          {!groups.length && (
                            <p>No active groups on this market side.</p>
                          )}
                          {reconnect && (
                            <label className="structuredOfferCheck">
                              <input type="checkbox" name="reconnect" />
                              Reconnect the restored catalog group
                            </label>
                          )}
                        </>
                      )}
                      {scope === "items" && (
                        <fieldset className="structuredOfferChoice">
                          <legend>Catalog items</legend>
                          {!items.length && (
                            <p>No active items on this market side.</p>
                          )}
                          {items.map((item) => (
                            <label
                              key={item.id}
                              className="structuredOfferCheck"
                            >
                              <input
                                type="checkbox"
                                name="itemIds"
                                value={item.id}
                                defaultChecked={
                                  initialScope?.kind === "items" &&
                                  initialScope.item_ids.includes(item.id)
                                }
                              />
                              {item.display_name}
                            </label>
                          ))}
                        </fieldset>
                      )}
                    </>
                  )}
                </section>
                <section
                  className="panel structuredOfferPanel"
                  aria-labelledby="structured-benefits-title"
                >
                  <h2 id="structured-benefits-title">
                    Benefits and eligibility
                  </h2>
                  <label>
                    Reward form
                    <select
                      required
                      value={reward}
                      onChange={(event) => {
                        setReward(event.currentTarget.value as RewardForm | "");
                        setKind("");
                        setRewardPick("");
                      }}
                    >
                      <option value="">Choose a reward form</option>
                      {Object.entries(rewardForms).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {reward && (
                    <label>
                      Benefit type
                      <select
                        required
                        value={kind}
                        onChange={(event) => {
                          setKind(event.currentTarget.value as OfferKind | "");
                          setRewardPick("");
                        }}
                      >
                        <option value="">Choose a benefit type</option>
                        {rewardKinds[reward].map((type) => (
                          <option key={type} value={type}>
                            {rewardKindNames[type]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {reward && kind && (
                    <RewardInputs
                      key={`${reward}:${kind}`}
                      reward={reward}
                      kind={kind}
                      items={items}
                      initial={
                        initialData?.reward_form === reward &&
                        initialData.benefits?.certified?.kind === kind
                          ? initialData.benefits
                          : undefined
                      }
                      rewardPick={rewardPick}
                      setRewardPick={setRewardPick}
                    />
                  )}
                  <p>
                    The certified benefit is for Guardians with a verified
                    shelter adoption.
                  </p>
                </section>
                <section
                  className="panel structuredOfferPanel"
                  aria-labelledby="structured-terms-title"
                >
                  <h2 id="structured-terms-title">Offer details and terms</h2>
                  <fieldset className="structuredOfferChoice">
                    <legend>Offer expiration</legend>
                    <div className="structuredOfferInline">
                      <label className="structuredOfferCheck">
                        <input
                          type="radio"
                          name="endChoice"
                          value="date"
                          checked={endChoice === "date"}
                          onChange={() => setEndChoice("date")}
                        />
                        Set an end date
                      </label>
                      <label className="structuredOfferCheck">
                        <input
                          type="radio"
                          name="endChoice"
                          value="open"
                          checked={endChoice === "open"}
                          onChange={() => setEndChoice("open")}
                        />
                        No expiration
                      </label>
                    </div>
                    <label hidden={endChoice !== "date"}>
                      End date and time
                      <input
                        name="end"
                        type="datetime-local"
                        defaultValue={localOfferDate(initialData?.ends_at)}
                      />
                    </label>
                    <FieldHelp field="offer expiration">
                      End dates use your device's time zone. Choose No
                      expiration for an offer without a scheduled end.
                    </FieldHelp>
                  </fieldset>
                  <label>
                    Offer title
                    <input
                      name="title"
                      required
                      maxLength={160}
                      defaultValue={initialData?.title}
                    />
                  </label>
                  <label>
                    Summary
                    <textarea
                      name="summary"
                      required
                      rows={2}
                      defaultValue={initialData?.summary ?? ""}
                    />
                  </label>
                  <div>
                    <label>
                      Merchant terms
                      <textarea
                        name="terms"
                        required
                        rows={3}
                        defaultValue={initialData?.terms ?? ""}
                      />
                    </label>
                    <FieldHelp field="merchant terms">
                      Explain who can use the offer and any purchase,
                      appointment or location requirements.
                    </FieldHelp>
                  </div>
                  <label>
                    Redemption instructions
                    {side === "pets" ? "" : " (optional)"}
                    <textarea
                      name="redemption"
                      required={side === "pets"}
                      rows={2}
                      defaultValue={initialData?.redemption_instructions ?? ""}
                    />
                  </label>
                  <label>
                    Where it applies
                    <select
                      name="applicability"
                      defaultValue={
                        initialData?.applicability ?? defaultApplicability
                      }
                    >
                      {Object.entries(applicabilityNames).map(
                        ([value, title]) => (
                          <option key={value} value={value}>
                            {title}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                </section>
              </div>
            </FormStep>
            <FormStep
              id="optional"
              current="optional"
              title="Optional offer details"
            >
              <div className="structuredOfferFields">
                {" "}
                <section
                  className="panel structuredOfferPanel"
                  aria-labelledby="structured-limits-title"
                >
                  <h2 id="structured-limits-title">Claim limits</h2>
                  <p>
                    Leave any field empty for no limit. Limits apply to this
                    offer version when claiming opens.
                  </p>
                  <div className="structuredOfferColumns">
                    {claimLimitFields.map(({ key, label }) => (
                      <label key={key}>
                        {label} (optional)
                        <input
                          name={key}
                          inputMode="numeric"
                          defaultValue={initialData?.[key] ?? ""}
                        />
                      </label>
                    ))}
                  </div>
                </section>
                <section
                  className="panel structuredOfferPanel"
                  aria-labelledby="additional-offer-fields"
                >
                  <h2 id="additional-offer-fields">Schedule and links</h2>{" "}
                  <label>
                    Event (optional)
                    <select
                      name="eventId"
                      value={eventId}
                      onChange={(event) => setEventId(event.target.value)}
                      aria-describedby="structured-event-help"
                    >
                      <option value="">No event</option>
                      {eventId && !events.some(({ id }) => id === eventId) && (
                        <option value={eventId}>Current event</option>
                      )}
                      {events.map(({ id, title }) => (
                        <option key={id} value={id}>
                          {title}
                        </option>
                      ))}
                    </select>
                    <small id="structured-event-help">
                      {eventRead === "loading"
                        ? "Loading published events…"
                        : eventRead === "failed"
                          ? "Published events couldn’t be loaded."
                          : "Linked offers appear on the event page while the offer is live."}
                    </small>
                  </label>
                  <label>
                    Details (optional)
                    <textarea
                      name="details"
                      rows={2}
                      defaultValue={initialData?.details ?? ""}
                    />
                  </label>
                  <label>
                    Disclosure (optional)
                    <textarea
                      name="disclosure"
                      rows={2}
                      defaultValue={initialData?.disclosure ?? ""}
                    />
                  </label>
                  <label>
                    Destination link (optional)
                    <input
                      name="destination"
                      type="url"
                      maxLength={2048}
                      defaultValue={initialData?.destination_url ?? ""}
                    />
                  </label>
                  <div className="structuredOfferColumns">
                    <label>
                      Starts (optional)
                      <input
                        name="start"
                        type="datetime-local"
                        defaultValue={localOfferDate(initialData?.starts_at)}
                      />
                    </label>
                  </div>
                  <p>
                    Start dates use your device's time zone. Leave the start
                    blank to begin when published.
                  </p>
                </section>
              </div>
            </FormStep>
          </fieldset>
        </form>

        {error && (
          <div className="notice" role="alert" ref={failure} tabIndex={-1}>
            <p>{error.message}</p>
            {!!error.issues.length && (
              <ul>
                {error.issues.map((issue) => (
                  <li key={issue}>{offerIssueMessage(issue)}</li>
                ))}
              </ul>
            )}
            {error.stale && draft && side && (
              <button
                type="button"
                className="btn quiet"
                onClick={() => reloadDraft(draft.offer_version_id, side)}
              >
                Reload saved draft
              </button>
            )}
          </div>
        )}
        {preview && (
          <section
            className="panel structuredOfferPanel"
            aria-labelledby="structured-preview-title"
          >
            <h2 id="structured-preview-title" ref={previewTitle} tabIndex={-1}>
              Offer preview
            </h2>
            <StructuredOfferPreview preview={preview} />
            {canPublish && (
              <label className="structuredOfferCheck structuredOfferTermsCheck">
                <input
                  type="checkbox"
                  checked={checkedTerms}
                  disabled={!!busy || !!error?.stale}
                  onChange={(event) =>
                    setCheckedTerms(event.currentTarget.checked)
                  }
                />
                I confirm the merchant terms shown in this preview.
              </label>
            )}
            {preview.offer.version_number > 1 && (
              <p>Existing claims keep the terms they were claimed under.</p>
            )}
            <ActionButton
              variant="publish"
              disabled={
                !canPublish || !checkedTerms || !!busy || !!error?.stale
              }
              onClick={() => void publish()}
            >
              {busy === "publish"
                ? "Publishing…"
                : preview.offer.version_number > 1
                  ? "Publish changes"
                  : "Publish offer"}
            </ActionButton>
          </section>
        )}
      </div>
      <aside
        className="panel structuredOfferSummary"
        aria-labelledby={`${formId}-summary`}
      >
        <h2 id={`${formId}-summary`}>
          {preview ? "Review and publish" : "Required to publish"}
        </h2>
        {preview ? (
          <p>
            Check the preview, confirm the merchant terms, then publish from the
            preview.
          </p>
        ) : (
          <ul className="structuredOfferChecklist">
            {missing.map((field) => (
              <li key={field}>{field}</li>
            ))}
            <li>
              Save and review the preview, then confirm the merchant terms.
            </li>
          </ul>
        )}
        <div className="structuredOfferSummaryActions">
          <ActionButton
            variant="save"
            type="submit"
            form={formId}
            disabled={!!busy || !!error?.stale}
          >
            {busy === "preview" ? "Saving…" : "Save and preview"}
          </ActionButton>
          <ActionButton
            className="btn quiet"
            disabled={!!busy || !!error?.stale}
            onClick={() => {
              if (editor.current) void saveDraft(editor.current, false);
            }}
          >
            {busy === "draft" ? "Saving…" : "Save draft"}
          </ActionButton>
          {!preview && (
            <ActionButton variant="publish" disabled>
              Publish offer
            </ActionButton>
          )}
        </div>
        <p role="status" className="structuredOfferSummaryStatus">
          {busy === "preview"
            ? "Saving the draft and loading its preview."
            : busy === "publish"
              ? "Publishing the reviewed offer."
              : draftStatus}
        </p>
      </aside>
    </div>
  );
}

function RewardInputs({
  reward,
  kind,
  items,
  initial,
  rewardPick,
  setRewardPick,
}: {
  reward: RewardForm;
  kind: OfferKind;
  items: BusinessCatalog["items"];
  initial?: StructuredDraft["benefits"];
  rewardPick: string;
  setRewardPick: (id: string) => void;
}) {
  const numeric = kind === "percent_off" || kind === "amount_off";
  const derivesCertifiedQuantity =
    reward === "doubled" && kind === "buy_x_get_y";
  const currency =
    initial?.certified?.kind === "amount_off"
      ? initial.certified.currency_code
      : defaultCurrency;
  const valueLabel =
    kind === "percent_off"
      ? "discount (%)"
      : kind === "amount_off"
        ? `discount (${currency})`
        : "reward quantity";
  const certified = initial?.certified;
  const initialLabel =
    certified && "free_item_label" in certified
      ? certified.free_item_label
      : undefined;
  return (
    <>
      <div className="structuredOfferColumns">
        {reward !== "certified_only" && (
          <label>
            Standard {valueLabel}
            <input
              name="standardValue"
              required
              inputMode={numeric ? "decimal" : "numeric"}
              defaultValue={benefitInputValue(initial?.standard)}
            />
          </label>
        )}
        {!derivesCertifiedQuantity && (
          <label>
            Certified {valueLabel}
            <input
              name="certifiedValue"
              required
              inputMode={numeric ? "decimal" : "numeric"}
              defaultValue={benefitInputValue(certified)}
            />
          </label>
        )}
      </div>
      {reward === "doubled" && (
        <p>
          {derivesCertifiedQuantity
            ? "Both tiers share the purchase quantity, discount and reward item. The certified reward quantity is twice the standard quantity."
            : "Use the same reward for both tiers. The certified quantity must be exactly twice the standard quantity."}
        </p>
      )}
      {kind === "buy_x_get_y" && (
        <div className="structuredOfferColumns">
          <label>
            Purchase quantity
            <input
              name="buyQuantity"
              required
              inputMode="numeric"
              defaultValue={
                certified?.kind === "buy_x_get_y" ? certified.buy_quantity : 1
              }
            />
          </label>
          <label>
            Reward discount (%)
            <input
              name="rewardDiscount"
              required
              inputMode="decimal"
              defaultValue={
                certified?.kind === "buy_x_get_y"
                  ? certified.get_discount_bps / 100
                  : 100
              }
            />
          </label>
        </div>
      )}
      {!numeric && (
        <>
          <label>
            Reward item
            <select
              name="rewardItem"
              value={rewardPick}
              onChange={(event) => setRewardPick(event.currentTarget.value)}
            >
              <option value="">
                {kind === "free_item"
                  ? "Enter an item name below"
                  : "No catalog item selected"}
              </option>
              {rewardPick && !items.some((item) => item.id === rewardPick) && (
                <option value={rewardPick}>
                  Previously selected item (inactive)
                </option>
              )}
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.display_name}
                </option>
              ))}
            </select>
          </label>
          {!rewardPick && (
            <label>
              Reward item name{kind === "buy_x_get_y" ? " (optional)" : ""}
              <input
                name="rewardLabel"
                maxLength={120}
                required={kind === "free_item"}
                defaultValue={initialLabel}
              />
            </label>
          )}
        </>
      )}
    </>
  );
}
