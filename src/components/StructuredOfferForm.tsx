import { FormStep, FormSteps } from "./FormSteps";
import { Badge, Button, Field } from "../design/ui";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEventHandler,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  sortCatalogGroups,
  sortCatalogItems,
  type BusinessCatalog,
  type MarketSide,
} from "../lib/business-catalog";
import {
  applicabilityNames,
  benefitDescription,
  displayOfferDate,
  localOfferDate,
  offerIssueMessage,
  offerOperationFailure,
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
  builderSteps,
  claimLimitChoice,
  defaultApplicability,
  defaultClaimLimitChoice,
  defaultCurrency,
  doubleRewardHint,
  isDiscount,
  nextRewardForm,
  livePreview,
  makeStructuredDraft,
  presetClaimLimits,
  rewardShapeOrder,
  rewardShapes,
  stepProblem,
  suggestMerchantTerms,
  suggestOfferTitle,
  workedExample,
  type BuilderStep,
  type ClaimLimitChoice,
  type OfferKind,
} from "../lib/structured-offer-form";
import {
  appliedClaimLimits,
  claimLimitFields,
} from "../lib/offer-claim-limits";
import { OfferHoldReasons } from "./OfferHoldNotices";
import { OfferWordingCheck } from "./OfferWordingCheck";
import { ShopAddressForm, useShopLocations } from "./ShopAddressForm";
import {
  isConfirmedAddress,
  isInStore,
  primaryLocation,
} from "../lib/shop-address";
import { publicStructuredOfferPath } from "../lib/marketplace-offers";
import { supabase } from "../lib/supabase";
import { GiveBackStep, giveBackInputFrom } from "./giving/GiveBackStep";
import {
  givingCommitmentsEnabled,
  parseShelterDonation,
  pledgeProblem,
  pledgeStatusLine,
} from "../lib/giveback";
import { StructuredOfferPreview } from "./StructuredOfferPreview";
import { PawtnerDealPreview } from "./OfferPrices";
import { isExamplePrice } from "../lib/offer-price";

const sideChoices: Record<MarketSide, { label: string; hint: string }> = {
  pets: {
    label: "Pet care and products",
    hint: "Grooming, food, vet visits, training",
  },
  people: {
    label: "Something for the person",
    hint: "Coffee, a haircut, the gym, a meal",
  },
};

const scopeChoices: Record<
  StructuredScope["kind"],
  { label: string; hint: string }
> = {
  all: { label: "Everything I sell", hint: "Every item on this side" },
  items: { label: "Only some things", hint: "Pick items from your catalog" },
  group: {
    label: "A catalog group",
    hint: "Choose a group you already set up",
  },
};

const limitChoices: Record<ClaimLimitChoice, { label: string; hint?: string }> =
  {
    once: { label: "Yes, once per Guardian" },
    pet: {
      label: "Once per pet",
      hint: "A Guardian with two pets can use it twice",
    },
    unlimited: { label: "Unlimited", hint: "No limit on uses" },
    custom: {
      label: "Set my own limits",
      hint: "Per Guardian, per pet or a total",
    },
  };

const lastStep = builderSteps.length - 1;

export type ExistingOfferDraft = DraftRevision & {
  side: MarketSide;
  data: StructuredDraft;
};

export function StructuredOfferForm({
  organizationId,
  businessName = "Your business",
  catalog,
  sides,
  initial,
  template,
  run,
  reloadDraft,
  finish,
}: {
  organizationId: string;
  businessName?: string;
  catalog: BusinessCatalog;
  sides: MarketSide[];
  initial?: ExistingOfferDraft;
  template?: Pick<ExistingOfferDraft, "side" | "data">;
  run: RunOfferOperation;
  reloadDraft: (versionId: string, side: MarketSide) => void;
  finish: () => void;
}) {
  const savedSide = initial?.side ?? template?.side;
  const savedData = initial?.data ?? template?.data;
  // A per-pet limit saved on a People offer opens as the account limit it is.
  const initialData = useMemo(
    () => savedData && appliedClaimLimits(savedData, savedSide),
    [savedData, savedSide],
  );
  const [stepIndex, setStepIndex] = useState(0);
  // A saved or duplicated offer already has values for every step.
  const [reached, setReached] = useState(initialData ? lastStep : 0);
  const [startChoice, setStartChoice] = useState(
    initialData?.starts_at ? "date" : "now",
  );
  const [endChoice, setEndChoice] = useState(
    initialData?.ends_at ? "date" : initialData?.open_ended ? "open" : "",
  );
  const [limitChoice, setLimitChoice] = useState<ClaimLimitChoice>(
    initialData ? claimLimitChoice(initialData) : defaultClaimLimitChoice,
  );
  const [eventId, setEventId] = useState(initialData?.event_id ?? "");
  const [events, setEvents] = useState<{ id: string; title: string }[]>([]);
  const [eventRead, setEventRead] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [side, setSide] = useState<MarketSide | "">(
    savedSide ?? (sides.length === 1 ? sides[0] : ""),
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
  const [formValues, setFormValues] = useState<FormData>();
  const [draftStatus, setDraftStatus] = useState("");
  const editor = useRef<HTMLFormElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const termsField = useRef<HTMLTextAreaElement>(null);
  const builder = useRef<HTMLDivElement>(null);
  const formId = useId();
  const [error, setError] =
    useState<ReturnType<typeof offerOperationFailure>>();
  const [published, setPublished] = useState<PublishedOffer>();
  const [publicOfferPath, setPublicOfferPath] = useState<string>();
  const [giveBackNote, setGiveBackNote] = useState("");
  const [rewardPick, setRewardPick] = useState(
    initialData?.benefits?.certified &&
      "free_item_id" in initialData.benefits.certified
      ? (initialData.benefits.certified.free_item_id ?? "")
      : "",
  );
  const request = useRef<{ fingerprint: string; id: string }>(null);
  const pending = useRef(false);
  // Unsaved edits since the last successful save. A new offer has none yet,
  // but it has no draft either, so its first Continue always saves.
  const dirty = useRef(false);
  const shownStep = useRef(stepIndex);
  const lastLive = useRef<DraftPreview>(undefined);
  const responseTitle = useRef<HTMLHeadingElement>(null);
  const failure = useRef<HTMLDivElement>(null);
  const initialScope = initialData?.scope;
  const step: BuilderStep = builderSteps[stepIndex].id;
  // Derived, so it clears with the alert; the alert keeps announcing the message.
  const errorField =
    error && !error.issues.length ? problemField(error.message) : undefined;
  const fieldError = (name: string) =>
    errorField === name ? error?.message : undefined;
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
  const [locations, setLocations] = useShopLocations(organizationId);
  const needsAddress =
    !!preview &&
    isInStore(preview.offer.applicability) &&
    !!locations &&
    !locations.some(isConfirmedAddress);
  const showGroupChoice = groups.length > 0 || initialScope?.kind === "group";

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
  // Move focus to each new step's heading. Declared before the error effect,
  // so a step change that also reports a problem focuses the problem.
  useEffect(() => {
    if (shownStep.current === stepIndex) return;
    shownStep.current = stepIndex;
    builder.current
      ?.querySelector<HTMLElement>(
        `[data-form-step="${builderSteps[stepIndex].id}"] h2`,
      )
      ?.focus();
  }, [stepIndex]);
  useEffect(() => {
    if (published) responseTitle.current?.focus();
  }, [published]);
  useEffect(() => {
    if (!supabase || published?.version_status !== "published") return;
    let current = true;
    const { offer_id: offerId, offer_version_id: versionId } = published;
    void Promise.resolve(
      supabase
        .rpc("public_structured_offers", {
          p_organization_id: organizationId,
          p_market_side: null,
        })
        .select("offer_id,offer_version_id")
        .eq("offer_id", offerId)
        .eq("offer_version_id", versionId),
    ).then(
      ({ data, error }) => {
        if (
          current &&
          !error &&
          Array.isArray(data) &&
          data.some(
            (row) =>
              row.offer_id === offerId && row.offer_version_id === versionId,
          )
        ) {
          setPublicOfferPath(publicStructuredOfferPath(offerId));
        }
      },
      () => {
        // A failed public read leaves the private management action available.
      },
    );
    return () => {
      current = false;
    };
  }, [organizationId, published]);
  useEffect(() => {
    if (error) failure.current?.focus();
  }, [error]);

  useEffect(() => {
    if (editor.current) setFormValues(new FormData(editor.current));
  }, [
    side,
    scope,
    reward,
    kind,
    rewardPick,
    startChoice,
    endChoice,
    limitChoice,
  ]);

  function stepInput(form: FormData) {
    return {
      form,
      side,
      scopeKind: scope,
      rewardForm: reward,
      benefitKind: kind,
      initial: initialData,
    };
  }

  const live = useMemo(() => {
    if (!side || !formValues) return undefined;
    const group = groups.find(
      ({ id }) => id === String(formValues.get("groupId") ?? ""),
    );
    return livePreview({
      input: { ...stepInput(formValues), side },
      organizationId,
      businessName,
      versionId: draft?.offer_version_id,
      versionNumber: 1,
      items,
      groupName: group?.name,
      eventTitle: events.find(({ id }) => id === eventId)?.title,
    });
    // stepInput reads the same state listed here.
  }, [formValues, side, scope, reward, kind, events, eventId, draft, catalog]);
  useEffect(() => {
    if (live) lastLive.current = live;
  }, [live]);
  const shownLive = live ?? lastLive.current;

  function fieldsChanged() {
    dirty.current = true;
    if (editor.current) setFormValues(new FormData(editor.current));
    setDraftStatus("");
    if (!error?.stale) setError(undefined);
    setPreview(undefined);
    setCheckedTerms(false);
  }

  function insertTitle(title: string) {
    const field = titleField.current;
    if (!field || field.value.trim()) return;
    field.value = title;
    fieldsChanged();
    field.focus();
  }

  function insertTerm(suggestion: string) {
    const field = termsField.current;
    if (!field) return;
    const existing = field.value.trimEnd();
    field.value = [existing, suggestion].filter(Boolean).join("\n");
    fieldsChanged();
    field.focus();
  }

  function goTo(index: number) {
    setStepIndex(index);
    setReached((most) => Math.max(most, index));
    if (!error?.stale) setError(undefined);
  }

  function problem(message: string) {
    setError({ message, issues: [], stale: false });
  }

  async function saveDraft(
    formElement: HTMLFormElement,
    withPreview: boolean,
  ): Promise<boolean> {
    if (pending.current || error?.stale) return false;
    if (!side) {
      problem("Choose what this reward is for to save this draft.");
      return false;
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
      problem(result.error);
      return false;
    }
    const version = draft;
    pending.current = true;
    setBusy(withPreview ? "preview" : "draft");
    setDraftStatus("");
    setError(undefined);
    setPreview(undefined);
    setCheckedTerms(false);
    try {
      const saved =
        version && !dirty.current
          ? version
          : version
            ? {
                ...version,
                ...(await run("save_structured_offer_draft", {
                  p_offer_version_id: version.offer_version_id,
                  p_expected_revision: version.draft_revision,
                  p_draft: result.draft,
                })),
              }
            : await createDraft(side, result.draft);
      dirty.current = false;
      setDraft(saved);
      if (!withPreview) {
        setDraftStatus(
          result.draft.benefits || !reward || !kind
            ? "Draft saved."
            : "Draft saved. Complete the reward values to save those changes.",
        );
        return true;
      }
      const response = await run("preview_structured_offer", {
        p_offer_version_id: saved.offer_version_id,
      });
      setPreview(response);
      setReconnect(
        response.issues.includes("scope_group_reconnection_required"),
      );
      return true;
    } catch (failed) {
      setError(offerOperationFailure(failed));
      return false;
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

  /** Check every editable step, save the whole draft and load its preview. */
  async function review() {
    if (!editor.current) return;
    const form = new FormData(editor.current);
    for (const [index, { id }] of builderSteps.entries()) {
      const message =
        id === "give"
          ? giveBackProblem(form)
          : stepProblem(id, stepInput(form));
      if (message) {
        goTo(index);
        problem(message);
        return;
      }
    }
    if (preview && !dirty.current) {
      goTo(lastStep);
      return;
    }
    if (await saveDraft(editor.current, true)) goTo(lastStep);
  }

  /** While pledges are on, every offer needs one (D-062). */
  function giveBackProblem(form: FormData) {
    if (!givingCommitmentsEnabled) return undefined;
    const parsed = parseShelterDonation(giveBackInputFrom(form));
    return parsed.ok ? undefined : parsed.problem;
  }

  /** Read before publishing: the busy fieldset is disabled, and FormData skips disabled fields. */
  function giveBackTerms() {
    if (!givingCommitmentsEnabled || !editor.current) return null;
    const parsed = parseShelterDonation(
      giveBackInputFrom(new FormData(editor.current)),
    );
    return parsed.ok ? parsed.terms : null;
  }

  /** The recipient to save as the account default after publishing, if asked (GB-3). */
  function giveBackNewDefault() {
    if (!givingCommitmentsEnabled || !editor.current) return null;
    const input = giveBackInputFrom(new FormData(editor.current));
    return input.covered !== "on" &&
      input.makeDefault === "on" &&
      input.recipientId
      ? input.recipientId
      : null;
  }

  /**
   * Save the pledge before publishing: an offer can't go live without one. It
   * waits with a draft or held offer and starts when the offer goes live.
   */
  async function saveGiveBack(
    offerId: string,
    terms: NonNullable<ReturnType<typeof giveBackTerms>>,
    newDefault: string | null,
  ) {
    if (!supabase) throw new Error("Offer connection unavailable");
    if (newDefault)
      await supabase.rpc("set_partner_default_recipient", {
        p_organization_id: organizationId,
        p_recipient_id: newDefault,
      });
    const { error: refused } = await supabase.rpc("set_offer_pledge", {
      p_offer_id: offerId,
      p_terms: terms,
    });
    return refused ? pledgeProblem(refused) : undefined;
  }

  async function advance() {
    if (!editor.current || pending.current) return;
    if (step === "give" || step === "review") return void review();
    const message = stepProblem(step, stepInput(new FormData(editor.current)));
    if (message) return problem(message);
    if (draft && !dirty.current) return goTo(stepIndex + 1);
    if (await saveDraft(editor.current, false)) goTo(stepIndex + 1);
  }

  function jump(id: string) {
    const index = builderSteps.findIndex((item) => item.id === id);
    if (index === lastStep) void review();
    else if (index >= 0) goTo(index);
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
    const giveBack = giveBackTerms();
    const giveBackDefault = giveBackNewDefault();
    pending.current = true;
    setBusy("publish");
    setError(undefined);
    try {
      if (giveBack) {
        const refused = await saveGiveBack(
          preview.offer.offer_id,
          giveBack,
          giveBackDefault,
        );
        if (refused) {
          setError({ stale: false, message: refused, issues: [] });
          return;
        }
      }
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
      if (giveBack)
        setGiveBackNote(
          response.version_status === "held"
            ? "Your shelter pledge is saved. It starts when the offer goes live."
            : `${pledgeStatusLine} Guardians see the disclosure and a “Gives back” badge with this reward.`,
        );
      setPublished(response);
    } catch (failed) {
      const refusal = offerOperationFailure(failed);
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
          {published.version_status === "held"
            ? "Offer sent for review"
            : published.version_status === "scheduled"
              ? "Offer scheduled"
              : "Offer published"}
        </h2>
        <p>{preview?.offer.title}</p>
        {published.version_status === "held" && (
          <>
            <p>
              It is not live yet. We check some offers before Guardians see
              them. You don’t need to do anything.
            </p>
            <OfferHoldReasons
              organizationId={organizationId}
              offerVersionId={published.offer_version_id}
            />
          </>
        )}
        {giveBackNote && <p role="status">{giveBackNote}</p>}
        {published.version_status === "scheduled" &&
          preview?.offer.starts_at && (
            <p>
              Starts {displayOfferDate(preview.offer.starts_at, "as scheduled")}
              .
            </p>
          )}
        <div className="managedOfferButtons">
          <Button type="button" onClick={finish}>
            Manage offers
          </Button>
          {publicOfferPath && (
            <Button to={publicOfferPath} variant="secondary">
              View public reward
            </Button>
          )}
        </div>
      </section>
    );

  const standardText = String(formValues?.get("standardValue") ?? "");
  const certifiedText = String(formValues?.get("certifiedValue") ?? "");
  const smallerReward: RewardForm = isDiscount(kind)
    ? "greater_value"
    : "doubled";
  const example =
    reward === "certified_only"
      ? undefined
      : workedExample(kind, standardText, certifiedText);
  const titleSuggestion =
    formValues && suggestOfferTitle(formValues, reward, kind, initialData);
  const termsSuggestions = formValues ? suggestMerchantTerms(formValues) : [];
  const blocked = !!busy || !!error?.stale;
  const priceIsExample = isExamplePrice(
    scope,
    formValues?.getAll("itemIds").length ?? 0,
    kind,
  );
  const priceLabel =
    kind === "free_item"
      ? "Usual price of the free item (USD)"
      : priceIsExample
        ? kind === "buy_x_get_y"
          ? "Price of one, as an example (USD)"
          : "Typical purchase, as an example (USD)"
        : "Standard price (USD)";
  const money = shownLive?.offer.standard_price_minor
    ? {
        price: {
          price: shownLive.offer.standard_price_minor,
          example: priceIsExample,
        },
        offer: shownLive.offer,
        pledgeMinor: giveBackTerms()?.amount_minor,
      }
    : undefined;
  const liveHeadline = shownLive?.offer.certified_benefit
    ? `${benefitDescription(shownLive.offer.certified_benefit)} for shelter pet Guardians`
    : (shownLive?.offer.title ?? "");
  const primaryLabel =
    busy === "draft" || busy === "preview"
      ? "Saving…"
      : step === "use"
        ? "Confirm and continue"
        : step === "review"
          ? "Save and preview"
          : "Continue";

  return (
    <div className="rewardBuilder" ref={builder}>
      <FormSteps
        variant="progress"
        label="Reward builder steps"
        steps={builderSteps.map(({ id, label }) => ({ id, label }))}
        current={step}
        reachable={reached}
        onChange={jump}
        disabled={!!busy}
      />
      <div className="rewardBuilderMain">
        {step !== "review" && (
          <div className="rewardBuilderSave">
            <p role="status" className="rewardBuilderStatus">
              {busy === "draft"
                ? "Saving the draft."
                : busy === "preview"
                  ? "Saving the draft and loading its preview."
                  : draftStatus}
            </p>
            <Button
              type="button"
              variant="ghost"
              disabled={blocked}
              onClick={() => {
                if (editor.current) void saveDraft(editor.current, false);
              }}
            >
              Save draft
            </Button>
          </div>
        )}
        <form
          id={formId}
          className="structuredOfferEditor"
          aria-label="Offer details"
          ref={editor}
          onChange={fieldsChanged}
          noValidate
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void advance();
          }}
        >
          <fieldset disabled={!!busy} className="structuredOfferEditorFields">
            <FormStep id="who" current={step} title="Who it’s for">
              <div className="rewardStepFields">
                {draft && side ? (
                  <p>
                    This reward is for{" "}
                    <strong>{sideChoices[side].label}</strong>. That can’t
                    change once the draft is saved.
                  </p>
                ) : (
                  <fieldset className="rewardChoices">
                    <legend>What will this reward be for?</legend>
                    {sides.map((option) => (
                      <Choice
                        key={option}
                        name="side"
                        value={option}
                        checked={side === option}
                        onChange={() => {
                          setSide(option);
                          setScope("all");
                          setRewardPick("");
                          if (option === "people" && limitChoice === "pet")
                            setLimitChoice(defaultClaimLimitChoice);
                        }}
                        label={sideChoices[option].label}
                        hint={sideChoices[option].hint}
                      />
                    ))}
                    <p className="rewardHelp">
                      You can’t change this after you continue.
                    </p>
                  </fieldset>
                )}
                {side && (
                  <fieldset className="rewardChoices">
                    <legend>What does it cover?</legend>
                    {(["all", "items", "group"] as const)
                      .filter((option) => option !== "group" || showGroupChoice)
                      .map((option) => (
                        <Choice
                          key={option}
                          name="scopeKind"
                          value={option}
                          checked={scope === option}
                          onChange={() => setScope(option)}
                          label={scopeChoices[option].label}
                          hint={scopeChoices[option].hint}
                        />
                      ))}
                  </fieldset>
                )}
                {side && scope === "group" && (
                  <>
                    <Field
                      label="Catalog group"
                      help={
                        groups.length
                          ? undefined
                          : "No active catalog groups for this reward. Choose a different option above, or set up a group in your catalog."
                      }
                    >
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
                    </Field>
                    {reconnect && (
                      <label className="structuredOfferCheck">
                        <input type="checkbox" name="reconnect" />
                        Reconnect the restored catalog group
                      </label>
                    )}
                  </>
                )}
                {side && scope === "items" && (
                  <fieldset className="structuredOfferChoice">
                    <legend>Which items?</legend>
                    {!items.length && (
                      <p>
                        No active catalog items for this reward. Choose a
                        different option above, or add items to your catalog.
                      </p>
                    )}
                    {items.map((item) => (
                      <label key={item.id} className="structuredOfferCheck">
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
              </div>
            </FormStep>

            <FormStep id="reward" current={step} title="The reward">
              <div className="rewardStepFields">
                <fieldset className="rewardChoices rewardChoices--grid">
                  <legend>What do people get?</legend>
                  {rewardShapeOrder.map((option) => (
                    <Choice
                      key={option}
                      name="benefitKind"
                      value={option}
                      checked={kind === option}
                      onChange={() => {
                        setKind(option);
                        setReward(nextRewardForm(option, kind, reward));
                        setRewardPick("");
                      }}
                      label={rewardShapes[option].label}
                      hint={rewardShapes[option].hint}
                    />
                  ))}
                </fieldset>
                {kind && (
                  <fieldset className="rewardChoices">
                    <legend>What does everyone else get?</legend>
                    <Choice
                      name="rewardForm"
                      value={smallerReward}
                      checked={reward === smallerReward}
                      onChange={() => {
                        setReward(smallerReward);
                        setRewardPick("");
                      }}
                      label="A smaller reward"
                      hint={
                        isDiscount(kind)
                          ? "Shelter pet Guardians get at least double the discount"
                          : "Shelter pet Guardians get twice as much"
                      }
                    />
                    <Choice
                      name="rewardForm"
                      value="certified_only"
                      checked={reward === "certified_only"}
                      onChange={() => {
                        setReward("certified_only");
                        setRewardPick("");
                      }}
                      label="No offer"
                      hint="Only shelter pet Guardians get this reward"
                    />
                  </fieldset>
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
                {reward && kind && (
                  <Field
                    label={priceLabel}
                    error={fieldError("standardPrice")}
                    help="What it costs today, before the discount. Guardians see it, so they know what to expect to pay."
                  >
                    <input
                      name="standardPrice"
                      required
                      inputMode="decimal"
                      defaultValue={
                        initialData?.standard_price_minor
                          ? (initialData.standard_price_minor / 100).toFixed(2)
                          : ""
                      }
                    />
                  </Field>
                )}
                {money && step === "reward" && (
                  <PawtnerDealPreview {...money} />
                )}
                {!money && example && (
                  <p className="rewardExample">{example}</p>
                )}
                <p className="rewardHelp">
                  A shelter pet Guardian has a verified adoption from a shelter
                  or rescue.{" "}
                  {reward === "certified_only"
                    ? "Only they can claim this reward."
                    : isDiscount(kind)
                      ? doubleRewardHint(kind, standardText)
                      : "They get twice what everyone else gets."}
                </p>
                <div className="rewardCopyField">
                  <Field
                    label="Offer title"
                    error={fieldError("title")}
                    help="Lead with the reward and name what it covers, for example “20% off grooming”."
                  >
                    <input
                      ref={titleField}
                      name="title"
                      required
                      maxLength={160}
                      defaultValue={initialData?.title}
                    />
                  </Field>
                  {titleSuggestion && (
                    <div className="rewardCopySuggestion">
                      <p>{titleSuggestion}</p>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => insertTitle(titleSuggestion)}
                      >
                        Use suggested title
                      </Button>
                    </div>
                  )}
                </div>
                <Field
                  label="Summary"
                  error={fieldError("summary")}
                  help="Tell Guardians what the reward covers in one short sentence."
                >
                  <textarea
                    name="summary"
                    required
                    rows={2}
                    defaultValue={initialData?.summary ?? ""}
                  />
                </Field>
              </div>
            </FormStep>

            <FormStep id="when" current={step} title="When and where">
              <div className="rewardStepFields">
                <fieldset className="rewardChoices">
                  <legend>When does it start?</legend>
                  <div className="rewardChoiceRow">
                    <Choice
                      name="startChoice"
                      value="now"
                      checked={startChoice === "now"}
                      onChange={() => setStartChoice("now")}
                      label="When I publish"
                    />
                    <Choice
                      name="startChoice"
                      value="date"
                      checked={startChoice === "date"}
                      onChange={() => setStartChoice("date")}
                      label="On a date"
                    />
                  </div>
                  <div hidden={startChoice !== "date"}>
                    <Field
                      label="Start date and time"
                      error={fieldError("start")}
                    >
                      <input
                        name="start"
                        type="datetime-local"
                        disabled={startChoice !== "date"}
                        defaultValue={localOfferDate(initialData?.starts_at)}
                      />
                    </Field>
                  </div>
                </fieldset>
                <fieldset className="rewardChoices">
                  <legend>When does it end?</legend>
                  <div className="rewardChoiceRow">
                    <Choice
                      name="endChoice"
                      value="date"
                      checked={endChoice === "date"}
                      onChange={() => setEndChoice("date")}
                      label="On a date"
                    />
                    <Choice
                      name="endChoice"
                      value="open"
                      checked={endChoice === "open"}
                      onChange={() => setEndChoice("open")}
                      label="No expiration"
                    />
                  </div>
                  <div hidden={endChoice !== "date"}>
                    <Field label="End date and time" error={fieldError("end")}>
                      <input
                        name="end"
                        type="datetime-local"
                        defaultValue={localOfferDate(initialData?.ends_at)}
                      />
                    </Field>
                  </div>
                </fieldset>
                <p className="rewardHelp">
                  Check your device’s time zone before you schedule the reward.
                  The dates and times you enter use that time zone.
                </p>
                <fieldset className="rewardChoices">
                  <legend>Where can people use it?</legend>
                  <div className="rewardChoiceRow">
                    {Object.entries(applicabilityNames).map(
                      ([value, title]) => (
                        <Choice
                          key={value}
                          name="applicability"
                          value={value}
                          defaultChecked={
                            (initialData?.applicability ??
                              defaultApplicability) === value
                          }
                          label={title}
                        />
                      ),
                    )}
                  </div>
                </fieldset>
              </div>
            </FormStep>

            <FormStep id="use" current={step} title="How to use it">
              <div className="rewardStepFields">
                <Field
                  label={
                    <>
                      Redemption instructions
                      {side === "pets" ? "" : " (optional)"}
                    </>
                  }
                  help="What a Guardian does to use it, for example “Show your code at checkout.”"
                  error={fieldError("redemption")}
                >
                  <textarea
                    name="redemption"
                    required={side === "pets"}
                    rows={2}
                    defaultValue={initialData?.redemption_instructions ?? ""}
                  />
                </Field>
                <fieldset className="rewardChoices rewardLimit">
                  <legend>Each Guardian can use it once. Is that right?</legend>
                  {(["once", "pet", "unlimited", "custom"] as const)
                    .filter((option) => option !== "pet" || side !== "people")
                    .map((option) => (
                      <Choice
                        key={option}
                        name="limitChoice"
                        value={option}
                        checked={limitChoice === option}
                        onChange={() => setLimitChoice(option)}
                        label={limitChoices[option].label}
                        hint={limitChoices[option].hint}
                      />
                    ))}
                  {limitChoice === "custom" ? (
                    <p className="rewardHelp">
                      Set the caps under More options on Review.
                    </p>
                  ) : (
                    Object.entries(presetClaimLimits(limitChoice)).map(
                      ([key, value]) => (
                        <input
                          key={key}
                          type="hidden"
                          name={key}
                          value={value}
                        />
                      ),
                    )
                  )}
                  <p className="rewardHelp">
                    You can change this later. Offers already used still count
                    toward a new limit.
                  </p>
                </fieldset>
                <div className="rewardCopyField">
                  <Field
                    label="Merchant terms"
                    error={fieldError("terms")}
                    helpToggle={{
                      field: "merchant terms",
                      children:
                        "Include any requirements a Guardian should know before claiming, such as a minimum purchase or a required appointment.",
                    }}
                  >
                    <textarea
                      ref={termsField}
                      name="terms"
                      required
                      rows={3}
                      defaultValue={initialData?.terms ?? ""}
                    />
                  </Field>
                  {termsSuggestions.length > 0 && (
                    <div
                      className="rewardTermSuggestions"
                      role="group"
                      aria-label="Suggested merchant terms"
                    >
                      {termsSuggestions.map((suggestion) => (
                        <Button
                          key={suggestion}
                          type="button"
                          variant="secondary"
                          onClick={() => insertTerm(suggestion)}
                        >
                          {suggestion}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </FormStep>

            <FormStep
              id="give"
              current={step}
              title={
                givingCommitmentsEnabled
                  ? "Shelter pledge"
                  : "Shelter donation (optional)"
              }
            >
              <div className="rewardStepFields">
                {givingCommitmentsEnabled ? (
                  <GiveBackStep
                    businessName={businessName}
                    organizationId={organizationId}
                    offerId={preview?.offer.offer_id}
                    typicalSale={String(
                      formValues?.get("standardPrice") ??
                        (initialData?.standard_price_minor
                          ? initialData.standard_price_minor / 100
                          : ""),
                    )}
                  />
                ) : (
                  <>
                    <p>
                      <Badge tone="brand">Coming soon</Badge>
                    </p>
                    <p>
                      Giving back to shelters and rescues through your rewards
                      is coming soon. There’s nothing to set up yet, and
                      skipping this step doesn’t change your reward.
                    </p>
                  </>
                )}
              </div>
            </FormStep>
            <FormStep id="review" current={step} title="Review and publish">
              <div className="rewardStepFields">
                <details
                  className="rewardMore"
                  open={
                    limitChoice === "custom" ||
                    !!(
                      initialData?.destination_url ||
                      initialData?.event_id ||
                      initialData?.details ||
                      initialData?.disclosure
                    )
                  }
                >
                  <summary>More options</summary>
                  <div className="rewardStepFields">
                    <Field
                      label="Destination link (optional)"
                      error={fieldError("destination")}
                      help="Link to the page where Guardians can use the reward. Start with https://."
                    >
                      <input
                        name="destination"
                        type="url"
                        maxLength={2048}
                        defaultValue={initialData?.destination_url ?? ""}
                      />
                    </Field>
                    <Field
                      label="Event (optional)"
                      help={
                        eventRead === "loading"
                          ? "Loading published events…"
                          : eventRead === "failed"
                            ? "Published events couldn’t be loaded."
                            : "Linked offers appear on the event page while the offer is live."
                      }
                    >
                      <select
                        name="eventId"
                        value={eventId}
                        onChange={(event) => setEventId(event.target.value)}
                      >
                        <option value="">No event</option>
                        {eventId &&
                          !events.some(({ id }) => id === eventId) && (
                            <option value={eventId}>Current event</option>
                          )}
                        {events.map(({ id, title }) => (
                          <option key={id} value={id}>
                            {title}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <fieldset
                      className="structuredOfferColumns"
                      hidden={limitChoice !== "custom"}
                      disabled={limitChoice !== "custom"}
                    >
                      {claimLimitFields
                        .filter(
                          ({ key }) =>
                            side !== "people" || key !== "per_pet_limit",
                        )
                        .map(({ key, label }) => (
                          <Field key={key} label={<>{label} (optional)</>}>
                            <input
                              name={key}
                              inputMode="numeric"
                              defaultValue={
                                initialData?.[key] ??
                                (!initialData && key === "per_guardian_limit"
                                  ? 1
                                  : "")
                              }
                            />
                          </Field>
                        ))}
                      <p>
                        The total counts offers used. A claim does not reserve
                        one. Limits per Guardian and per pet also count codes
                        that are still open.
                      </p>
                    </fieldset>
                    <Field label="Details (optional)">
                      <textarea
                        name="details"
                        rows={2}
                        defaultValue={initialData?.details ?? ""}
                      />
                    </Field>
                    <Field label="Disclosure (optional)">
                      <textarea
                        name="disclosure"
                        rows={2}
                        defaultValue={initialData?.disclosure ?? ""}
                      />
                    </Field>
                  </div>
                </details>
                {busy === "preview" && (
                  <p role="status">Saving the draft and loading its preview.</p>
                )}
                {preview && (
                  <>
                    <p>
                      Check what Guardians will see, including the reward, dates
                      and terms. Use Back to make changes before you publish.
                    </p>
                    <section
                      className="panel structuredOfferPanel"
                      aria-label="Offer preview"
                    >
                      <StructuredOfferPreview preview={preview} />
                    </section>
                    {money && <PawtnerDealPreview {...money} />}
                    {canPublish && (
                      <label className="structuredOfferCheck structuredOfferTermsCheck">
                        <input
                          type="checkbox"
                          checked={checkedTerms}
                          disabled={blocked}
                          onChange={(event) => {
                            event.stopPropagation();
                            setCheckedTerms(event.currentTarget.checked);
                          }}
                        />
                        I confirm the merchant terms shown in this preview.
                      </label>
                    )}
                    {preview.offer.version_number > 1 && (
                      <p>
                        Existing claims keep the terms they were claimed under.
                      </p>
                    )}
                  </>
                )}
              </div>
            </FormStep>
          </fieldset>
        </form>

        {step !== "review" && shownLive && (
          <details className="rewardPreviewBar">
            <summary>
              <span className="rewardPreviewBarLabel">Preview</span>
              <span className="rewardPreviewBarText">{liveHeadline}</span>
            </summary>
            <StructuredOfferPreview preview={shownLive} showIssues={false} />
          </details>
        )}

        <OfferWordingCheck
          organizationId={organizationId}
          offer={shownLive?.offer}
        />

        {step === "review" && needsAddress && (
          <section
            className="panel structuredOfferPanel"
            aria-labelledby="offer-address-title"
          >
            <h3 id="offer-address-title">Where is your Pawtner location?</h3>
            <p>
              Guardians see this address on your offers. Add it to publish an
              in-store offer.
            </p>
            <ShopAddressForm
              organizationId={organizationId}
              location={primaryLocation(locations)}
              onSaved={(saved) => {
                setLocations([
                  saved,
                  ...locations.filter(({ id }) => id !== saved.id),
                ]);
                setError(undefined);
              }}
            />
          </section>
        )}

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
              <Button
                type="button"
                variant="secondary"
                onClick={() => reloadDraft(draft.offer_version_id, side)}
              >
                Reload saved draft
              </Button>
            )}
          </div>
        )}

        <div className="rewardBuilderActions">
          {stepIndex > 0 && (
            <Button
              type="button"
              variant="secondary"
              disabled={!!busy}
              onClick={() => goTo(stepIndex - 1)}
            >
              Back
            </Button>
          )}
          {step === "review" && preview ? (
            <Button
              type="button"
              variant="publish"
              disabled={!canPublish || !checkedTerms || blocked || needsAddress}
              onClick={() => void publish()}
            >
              {busy === "publish"
                ? "Publishing…"
                : preview.offer.version_number > 1
                  ? "Publish changes"
                  : "Publish offer"}
            </Button>
          ) : (
            <Button
              type="submit"
              form={formId}
              variant="primary"
              disabled={blocked}
            >
              {primaryLabel}
            </Button>
          )}
        </div>
        {busy === "publish" && (
          <p role="status" className="rewardBuilderStatus">
            Publishing the reviewed offer.
          </p>
        )}
      </div>
      {step !== "review" && shownLive && (
        <aside className="rewardPreviewRail" aria-labelledby={`${formId}-live`}>
          <h2 id={`${formId}-live`}>Live preview</h2>
          <p className="rewardHelp">As Guardians will see it.</p>
          <div className="panel structuredOfferPanel">
            <StructuredOfferPreview preview={shownLive} showIssues={false} />
          </div>
        </aside>
      )}
    </div>
  );
}

/** The one text field a validation message is about, so it can show the message beside it. */
const problemFields: [RegExp, string][] = [
  [/^Enter the standard price|^The discount is more/, "standardPrice"],
  [/^Enter an offer title/, "title"],
  [/^Enter an offer summary/, "summary"],
  [/^Enter the start date/, "start"],
  [/^Enter the end date|^The end date must/, "end"],
  [/^Explain how shelter pet/, "redemption"],
  [/^Enter the merchant terms/, "terms"],
  [/^Enter a destination link/, "destination"],
];
export function problemField(message?: string) {
  return problemFields.find(([match]) => match.test(message ?? ""))?.[1];
}

/** A real radio input in a 44 px choice card; the hint is its description. */
function Choice({
  name,
  value,
  label,
  hint,
  checked,
  defaultChecked,
  onChange,
}: {
  name: string;
  value: string;
  label: ReactNode;
  hint?: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: ChangeEventHandler<HTMLInputElement>;
}) {
  const hintId = useId();
  return (
    <label className="rewardChoice">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        defaultChecked={defaultChecked}
        onChange={onChange}
        aria-describedby={hint ? hintId : undefined}
      />
      <span className="rewardChoiceText">
        <span className="rewardChoiceLabel">{label}</span>
        {hint && (
          <span className="rewardChoiceHint" id={hintId}>
            {hint}
          </span>
        )}
      </span>
    </label>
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
        {!derivesCertifiedQuantity && (
          <Field label={<>Shelter pet Guardian {valueLabel}</>}>
            <input
              name="certifiedValue"
              required
              inputMode={numeric ? "decimal" : "numeric"}
              defaultValue={benefitInputValue(certified)}
            />
          </Field>
        )}
        {reward !== "certified_only" && (
          <Field label={<>Everyone else {valueLabel}</>}>
            <input
              name="standardValue"
              required
              inputMode={numeric ? "decimal" : "numeric"}
              defaultValue={benefitInputValue(initial?.standard)}
            />
          </Field>
        )}
      </div>
      {reward === "doubled" && (
        <p className="rewardHelp">
          {derivesCertifiedQuantity
            ? "Both share the purchase quantity, discount and reward item. Shelter pet Guardians get twice everyone else’s reward quantity."
            : "Use the same reward for both. The shelter pet Guardian quantity must be exactly twice everyone else’s."}
        </p>
      )}
      {kind === "buy_x_get_y" && (
        <div className="structuredOfferColumns">
          <Field label="Purchase quantity">
            <input
              name="buyQuantity"
              required
              inputMode="numeric"
              defaultValue={
                certified?.kind === "buy_x_get_y" ? certified.buy_quantity : 1
              }
            />
          </Field>
          <Field label="Reward discount (%)">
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
          </Field>
        </div>
      )}
      {!numeric && (
        <>
          <Field label="Reward item">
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
          </Field>
          {!rewardPick && (
            <Field
              label={
                <>
                  Reward item name{kind === "buy_x_get_y" ? " (optional)" : ""}
                </>
              }
            >
              <input
                name="rewardLabel"
                maxLength={120}
                required={kind === "free_item"}
                defaultValue={initialLabel}
              />
            </Field>
          )}
        </>
      )}
    </>
  );
}
