import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../design/ui";
import { supabase } from "../../lib/supabase";

type StoreRequest = {
  id: string;
  created_at: string;
  quantity: number;
  status: "new" | "contacted" | "fulfilled" | "closed";
  cancelled_by_requester_at: string | null;
};

const statusLabels = {
  new: "Request received",
  contacted: "Contacted",
  fulfilled: "Fulfilled",
  closed: "Closed",
};
const requestDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function StoreRequesterHistory({
  requesterId,
  productSlug,
  submitting,
}: {
  requesterId: string;
  productSlug: string;
  submitting: boolean;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [requests, setRequests] = useState<StoreRequest[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!supabase || submitting || pending) return;
    let ignore = false;
    void supabase
      .from("store_requests")
      .select("id,created_at,quantity,status,cancelled_by_requester_at")
      .eq("requester_id", requesterId)
      .eq("product_slug_snapshot", productSlug)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (ignore) return;
        setLoadError(Boolean(error));
        if (!error) setRequests(data as StoreRequest[]);
      });
    return () => {
      ignore = true;
    };
  }, [requesterId, productSlug, submitting, pending]);

  async function confirmCancellation() {
    if (!supabase || !selected || pending) return;
    setPending(true);
    setNotice("");
    const { data, error } = await supabase
      .rpc("cancel_store_request", { p_request_id: selected })
      .single<{ status: StoreRequest["status"]; closed_at: string }>();
    if (data && !error) {
      setRequests(
        (current) =>
          current?.map((request) =>
            request.id === selected
              ? {
                  ...request,
                  status: data.status,
                  cancelled_by_requester_at: data.closed_at,
                }
              : request,
          ) ?? null,
      );
      trigger.current = null;
      setNotice("Request cancelled.");
    } else if (error?.code === "55000" || error?.code === "P0002") {
      trigger.current = null;
      setNotice("This request is no longer available to cancel.");
    } else {
      setNotice("We could not cancel your request. Please try again.");
    }
    setPending(false);
    dialog.current?.close();
  }

  return (
    <section className="stMission" aria-labelledby={titleId}>
      <h2 id={titleId} ref={heading} tabIndex={-1}>
        Your requests
      </h2>
      {loadError ? (
        <p role="status">We could not load your requests.</p>
      ) : requests === null ? (
        <p role="status">Loading your requests…</p>
      ) : requests.length === 0 ? (
        <p>You have no requests for this item.</p>
      ) : (
        <ul className="grid list-none gap-3 p-0">
          {requests.map((request) => (
            <li key={request.id} className="flex flex-wrap items-center gap-2">
              <span>
                {requestDate.format(new Date(request.created_at))} · Quantity{" "}
                {request.quantity} ·{" "}
                {request.cancelled_by_requester_at
                  ? "Cancelled"
                  : statusLabels[request.status]}
              </span>
              {request.status === "new" && (
                <Button
                  variant="secondary"
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setSelected(request.id);
                    dialog.current?.showModal();
                  }}
                >
                  Cancel request
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="status">{notice}</p>
      <dialog
        ref={dialog}
        className="stRequestConfirm"
        aria-label="Cancel store request"
        aria-describedby={descriptionId}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => {
          (trigger.current ?? heading.current)?.focus();
        }}
      >
        <p id={descriptionId}>Cancel this pending request?</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            Keep request
          </Button>
          <Button
            variant="cancel"
            disabled={pending}
            onClick={() => void confirmCancellation()}
          >
            {pending ? "Cancelling…" : "Confirm cancellation"}
          </Button>
        </div>
      </dialog>
    </section>
  );
}
