import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  businessCatalogPath,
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
  canConvertOffer,
  loadManagedOffers,
  type ManagedOffer,
} from "../lib/managed-offers";
import { BusinessOfferActions } from "./BusinessOfferActions";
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
  const canWrite =
    org?.status === "active" &&
    catalogPermissions(org.role, !!account?.isPlatformAdmin).canEditCatalog;

  return (
    <section
      className="section shell formPage structuredOfferPage"
      aria-labelledby="structured-offer-title"
    >
      <Link className="structuredOfferLink" to="/business">
        Back to business profile
      </Link>
      <h1 id="structured-offer-title">Structured offer builder</h1>
      <p>
        Set the benefit, eligibility and catalog scope, then review the offer
        before publishing.
      </p>
      {failed && (
        <div className="notice" role="alert">
          <p>We couldn’t load your businesses.</p>
          <button
            type="button"
            className="btn quiet"
            onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {!account && !failed && <p role="status">Loading businesses…</p>}
      {account && !org && (
        <p>No business organization is available for this account.</p>
      )}
      {account && org && (
        <>
          <label>
            Business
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
          </label>
          <BusinessOffers
            key={org.id}
            organizationId={org.id}
            canWrite={canWrite}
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
  canWrite,
  onEditorChange,
}: {
  organizationId: string;
  canWrite: boolean;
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

  function refresh() {
    // A converted or revised offer can have a different current version.
    setWorkspace(undefined);
    setLoadFailed(false);
    setAttempt((count) => count + 1);
  }

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      loadBusinessCatalog(organizationId),
      loadManagedOffers(organizationId),
    ]).then(
      ([catalog, offers]) => {
        if (!cancelled) {
          setWorkspace({ catalog, offers });
          setLoadFailed(false);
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
        <button type="button" className="btn quiet" onClick={refresh}>
          Try again
        </button>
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
    const rows = workspace.offers.filter(
      (offer) => offer.side || (canWrite && canConvertOffer(offer)),
    );
    return (
      <section
        className="panel structuredOfferPanel"
        aria-labelledby="structured-drafts-title"
      >
        <h2 id="structured-drafts-title">Structured offers</h2>
        {canWrite && activeSides.length > 0 && (
          <button
            type="button"
            className="btn"
            disabled={actionBusy}
            onClick={() => select({ kind: "new" })}
          >
            Create structured offer
          </button>
        )}
        {canWrite && !activeSides.length && (
          <p>
            <Link className="structuredOfferLink" to={businessCatalogPath}>
              Activate a market side in the business catalog
            </Link>{" "}
            to start a structured offer.
          </p>
        )}
        {!canWrite && <p>Your role can preview saved offers.</p>}
        {notice && <p role="status">{notice}</p>}
        {actionError && <p role="alert">{actionError}</p>}
        {rows.length ? (
          <ul className="managedOfferList">
            {rows.map((offer) => (
              <BusinessOfferActions
                key={offer.id}
                offer={offer}
                organizationId={organizationId}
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
                convert={(side) =>
                  void perform(async () => {
                    const draft = await runStructuredOfferOperation(
                      "convert_legacy_offer",
                      { p_offer_id: offer.id, p_market_side: side },
                    );
                    select({
                      kind: "edit",
                      versionId: draft.offer_version_id,
                      side,
                    });
                  })
                }
              />
            ))}
          </ul>
        ) : (
          <p>No structured offers yet.</p>
        )}
        {loadFailed && (
          <div role="alert">
            <p>We couldn’t refresh your offers.</p>
            <button type="button" className="btn quiet" onClick={refresh}>
              Try again
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <>
      <button type="button" className="btn quiet" onClick={() => select()}>
        Back to structured offers
      </button>
      {openFailed && (
        <div className="notice" role="alert">
          <p>
            This offer version couldn’t be opened. Its status or your access may
            have changed.
          </p>
          <button
            type="button"
            className="btn quiet"
            onClick={() => reload(selection)}
          >
            Try again
          </button>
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
          catalog={workspace.catalog}
          sides={activeSides}
          initial={selection.kind === "edit" ? existing : undefined}
          template={
            selection.kind === "duplicate" && existing
              ? {
                  side: existing.side,
                  data: { ...existing.data, starts_at: null, ends_at: null },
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
