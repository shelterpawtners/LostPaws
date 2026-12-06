import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  businessCatalogPath,
  catalogPermissions,
  loadBusinessCatalog,
  loadCatalogOrganizations,
  marketSideNames,
  marketSides,
} from "../lib/business-catalog";
import {
  resolveDefaultOrgId,
  selectedOrgStorageKey,
} from "../lib/organization-selection";
import {
  loadStructuredOffers,
  readStructuredDraft,
  runStructuredOfferOperation,
  type ExistingOfferDraft,
} from "../lib/structured-offer-data";
import type { DraftPreview } from "../lib/structured-offer";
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
      <Link className="structuredOfferLink" to="/partner/offers">
        Back to partner offers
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
    offers: Awaited<ReturnType<typeof loadStructuredOffers>>;
  }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<string>();
  const [publishedSelection, setPublishedSelection] = useState(false);
  const [existing, setExisting] = useState<ExistingOfferDraft>();
  const [memberPreview, setMemberPreview] = useState<DraftPreview>();
  const [openFailed, setOpenFailed] = useState(false);
  const [openAttempt, setOpenAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      loadBusinessCatalog(organizationId),
      loadStructuredOffers(organizationId),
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
    if (!selection || selection === "new") return;
    let cancelled = false;
    const request =
      canWrite && !publishedSelection
        ? readStructuredDraft(organizationId, selection).then((draft) => {
            if (!cancelled) setExisting(draft);
          })
        : runStructuredOfferOperation("preview_structured_offer", {
            p_offer_version_id: selection,
          }).then((preview) => {
            if (!cancelled) setMemberPreview(preview);
          });
    void request.catch(() => {
      if (!cancelled) setOpenFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [canWrite, openAttempt, organizationId, publishedSelection, selection]);

  function select(versionId?: string, published = false) {
    setExisting(undefined);
    setMemberPreview(undefined);
    setOpenFailed(false);
    setSelection(versionId);
    setPublishedSelection(published);
    onEditorChange(!!versionId);
    if (!versionId) setAttempt((count) => count + 1);
  }

  function reloadDraft(versionId: string, published = false) {
    select(versionId, published);
    setOpenAttempt((count) => count + 1);
  }

  if (!workspace)
    return loadFailed ? (
      <div className="notice" role="alert">
        <p>We couldn’t load the catalog and structured offers.</p>
        <button
          type="button"
          className="btn quiet"
          onClick={() => {
            setLoadFailed(false);
            setAttempt(attempt + 1);
          }}
        >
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
  if (!selection)
    return (
      <section
        className="panel structuredOfferPanel"
        aria-labelledby="structured-drafts-title"
      >
        <h2 id="structured-drafts-title">Structured offers</h2>
        {canWrite && activeSides.length > 0 && (
          <button type="button" className="btn" onClick={() => select("new")}>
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
        {workspace.offers.length ? (
          <ul className="structuredOfferDrafts">
            {workspace.offers.map((offer) => (
              <li key={offer.id}>
                <button
                  type="button"
                  className="btn quiet"
                  onClick={() => select(offer.id, offer.status !== "draft")}
                >
                  {offer.status !== "draft"
                    ? "View offer"
                    : canWrite
                      ? "Edit draft"
                      : "Preview draft"}{" "}
                  {offer.title || "Untitled offer"}
                </button>
                <span className="structuredOfferVersion">
                  {marketSideNames[offer.side]} · {offer.status} · Version{" "}
                  {offer.version_number}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>No structured offers yet.</p>
        )}
        {loadFailed && (
          <p role="alert">
            We couldn’t refresh your offers. Reopen the builder to try again.
          </p>
        )}
      </section>
    );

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
            onClick={() => reloadDraft(selection, publishedSelection)}
          >
            Try again
          </button>
        </div>
      )}
      {!openFailed && selection !== "new" && !existing && !memberPreview && (
        <p role="status">Loading saved offer…</p>
      )}
      {canWrite && (selection === "new" || existing) && (
        <StructuredOfferForm
          key={`${selection}:${openAttempt}`}
          organizationId={organizationId}
          catalog={workspace.catalog}
          sides={activeSides}
          initial={existing}
          run={runStructuredOfferOperation}
          reloadDraft={reloadDraft}
          finish={() => reloadDraft("new")}
        />
      )}
      {memberPreview && (
        <section
          className="panel structuredOfferPanel"
          aria-labelledby="structured-readonly-title"
        >
          <h2 id="structured-readonly-title">Offer preview</h2>
          <StructuredOfferPreview
            preview={memberPreview}
            showIssues={!publishedSelection}
          />
        </section>
      )}
    </>
  );
}
