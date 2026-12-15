import { Button } from "../design/ui";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  catalogFailure,
  catalogPermissions,
  catalogReorderLimit,
  loadBusinessCatalog,
  loadCatalogOrganizations,
  marketSideNames,
  marketSides,
  moveCatalogItem,
  reorderCatalogItems,
  runCatalogOperation,
  sortCatalogGroups,
  sortCatalogItems,
  type BusinessCatalog as Catalog,
  type CatalogGroup,
  type CatalogItem,
  type CatalogOrganization,
  type MarketSide,
} from "../lib/business-catalog";
import {
  resolveDefaultOrgId,
  selectedOrgStorageKey,
} from "../lib/organization-selection";
import { structuredOfferPath } from "../lib/structured-offer";
import "./business-catalog.css";

const initialSide: MarketSide = "pets";
const initialItemKind = "service";
const initialItemStatus = "draft";
const groupPositionStep = 10;
const maxGroupPosition = 10_000;
const statusLabels: Record<string, string> = {
  active: "Active",
  draft: "Draft",
  ended: "Ended",
  paused: "Paused",
  retired: "Retired",
};
const itemKindLabels: Record<string, string> = {
  product: "Product",
  service: "Service",
};

type Editor =
  | { type: "group"; record?: CatalogGroup }
  | { type: "item"; record?: CatalogItem }
  | { type: "retireGroup"; record: CatalogGroup }
  | { type: "retireItem"; record: CatalogItem };

export function BusinessCatalog({ userId }: { userId: string }) {
  const [account, setAccount] =
    useState<Awaited<ReturnType<typeof loadCatalogOrganizations>>>();
  const [organizationId, setOrganizationId] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadCatalogOrganizations(userId).then(
      (result) => {
        if (cancelled) return;
        let selected =
          [...result.orgs].sort((a, b) => a.id.localeCompare(b.id))[0]?.id ??
          "";
        try {
          selected = resolveDefaultOrgId(result.orgs, userId);
        } catch {
          // Browser storage can be unavailable. The selector still works.
        }
        setOrganizationId(selected);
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

  const organization = account?.orgs.find((org) => org.id === organizationId);
  return (
    <section
      className="section shell formPage businessCatalog"
      aria-labelledby="catalog-title"
    >
      <Link to="/business">Back to business profile</Link>
      <h1 id="catalog-title">Business catalog</h1>
      {failed && (
        <div role="alert">
          <p>We couldn’t load your businesses.</p>
          <Button
            onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {!failed && !account && <p role="status">Loading businesses…</p>}
      {account && !organization && <p>This account has no business profile.</p>}
      {account && organization && (
        <>
          <label>
            Business
            <select
              value={organizationId}
              disabled={editing}
              onChange={(event) => {
                const id = event.currentTarget.value;
                setOrganizationId(id);
                try {
                  localStorage.setItem(selectedOrgStorageKey(userId), id);
                } catch {
                  /* Selection still works for this visit. */
                }
              }}
            >
              {account.orgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.public_name}
                </option>
              ))}
            </select>
          </label>
          <OrganizationCatalog
            key={organization.id}
            organization={organization}
            isPlatformAdmin={account.isPlatformAdmin}
            onEditing={setEditing}
          />
        </>
      )}
    </section>
  );
}

function OrganizationCatalog({
  organization,
  isPlatformAdmin,
  onEditing,
}: {
  organization: CatalogOrganization;
  isPlatformAdmin: boolean;
  onEditing: (editing: boolean) => void;
}) {
  const [side, setSide] = useState<MarketSide>(initialSide);
  const [catalog, setCatalog] = useState<Catalog>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failure, setFailure] = useState<ReturnType<typeof catalogFailure>>();
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<Editor>();
  const inFlight = useRef(false);
  const origin = useRef<HTMLButtonElement>(null);
  const sideHeading = useRef<HTMLHeadingElement>(null);
  const itemHeadings = useRef(new Map<string, HTMLHeadingElement>());
  const focusAfterClose = useRef<{
    itemId?: string;
    opener: HTMLButtonElement | null;
  }>(null);
  const { canActivateSide, canEditCatalog } = catalogPermissions(
    organization.role,
    isPlatformAdmin,
  );
  const organizationId = organization.id;

  useLayoutEffect(() => {
    const target = focusAfterClose.current;
    if (!target) return;
    focusAfterClose.current = null;
    const moved = target.itemId
      ? itemHeadings.current.get(target.itemId)
      : undefined;
    if (moved) moved.focus();
    else if (target.opener?.isConnected && !target.opener.disabled)
      target.opener.focus();
    else sideHeading.current?.focus();
  });

  useEffect(() => {
    let cancelled = false;
    void loadBusinessCatalog(organizationId).then(
      (data) => {
        if (!cancelled) setCatalog(data);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [organizationId]);

  const sideStatus = (marketSide: MarketSide) =>
    catalog?.sides.find((record) => record.market_side === marketSide)?.status;
  const isActiveBusiness = organization.status === "active";
  const canAdd =
    canEditCatalog && isActiveBusiness && sideStatus(side) === "active";
  const canReorder = canEditCatalog && isActiveBusiness && !!sideStatus(side);
  const groups = sortCatalogGroups(
    (catalog?.groups ?? []).filter((group) => group.market_side === side),
  );
  const items = sortCatalogItems(
    (catalog?.items ?? []).filter((item) => item.market_side === side),
  );
  const activeGroups = groups.filter((group) => group.status === "active");
  const lists = new Map<string | null, CatalogItem[]>();
  for (const item of items) {
    const list = lists.get(item.item_group_id);
    if (list) list.push(item);
    else lists.set(item.item_group_id, [item]);
  }
  const listIds = [...groups.map(({ id }) => id), null];
  const controlsLocked = busy || !!editor || !catalog;

  function openEditor(next: Editor, opener: HTMLButtonElement) {
    origin.current = opener;
    setFailure(undefined);
    setFeedback("");
    setEditor(next);
    onEditing(true);
  }

  function closeEditor(focusItemId?: string) {
    focusAfterClose.current = { itemId: focusItemId, opener: origin.current };
    setEditor(undefined);
    setFailure(undefined);
    onEditing(false);
  }

  async function reload() {
    setCatalog(undefined);
    setLoadFailed(false);
    try {
      setCatalog(await loadBusinessCatalog(organizationId));
    } catch {
      setLoadFailed(true);
    }
  }

  async function perform(
    operation: () => Promise<unknown>,
    success: string,
    moveItemId?: string,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    onEditing(true);
    setFailure(undefined);
    setFeedback("");
    try {
      await operation();
    } catch (error) {
      setFailure(catalogFailure(error, !!moveItemId));
      inFlight.current = false;
      setBusy(false);
      onEditing(!!editor);
      return;
    }
    setFeedback(success);
    await reload();
    inFlight.current = false;
    setBusy(false);
    closeEditor(moveItemId);
  }

  function moveItem(
    item: CatalogItem,
    ids: readonly string[],
    direction: -1 | 1,
    opener: HTMLButtonElement,
  ) {
    const order = moveCatalogItem(ids, item.id, direction);
    if (!order) return;
    origin.current = opener;
    void perform(
      () =>
        reorderCatalogItems({
          p_organization_id: organizationId,
          p_market_side: side,
          p_item_group_id: item.item_group_id,
          p_item_ids: order,
        }),
      "Item order saved.",
      item.id,
    );
  }

  return (
    <>
      <p role="status">
        {feedback || (!catalog && !loadFailed ? "Loading catalog…" : "")}
      </p>
      {loadFailed && (
        <div role="alert">
          <p>We couldn’t load the current catalog.</p>
          <Button onClick={() => void reload()}>Reload catalog</Button>
        </div>
      )}
      {catalog && (
        <>
          <section aria-labelledby="market-sides-title">
            <h2 id="market-sides-title">Who you serve</h2>
            <ul className="catalogSides">
              {marketSides.map((marketSide) => {
                const status = sideStatus(marketSide);
                const label = marketSideNames[marketSide];
                return (
                  <li className="panel" key={marketSide}>
                    <h3>{label}</h3>
                    <p>{statusLabels[status ?? ""] ?? "Not active"}</p>
                    {canActivateSide &&
                      isActiveBusiness &&
                      status !== "active" && (
                        <Button
                          variant={
                            marketSide === side && !editor && !failure?.stale
                              ? "primary"
                              : "secondary"
                          }
                          disabled={controlsLocked}
                          onClick={(event) => {
                            origin.current = event.currentTarget;
                            void perform(
                              () =>
                                runCatalogOperation(
                                  "set_organization_market_side",
                                  {
                                    p_organization_id: organizationId,
                                    p_market_side: marketSide,
                                    p_action: "activate",
                                  },
                                ),
                              `${label} is active.`,
                            );
                          }}
                        >
                          Activate {label}
                        </Button>
                      )}
                  </li>
                );
              })}
            </ul>
          </section>
          <section aria-labelledby="catalog-side-title">
            <h2 id="catalog-side-title" ref={sideHeading} tabIndex={-1}>
              Manage catalog
            </h2>
            <fieldset className="catalogSidePicker" disabled={controlsLocked}>
              <legend>Show items for</legend>
              {marketSides.map((marketSide) => (
                <label key={marketSide}>
                  <input
                    type="radio"
                    name="catalog-market-side"
                    checked={marketSide === side}
                    onChange={() => {
                      setSide(marketSide);
                      setFailure(undefined);
                      setFeedback("");
                    }}
                  />
                  {marketSideNames[marketSide]}
                </label>
              ))}
            </fieldset>
            {!canEditCatalog && <p>Your role can view this catalog.</p>}
            {canEditCatalog && !canAdd && (
              <p>
                Your business and the catalog for{" "}
                {marketSideNames[side].toLowerCase()} must be active before you
                can add items.
              </p>
            )}
            {failure && (
              <div className="notice" role="alert">
                <p>{failure.message}</p>
                {failure.stale && (
                  <Button
                    onClick={() => {
                      closeEditor();
                      void reload();
                    }}
                  >
                    {editor
                      ? "Reload catalog and close editor"
                      : "Reload catalog"}
                  </Button>
                )}
              </div>
            )}
            {editor && (
              <CatalogEditor
                editor={editor}
                organizationId={organizationId}
                side={side}
                groups={groups}
                items={items}
                busy={busy}
                stale={!!failure?.stale}
                onApply={perform}
                onCancel={closeEditor}
              />
            )}
            <div className="catalogColumns">
              <section className="panel" aria-labelledby="catalog-items-title">
                <h3 id="catalog-items-title">Items</h3>
                {canAdd && (
                  <Button
                    variant={editor || failure?.stale ? "secondary" : "primary"}
                    disabled={controlsLocked}
                    onClick={(event) =>
                      openEditor({ type: "item" }, event.currentTarget)
                    }
                  >
                    Add item
                  </Button>
                )}
                {items.length === 0 && (
                  <div className="catalogEmpty">
                    <p>
                      No items for {marketSideNames[side].toLowerCase()} yet.
                    </p>
                    {canEditCatalog && !editor && (
                      <p>
                        To make an offer without adding individual items, choose
                        “Everything I sell” in the{" "}
                        <Link to={structuredOfferPath}>Reward Builder</Link>.
                      </p>
                    )}
                  </div>
                )}
                {listIds.map((groupId) => {
                  const list = lists.get(groupId);
                  if (!list?.length) return null;
                  const group = groups.find((entry) => entry.id === groupId);
                  const orderedIds = list
                    .filter(({ status }) => status !== "retired")
                    .map(({ id }) => id);
                  const positionById = new Map(
                    orderedIds.map((id, index) => [id, index]),
                  );
                  const listTitle = group?.name ?? "Ungrouped";
                  return (
                    <div
                      key={groupId ?? "ungrouped"}
                      className="catalogItemList"
                    >
                      <h4>{listTitle}</h4>
                      {canReorder &&
                        orderedIds.length > catalogReorderLimit && (
                          <p>
                            This list has more than 1,000 current items. Shorten
                            it before changing the order.
                          </p>
                        )}
                      <ul
                        className="catalogRecords"
                        aria-label={listTitle + " items"}
                      >
                        {list.map((item) => {
                          const position = positionById.get(item.id);
                          const activeGroupOrUngrouped =
                            !item.item_group_id ||
                            activeGroups.some(
                              (record) => record.id === item.item_group_id,
                            );
                          return (
                            <li key={item.id}>
                              <h5
                                tabIndex={-1}
                                ref={(node) => {
                                  if (node)
                                    itemHeadings.current.set(item.id, node);
                                  else itemHeadings.current.delete(item.id);
                                }}
                              >
                                {item.display_name}
                              </h5>
                              <p>
                                {statusLabels[item.status] ?? "Unknown status"}
                                {" · "}
                                {itemKindLabels[item.kind] ?? "Other item"}
                                {" · "}
                                {group?.name ?? "Ungrouped"}
                                {group?.status === "retired"
                                  ? " (retired group)"
                                  : ""}
                              </p>
                              {canEditCatalog && item.status !== "retired" && (
                                <div className="catalogActions">
                                  {canReorder &&
                                    position !== undefined &&
                                    orderedIds.length > 1 &&
                                    orderedIds.length <=
                                      catalogReorderLimit && (
                                      <>
                                        <button
                                          type="button"
                                          className="btn"
                                          aria-label={
                                            "Move " + item.display_name + " up"
                                          }
                                          disabled={
                                            controlsLocked ||
                                            !!failure?.stale ||
                                            position === 0
                                          }
                                          onClick={(event) =>
                                            moveItem(
                                              item,
                                              orderedIds,
                                              -1,
                                              event.currentTarget,
                                            )
                                          }
                                        >
                                          Move up
                                        </button>
                                        <button
                                          type="button"
                                          className="btn"
                                          aria-label={
                                            "Move " +
                                            item.display_name +
                                            " down"
                                          }
                                          disabled={
                                            controlsLocked ||
                                            !!failure?.stale ||
                                            position === orderedIds.length - 1
                                          }
                                          onClick={(event) =>
                                            moveItem(
                                              item,
                                              orderedIds,
                                              1,
                                              event.currentTarget,
                                            )
                                          }
                                        >
                                          Move down
                                        </button>
                                      </>
                                    )}
                                  <button
                                    type="button"
                                    className="btn"
                                    disabled={controlsLocked}
                                    aria-label={`Edit item ${item.display_name}`}
                                    onClick={(event) =>
                                      openEditor(
                                        { type: "item", record: item },
                                        event.currentTarget,
                                      )
                                    }
                                  >
                                    Edit
                                  </button>
                                  {canAdd &&
                                    item.status === "draft" &&
                                    activeGroupOrUngrouped && (
                                      <button
                                        type="button"
                                        className="btn"
                                        disabled={controlsLocked}
                                        aria-label={`Activate item ${item.display_name}`}
                                        onClick={(event) => {
                                          origin.current = event.currentTarget;
                                          void perform(
                                            () =>
                                              runCatalogOperation(
                                                "set_catalog_item_status",
                                                {
                                                  p_item_id: item.id,
                                                  p_action: "activate",
                                                },
                                              ),
                                            "Item activated.",
                                          );
                                        }}
                                      >
                                        Activate
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    className="btn"
                                    disabled={controlsLocked}
                                    aria-label={`Retire item ${item.display_name}`}
                                    onClick={(event) =>
                                      openEditor(
                                        { type: "retireItem", record: item },
                                        event.currentTarget,
                                      )
                                    }
                                  >
                                    Retire
                                  </button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </section>
              <details className="panel" open={groups.length > 0}>
                <summary>Organize items (optional)</summary>
                <section aria-labelledby="catalog-groups-title">
                  <h3 id="catalog-groups-title">Groups</h3>
                  {canAdd && (
                    <button
                      type="button"
                      className="btn"
                      disabled={controlsLocked}
                      onClick={(event) =>
                        openEditor({ type: "group" }, event.currentTarget)
                      }
                    >
                      Add group
                    </button>
                  )}
                  {groups.length === 0 && <p>No groups yet.</p>}
                  <ul className="catalogRecords">
                    {groups.map((group) => (
                      <li key={group.id}>
                        <h4>{group.name}</h4>
                        <p>
                          {statusLabels[group.status] ?? "Unknown status"}
                          {" · "}Position {group.sort_order}
                        </p>
                        {canEditCatalog && group.status === "active" && (
                          <div className="catalogActions">
                            <button
                              type="button"
                              className="btn"
                              disabled={controlsLocked}
                              aria-label={`Edit group ${group.name}`}
                              onClick={(event) =>
                                openEditor(
                                  { type: "group", record: group },
                                  event.currentTarget,
                                )
                              }
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn"
                              disabled={controlsLocked}
                              aria-label={`Retire group ${group.name}`}
                              onClick={(event) =>
                                openEditor(
                                  { type: "retireGroup", record: group },
                                  event.currentTarget,
                                )
                              }
                            >
                              Retire
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              </details>
            </div>
          </section>
        </>
      )}
    </>
  );
}

function CatalogEditor({
  editor,
  organizationId,
  side,
  groups,
  items,
  busy,
  stale,
  onApply,
  onCancel,
}: {
  editor: Editor;
  organizationId: string;
  side: MarketSide;
  groups: CatalogGroup[];
  items: CatalogItem[];
  busy: boolean;
  stale: boolean;
  onApply: (
    operation: () => Promise<unknown>,
    success: string,
  ) => Promise<void>;
  onCancel: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<{ payload: string; id: string }>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  function idempotentRequest(args: object) {
    const payload = JSON.stringify(args);
    if (request.current?.payload !== payload)
      request.current = { payload, id: crypto.randomUUID() };
    return request.current.id;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (editor.type === "retireGroup") {
      void onApply(
        () =>
          runCatalogOperation("set_catalog_item_group_status", {
            p_group_id: editor.record.id,
            p_action: "retire",
          }),
        "Group retired.",
      );
      return;
    }
    if (editor.type === "retireItem") {
      void onApply(
        () =>
          runCatalogOperation("set_catalog_item_status", {
            p_item_id: editor.record.id,
            p_action: "retire",
          }),
        "Item retired.",
      );
      return;
    }
    const name = String(fields.get("name") ?? "").trim();
    if (editor.type === "group") {
      const args = {
        p_name: name,
        p_sort_order: Number(fields.get("position")),
        p_taxonomy_category_id: editor.record?.taxonomy_category_id ?? null,
      };
      const record = editor.record;
      if (record) {
        void onApply(
          () =>
            runCatalogOperation("update_catalog_item_group", {
              ...args,
              p_group_id: record.id,
              p_expected_revision: record.revision,
            }),
          "Group saved.",
        );
      } else {
        void onApply(
          () =>
            runCatalogOperation("create_catalog_item_group", {
              ...args,
              p_market_side: side,
              p_organization_id: organizationId,
              p_request_id: idempotentRequest(args),
            }),
          "Group added.",
        );
      }
      return;
    }
    const record = editor.record;
    const args = {
      p_display_name: name,
      p_kind: String(fields.get("kind") ?? record?.kind ?? initialItemKind),
      p_item_group_id: String(fields.get("group") ?? "") || null,
      p_taxonomy_category_id: record?.taxonomy_category_id ?? null,
    };
    if (record) {
      void onApply(
        () =>
          runCatalogOperation("update_catalog_item", {
            ...args,
            p_item_id: record.id,
            p_expected_revision: record.revision,
          }),
        "Item saved.",
      );
    } else {
      void onApply(
        () =>
          runCatalogOperation("create_catalog_item", {
            ...args,
            p_market_side: side,
            p_organization_id: organizationId,
            p_initial_status: initialItemStatus,
            p_request_id: idempotentRequest(args),
          }),
        "Draft item added.",
      );
    }
  }

  let title: string;
  let fields;
  switch (editor.type) {
    case "group": {
      title = editor.record ? `Edit group ${editor.record.name}` : "Add group";
      const last =
        groups.filter((group) => group.status === "active").at(-1)
          ?.sort_order ?? 0;
      fields = (
        <>
          <label>
            Group name
            <input
              name="name"
              required
              pattern=".*\S.*"
              maxLength={80}
              defaultValue={editor.record?.name}
            />
          </label>
          <label>
            Group position
            <input
              name="position"
              type="number"
              required
              min={0}
              max={maxGroupPosition}
              step={1}
              defaultValue={
                editor.record?.sort_order ??
                Math.min(last + groupPositionStep, maxGroupPosition)
              }
              aria-describedby="catalog-position-help"
            />
          </label>
          <p id="catalog-position-help">
            Lower positions appear first. Groups with the same position appear
            by name.
          </p>
        </>
      );
      break;
    }
    case "item": {
      title = editor.record
        ? `Edit item ${editor.record.display_name}`
        : "Add item";
      const currentGroup = editor.record?.item_group_id;
      const choices = groups.filter(
        (group) => group.status === "active" || group.id === currentGroup,
      );
      fields = (
        <>
          <label>
            Item name
            <input
              name="name"
              required
              pattern=".*\S.*"
              maxLength={120}
              defaultValue={editor.record?.display_name}
            />
          </label>
          <label>
            Item type
            <select
              name="kind"
              disabled={editor.record?.status === "active"}
              defaultValue={editor.record?.kind ?? initialItemKind}
            >
              <option value="service">Service</option>
              <option value="product">Product</option>
            </select>
          </label>
          <label>
            Group
            <select name="group" defaultValue={currentGroup ?? ""}>
              <option value="">Ungrouped</option>
              {choices.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                  {group.status === "retired" ? " (retired)" : ""}
                </option>
              ))}
            </select>
          </label>
          {!editor.record && (
            <p>
              New items are saved as drafts. Activate the item when it’s ready.
            </p>
          )}
          {editor.record?.status === "active" && (
            <p>Item type can only be changed while the item is a draft.</p>
          )}
        </>
      );
      break;
    }
    case "retireGroup": {
      title = `Retire group ${editor.record.name}`;
      const activeCount = items.filter(
        (item) =>
          item.item_group_id === editor.record.id && item.status === "active",
      ).length;
      fields = (
        <p>
          This group will be retired. Its{" "}
          {activeCount === 1
            ? "1 active item keeps its status"
            : `${activeCount} active items keep their statuses`}
          .
        </p>
      );
      break;
    }
    case "retireItem":
      title = `Retire item ${editor.record.display_name}`;
      fields = (
        <p>This item will be retired and kept in your catalog history.</p>
      );
      break;
  }

  const retiring =
    editor.type === "retireGroup" || editor.type === "retireItem";
  return (
    <form
      className="panel catalogEditor"
      aria-labelledby="catalog-editor-title"
      onSubmit={submit}
    >
      <h3 id="catalog-editor-title" ref={heading} tabIndex={-1}>
        {title}
      </h3>
      <fieldset disabled={busy}>
        {fields}
        <div className="catalogActions">
          <Button
            variant={stale ? "secondary" : "primary"}
            type="submit"
            disabled={stale}
          >
            {retiring ? "Confirm retirement" : "Save"}
          </Button>
          <Button variant="cancel" type="button" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
