import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Trash2 } from "lucide-react";
import { Button } from "../../design/ui";
import {
  cartTotalMinor,
  saveCart,
  storeCheckoutEnabled,
  useCart,
  withQuantity,
  without,
} from "../../lib/store-cart";
import { formatStorePrice } from "../../store/catalog";
import { supabase } from "../../lib/supabase";
import "./Store.css";

const money = (priceMinor: number) =>
  formatStorePrice({ priceMinor, currency: "USD" });

export function CartPage() {
  const lines = useCart();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function checkout() {
    if (!supabase) return;
    setBusy(true);
    setProblem("");
    const { data, error } = await supabase.functions.invoke("store-checkout", {
      body: {
        items: lines.map(({ productId, quantity, size }) => ({
          productId,
          quantity,
          size: size || undefined,
        })),
      },
    });
    const url = (data as { url?: string } | null)?.url;
    if (!error && url?.startsWith("https://checkout.stripe.com/")) {
      window.location.assign(url);
      return;
    }
    const detail = await (error as { context?: Response } | null)?.context
      ?.json()
      .catch(() => null);
    setProblem(detail?.error ?? "Checkout could not be started. Try again.");
    setBusy(false);
  }

  return (
    <div className="stPage">
      <section className="stBody">
        <div className="stWrap">
          <Link className="stBackLink" to="/store">
            <ArrowLeft aria-hidden="true" /> Back to Store
          </Link>
          <h1>Your cart</h1>
          {!storeCheckoutEnabled || lines.length === 0 ? (
            <p className="stEmpty">Your cart is empty.</p>
          ) : (
            <>
              <ul className="stCartList">
                {lines.map((line) => {
                  const label = line.size
                    ? `${line.name}, size ${line.size}`
                    : line.name;
                  return (
                    <li key={`${line.productId}:${line.size}`}>
                      <div>
                        <Link to={`/store/${line.slug}`}>{label}</Link>
                        <span>{money(line.priceMinor)} each</span>
                      </div>
                      <label>
                        Quantity
                        <input
                          type="number"
                          min="1"
                          max="20"
                          value={line.quantity}
                          aria-label={`Quantity of ${label}`}
                          onChange={(event) =>
                            saveCart(
                              withQuantity(
                                lines,
                                line,
                                Number(event.target.value),
                              ),
                            )
                          }
                        />
                      </label>
                      <strong>{money(line.priceMinor * line.quantity)}</strong>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-label={`Remove ${label}`}
                        onClick={() => saveCart(without(lines, line))}
                      >
                        <Trash2 aria-hidden="true" /> Remove
                      </Button>
                    </li>
                  );
                })}
              </ul>
              <p className="stCartTotal">
                Items total <strong>{money(cartTotalMinor(lines))}</strong>
              </p>
              <p>Any shipping is shown on the payment page before you pay.</p>
              <Button type="button" disabled={busy} onClick={checkout}>
                {busy ? "Opening payment…" : "Continue to payment"}
              </Button>
              {problem && <p role="alert">{problem}</p>}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
