import { useEffect, useState } from "react";
import { Badge, Button } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { formatStorePrice } from "../../store/catalog";
import { requestDate } from "../requests/OrganizationAccessRequests";
import "../requests/requests.css";

type OrderRow = {
  id: string;
  status: "paid" | "refunded";
  total_minor: number;
  buyer_email: string | null;
  shipping: {
    name?: string;
    address?: Record<string, string | null>;
  } | null;
  paid_at: string;
  fulfilled_at: string | null;
  store_order_lines: {
    id: string;
    name_snapshot: string;
    quantity: number;
    size: string | null;
  }[];
};

/** Paid Store orders for platform admins, newest first. Test payments only. */
export function StoreOrdersAdmin() {
  const [rows, setRows] = useState<OrderRow[]>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let current = true;
    void supabase
      .from("store_orders")
      .select(
        "id,status,total_minor,buyer_email,shipping,paid_at,fulfilled_at,store_order_lines(id,name_snapshot,quantity,size)",
      )
      .in("status", ["paid", "refunded"])
      .order("paid_at", { ascending: false })
      .limit(200)
      .then(({ data, error }) => {
        if (!current) return;
        if (error) setProblem("Store orders could not be loaded.");
        else setRows((data as unknown as OrderRow[]) ?? []);
      });
    return () => {
      current = false;
    };
  }, []);

  async function markSent(id: string) {
    if (!supabase) return;
    setBusy(id);
    setProblem("");
    const { error } = await supabase.rpc("mark_store_order_fulfilled", {
      p_order: id,
    });
    setBusy("");
    if (error) {
      setProblem(error.message || "The order could not be saved.");
      return;
    }
    setRows((current) =>
      current?.map((row) =>
        row.id === id
          ? { ...row, fulfilled_at: new Date().toISOString() }
          : row,
      ),
    );
  }

  return (
    <section className="panel requestQueue" aria-labelledby="store-orders">
      <h2 id="store-orders">Store orders (test payments)</h2>
      <p>Refunds are made in the payment company's dashboard.</p>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading store orders…</p>}
      {rows?.length === 0 && <p>No paid orders yet.</p>}
      {!!rows?.length && (
        <ul className="requestList">
          {rows.map((row) => (
            <li key={row.id} className="requestItem">
              <div className="requestItemHead">
                <h3>
                  {formatStorePrice({
                    priceMinor: row.total_minor,
                    currency: "USD",
                  })}{" "}
                  on {requestDate(row.paid_at)}
                </h3>
                <Badge
                  tone={
                    row.status === "refunded"
                      ? "neutral"
                      : row.fulfilled_at
                        ? "success"
                        : "info"
                  }
                >
                  {row.status === "refunded"
                    ? "Refunded"
                    : row.fulfilled_at
                      ? "Sent"
                      : "To send"}
                </Badge>
              </div>
              <ul>
                {row.store_order_lines.map((line) => (
                  <li key={line.id}>
                    {line.quantity} × {line.name_snapshot}
                    {line.size ? `, size ${line.size}` : ""}
                  </li>
                ))}
              </ul>
              <p>
                {[
                  row.shipping?.name,
                  ...["line1", "line2", "city", "state", "postal_code"].map(
                    (key) => row.shipping?.address?.[key],
                  ),
                  row.buyer_email,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {row.status === "paid" && !row.fulfilled_at && (
                <div className="requestActions">
                  <Button
                    type="button"
                    size="sm"
                    variant="save"
                    disabled={busy === row.id}
                    onClick={() => markSent(row.id)}
                  >
                    Mark sent
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
