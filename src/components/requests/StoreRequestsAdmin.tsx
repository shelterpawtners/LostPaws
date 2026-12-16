import { useEffect, useState } from "react";
import { Badge, Button, Field, type BadgeTone } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { requestDate } from "./OrganizationAccessRequests";
import "./requests.css";

export type StoreRequestStatus =
  "new" | "contacted" | "fulfilled" | "declined" | "closed";

export type StoreRequestRow = {
  id: string;
  status: StoreRequestStatus;
  product_slug_snapshot: string;
  quantity: number;
  requested_size: string | null;
  requester_name: string;
  requester_email: string;
  requester_phone: string | null;
  notes: string | null;
  created_at: string;
  cancelled_by_requester_at: string | null;
  store_products: { name: string } | null;
};

const statusText: Record<StoreRequestStatus, string> = {
  new: "New",
  contacted: "Contacted",
  fulfilled: "Fulfilled",
  declined: "Declined",
  closed: "Closed",
};
const statusTone: Record<StoreRequestStatus, BadgeTone> = {
  new: "info",
  contacted: "warning",
  fulfilled: "success",
  declined: "neutral",
  closed: "neutral",
};

/** Moves allowed from each status, matching set_store_request_status. */
export function nextStatuses(
  status: StoreRequestStatus,
): ("contacted" | "fulfilled" | "declined")[] {
  if (status === "new") return ["contacted", "fulfilled", "declined"];
  if (status === "contacted") return ["fulfilled", "declined"];
  return [];
}

const actionText = {
  contacted: "Mark contacted",
  fulfilled: "Mark fulfilled",
  declined: "Decline",
} as const;

/**
 * Issue 252: the Store/swag request queue for platform admins, newest first.
 * Status changes go through set_store_request_status and are audited.
 */
export function StoreRequestsAdmin() {
  const [filter, setFilter] = useState<"open" | "all">("open");
  const [rows, setRows] = useState<StoreRequestRow[]>();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let current = true;
    setRows(undefined);
    setProblem("");
    let query = supabase
      .from("store_requests")
      .select(
        "id,status,product_slug_snapshot,quantity,requested_size,requester_name,requester_email,requester_phone,notes,created_at,cancelled_by_requester_at,store_products(name)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (filter === "open") query = query.in("status", ["new", "contacted"]);
    void query.then(({ data, error }) => {
      if (!current) return;
      if (error) setProblem("Store requests could not be loaded.");
      else setRows((data as unknown as StoreRequestRow[]) ?? []);
    });
    return () => {
      current = false;
    };
  }, [filter]);

  async function move(
    row: StoreRequestRow,
    next: "contacted" | "fulfilled" | "declined",
  ) {
    if (!supabase) return;
    setBusy(row.id);
    setProblem("");
    setStatus("");
    const { data, error } = await supabase.rpc("set_store_request_status", {
      p_request_id: row.id,
      p_status: next,
    });
    setBusy("");
    if (error) {
      setProblem(error.message || "The status could not be saved.");
      return;
    }
    const updated = data as { status: StoreRequestStatus } | null;
    const newStatus = updated?.status ?? next;
    setStatus(
      `${row.requester_name}'s request is now ${statusText[newStatus].toLowerCase()}.`,
    );
    setRows((current) =>
      current
        ?.map((r) => (r.id === row.id ? { ...r, status: newStatus } : r))
        .filter((r) => filter === "all" || nextStatuses(r.status).length > 0),
    );
  }

  return (
    <section className="panel requestQueue" aria-labelledby="store-requests">
      <h2 id="store-requests">Store requests</h2>
      <p>
        Requests from the Store. Contact the requester, then mark the request
        fulfilled or declined. There is no checkout; nothing is charged here.
      </p>
      <Field label="Show">
        <select
          value={filter}
          onChange={(event) => setFilter(event.target.value as "open" | "all")}
        >
          <option value="open">Open (new and contacted)</option>
          <option value="all">All requests</option>
        </select>
      </Field>
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading store requests…</p>}
      {rows && rows.length === 0 && (
        <p>
          {filter === "open"
            ? "No open store requests."
            : "No store requests yet."}
        </p>
      )}
      {rows && rows.length > 0 && (
        <ul className="requestList">
          {rows.map((row) => {
            const product =
              row.store_products?.name ?? row.product_slug_snapshot;
            return (
              <li key={row.id} className="requestItem">
                <div className="requestItemHead">
                  <h3>
                    {product}
                    {row.quantity > 1 ? ` × ${row.quantity}` : ""}
                  </h3>
                  <Badge tone={statusTone[row.status]}>
                    {row.cancelled_by_requester_at
                      ? "Cancelled by requester"
                      : statusText[row.status]}
                  </Badge>
                </div>
                <dl className="requestFacts">
                  <div>
                    <dt>Requester</dt>
                    <dd>{row.requester_name}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>
                      <a href={`mailto:${row.requester_email}`}>
                        {row.requester_email}
                      </a>
                    </dd>
                  </div>
                  {row.requester_phone && (
                    <div>
                      <dt>Phone</dt>
                      <dd>
                        <a href={`tel:${row.requester_phone}`}>
                          {row.requester_phone}
                        </a>
                      </dd>
                    </div>
                  )}
                  {row.requested_size && (
                    <div>
                      <dt>Size</dt>
                      <dd>{row.requested_size}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Requested</dt>
                    <dd>{requestDate(row.created_at)}</dd>
                  </div>
                  {row.notes && (
                    <div>
                      <dt>Note</dt>
                      <dd>{row.notes}</dd>
                    </div>
                  )}
                </dl>
                {nextStatuses(row.status).length > 0 && (
                  <div className="requestActions">
                    {nextStatuses(row.status).map((next) => (
                      <Button
                        key={next}
                        type="button"
                        size="sm"
                        variant={
                          next === "declined"
                            ? "cancel"
                            : next === "fulfilled"
                              ? "save"
                              : "secondary"
                        }
                        disabled={busy === row.id}
                        onClick={() => move(row, next)}
                        aria-label={`${actionText[next]}: ${product} for ${row.requester_name}`}
                      >
                        {actionText[next]}
                      </Button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
