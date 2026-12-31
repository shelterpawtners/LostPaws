import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { Button, EmptyState, Field, PageHeader } from "../design/ui";
import {
  catalogPermissions,
  loadBusinessCatalog,
  loadCatalogOrganizations,
  marketSideNames,
  marketSides,
  type MarketSide,
} from "../lib/business-catalog";
import {
  resolveDefaultOrgId,
  selectedOrgStorageKey,
} from "../lib/organization-selection";
import {
  readStructuredVersion,
  runStructuredOfferOperation,
  type ExistingOfferDraft,
} from "../lib/structured-offer-data";
import {
  offerOperationFailure,
  type DraftPreview,
} from "../lib/structured-offer";
import {
  loadManagedOffersWithTerms,
  type ManagedOffer,
} from "../lib/managed-offers";
import { BusinessTermsStep } from "./BusinessTermsStep";
import { FirstOfferSetup } from "./FirstOfferSetup";
import { OfferHoldNotices } from "./OfferHoldNotices";
import { RewardRuleNotice } from "./RewardRuleNotice";
import { LiveOfferAddressPrompt } from "./ShopAddressForm";
import { BusinessOfferActions } from "./BusinessOfferActions";
import {
  PledgesEndingNotice,
  pledgeForOffer,
  usePartnerPledges,
} from "./giving/PartnerPledges";
import { StructuredOfferForm } from "./StructuredOfferForm";
import { StructuredOfferPreview } from "./StructuredOfferPreview";
import "./structured-offer.css";

export function StructuredOffers({ userId }: { userId: string }) {
  const [account, setAccount] =
    useState<Awaited<ReturnType<typeof loadCatalogOrganizations>>>();
  const [orgId, setOrgId] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadCatalogOrganizations(userId).then(
      (result) => {
        if (cancelled) return;
        let org = result.orgs[0]?.id ?? "";
        try {
          org = resolveDefaultOrgId(result.orgs, userId);
        } catch {
          /* Browser storage is optional. */
        }
        setOrgId(org);
        setAccount(result);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, userId]);

  const org = account?.orgs.find(({ id }) => id === orgId);
  const live = org?.status === "active";
  const permissions =
    org && catalogPermissions(org.role, !!account?.isPlatformAdmin);
  const canWrite = live && !!permissions?.canEditCatalog;

  return (
    <section
      className="section shell formPage structuredOfferPage"
      aria-labelledby="structured-offer-title"
    >
      <Link className="structuredOfferLink" to="/business">
        Back to business profile
      </Link>
      <PageHeader
        titleId="structured-offer-title"
        title="Structured offer builder"
        lead="
        Set the benefit, eligibility and catalog scope, then review the offer
        before publishing.
      "
      />
      {failed && (
        <div className="notice" role="alert">
          <p>We couldn’t load your businesses.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {!account && !failed && <p role="status">Loading businesses…</p>}
      {account && !org && (
        <p>No business organization is available for this account.</p>
      )}
      {account && org && (
        <>
          <Field className="managedOfferBusiness" label="Business">
            <select
              value={orgId}
              disabled={editorOpen}
              onChange={(event) => {
                const id = event.currentTarget.value;
                setOrgId(id);
                try {
                  localStorage.setItem(selectedOrgStorageKey(userId), id);
                } catch {
                  /* This visit can use the selection. */
                }
              }}
            >
              {account.orgs.map(({ id, public_name }) => (
                <option key={id} value={id}>
                  {public_name}
                </option>
              ))}
            </select>
          </Field>
          {!live && (
            <BusinessTermsStep
              key={`terms-${org.id}`}
              organizationId={org.id}
              onStatus={(status) => {
                if (status !== "active") return;
                setAccount({
                  ...account,
                  orgs: account.orgs.map((item) =>
                    item.id === org.id ? { ...item, status: "active" } : item,
                  ),
                });
              }}
            />
          )}
          <BusinessOffers
            key={org.id}
            organizationId={org.id}
            businessName={org.public_name}
            live={live}
            canWrite={canWrite}
            canActivateSide={live && !!permissions?.canActivateSide}
            onEditorChange={setEditorOpen}
          />
        </>
      )}
    </section>
  );
}

type EditorSelection =
  | { kind: "new" }
  | {
      kind: "edit" | "view" | "duplicate";
      versionId: string;
      side: MarketSide;
    };

function BusinessOffers({
  organizationId,
  businessName,
  live,
  canWrite,
  canActivateSide,
  onEditorChange,
}: {
  organizationId: string;
  businessName: string;
  live: boolean;
  canWrite: boolean;
  canActivateSide: boolean;
  onEditorChange: (open: boolean) => void;
}) {
  const [workspace, setWorkspace] = useState<{
    catalog: Awaited<ReturnType<typeof loadBusinessCatalog>>;
    offers: ManagedOffer[];
  }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<EditorSelection>();
  const [existing, setExisting] = useState<ExistingOfferDraft>();
  const [memberPreview, setMemberPreview] = useState<DraftPreview>();
  const [openFailed, setOpenFailed] = useState(false);
  const [openAttempt, setOpenAttempt] = useState(0);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const pendingAction = useRef(false);
  const pledges = usePartnerPledges(organizationId, attempt);
  const startAfterLoad = useRef(false);

  function refresh() {
    setWorkspace(undefined);
    setLoadFailed(false);
    setAttempt((count) => count + 1);
  }

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      loadBusinessCatalog(organizationId),
      loadManagedOffersWithTerms(organizationId),
    ]).then(
      ([catalog, offers]) => {
        if (!cancelled) {
          setWorkspace({ catalog, offers });
          setLoadFailed(false);
          if (startAfterLoad.current) {
            startAfterLoad.current = false;
            setSelection({ kind: "new" });
            onEditorChange(true);
          }
        }
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, organizationId]);

  useEffect(() => {
    if (!selection || selection.kind === "new") return;
    let cancelled = false;
    const request =
      selection.kind === "view"
        ? runStructuredOfferOperation("preview_structured_offer", {
            p_offer_version_id: selection.versionId,
          }).then((preview) => {
            if (!cancelled) setMemberPreview(preview);
          })
        : readStructuredVersion(
            organizationId,
            selection.versionId,
            selection.side,
            selection.kind === "edit",
          ).then((version) => {
            if (!cancelled) setExisting(version);
          });
    void request.catch(() => {
      if (!cancelled) setOpenFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [openAttempt, organizationId, selection]);

  function select(next?: EditorSelection) {
    setExisting(undefined);
    setMemberPreview(undefined);
    setOpenFailed(false);
    setActionError("");
    setSelection(next);
    onEditorChange(!!next);
    if (!next) refresh();
  }

  function reload(next: EditorSelection) {
    select(next);
    setOpenAttempt((count) => count + 1);
  }

  async function perform(work: () => Promise<void>) {
    if (!canWrite || pendingAction.current) return;
    pendingAction.current = true;
    setActionBusy(true);
    setActionError("");
    setNotice("");
    try {
      await work();
    } catch (error) {
      setActionError(offerOperationFailure(error).message);
    } finally {
      pendingAction.current = false;
      setActionBusy(false);
    }
  }

  if (!workspace)
    return loadFailed ? (
      <div className="notice" role="alert">
        <p>We couldn’t load the catalog and structured offers.</p>
        <Button type="button" variant="secondary" onClick={refresh}>
          Try again
        </Button>
      </div>
    ) : (
      <p role="status">Loading catalog and offers…</p>
    );

  const activeSides = marketSides.filter((side) =>
    workspace.catalog.sides.some(
      (record) => record.market_side === side && record.status === "active",
    ),
  );
  if (!selection) {
    const rows = workspace.offers;
    return (
      <section
        className="panel structuredOfferPanel"
        aria-labelledby="structured-drafts-title"
      >
        <div className="managedOfferToolbar">
          <h2 id="structured-drafts-title">
            Structured offers
            {rows.length > 0 && (
              <span className="managedOfferCount"> ({rows.length})</span>
            )}
          </h2>
          {canWrite && activeSides.length > 0 && (
            <Button
              type="button"
              variant="primary"
              disabled={actionBusy}
              onClick={() => select({ kind: "new" })}
            >
              <Plus aria-hidden="true" />
              Create structured offer
            </Button>
          )}
        </div>
        {canWrite &&
          !activeSides.length &&
          (canActivateSide ? (
            <FirstOfferSetup
              organizationId={organizationId}
              onReady={() => {
                // The builder opens as soon as the new side has loaded.
                startAfterLoad.current = true;
                refresh();
              }}
            />
          ) : (
            <p>
              Ask an owner or administrator to choose Pets or People for this
              business. Then you can start an offer.
            </p>
          ))}
        {live && !canWrite && <p>Your role can preview saved offers.</p>}
        <RewardRuleNotice organizationId={organizationId} version={workspace} />
        <OfferHoldNotices
          organizationId={organizationId}
          version={workspace}
          titleOf={(id) => rows.find((offer) => offer.id === id)?.title}
        />
        {live && canWrite && (
          <LiveOfferAddressPrompt
            organizationId={organizationId}
            liveVersionIds={rows.flatMap((offer) =>
              offer.versions
                .filter(({ status }) =>
                  ["published", "scheduled"].includes(status),
                )
                .map(({ id }) => id),
            )}
          />
        )}
        {notice && <p role="status">{notice}</p>}
        {actionError && <p role="alert">{actionError}</p>}
        <PledgesEndingNotice pledges={pledges ?? []} />
        {rows.length ? (
          <ul className="managedOfferList">
            {rows.map((offer) => (
              <BusinessOfferActions
                key={offer.id}
                offer={offer}
                organizationId={organizationId}
                businessName={businessName}
                pledge={pledges && pledgeForOffer(pledges, offer.id)}
                pledgeMissing={!!pledges && !pledgeForOffer(pledges, offer.id)}
                onPledged={() => {
                  setNotice("Shelter pledge saved.");
                  refresh();
                }}
                activeSides={activeSides}
                canWrite={canWrite}
                busy={actionBusy}
                open={(kind, versionId, side) =>
                  select({ kind, versionId, side })
                }
                revise={(side) =>
                  void perform(async () => {
                    const draft = await runStructuredOfferOperation(
                      "start_structured_offer_revision",
                      { p_offer_id: offer.id },
                    );
                    select({
                      kind: "edit",
                      versionId: draft.offer_version_id,
                      side,
                    });
                  })
                }
                changeStatus={(action) =>
                  void perform(async () => {
                    const result = await runStructuredOfferOperation(
                      "set_structured_offer_status",
                      { p_offer_id: offer.id, p_action: action },
                    );
                    const labels = {
                      active: "resumed",
                      suspended: "paused",
                      expired: "ended",
                    };
                    setNotice("Offer " + labels[result.offer_status] + ".");
                    refresh();
                  })
                }
              />
            ))}
          </ul>
        ) : canActivateSide && !activeSides.length ? null : (
          <EmptyState title="No structured offers yet." headingLevel={3} />
        )}
        {loadFailed && (
          <div role="alert">
            <p>We couldn’t refresh your offers.</p>
            <Button type="button" variant="secondary" onClick={refresh}>
              Try again
            </Button>
          </div>
        )}
      </section>
    );
  }

  return (
    <>
      <Button type="button" variant="secondary" onClick={() => select()}>
        Back to structured offers
      </Button>
      {openFailed && (
        <div className="notice" role="alert">
          <p>
            This offer version couldn’t be opened. Its status or your access may
            have changed.
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => reload(selection)}
          >
            Try again
          </Button>
        </div>
      )}
      {!openFailed &&
        selection.kind !== "new" &&
        !existing &&
        !memberPreview && <p role="status">Loading saved offer…</p>}
      {canWrite && (selection.kind === "new" || existing) && (
        <StructuredOfferForm
          key={openAttempt}
          organizationId={organizationId}
          businessName={businessName}
          catalog={workspace.catalog}
          sides={activeSides}
          initial={selection.kind === "edit" ? existing : undefined}
          template={
            selection.kind === "duplicate" && existing
              ? {
                  side: existing.side,
                  data: {
                    ...existing.data,
                    starts_at: null,
                    ends_at: null,
                    open_ended: false,
                  },
                }
              : undefined
          }
          run={runStructuredOfferOperation}
          reloadDraft={(versionId, side) =>
            reload({ kind: "edit", versionId, side })
          }
          finish={() => select()}
        />
      )}
      {memberPreview && (
        <section
          className="panel structuredOfferPanel"
          aria-labelledby="structured-readonly-title"
        >
          <h2 id="structured-readonly-title">Offer preview</h2>
          <StructuredOfferPreview preview={memberPreview} showIssues={false} />
        </section>
      )}
    </>
  );
}
