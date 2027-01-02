import { useEffect } from "react";
import { Link } from "react-router-dom";
import { saveCart } from "../../lib/store-cart";
import "./Store.css";

/** Where the payment page returns to. The order is confirmed by the webhook. */
export function OrderReceivedPage() {
  useEffect(() => saveCart([]), []);
  return (
    <div className="stPage">
      <section className="stBody">
        <div className="stWrap">
          <h1>Thank you</h1>
          <p>
            We got your order. The payment company emails the receipt when the
            payment is confirmed.
          </p>
          <Link className="stBackLink" to="/store">
            Back to Store
          </Link>
        </div>
      </section>
    </div>
  );
}
