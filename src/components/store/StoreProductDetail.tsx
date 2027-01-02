import { Button } from "../../design/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Clock, ShieldCheck, Sparkles, Tag } from "lucide-react";
import {
  findStoreProduct,
  formatStorePrice,
  isRequestable,
  storeAvailabilityLabels,
  storeMissionStatement,
  storeProductFromRecord,
  type StoreProduct,
} from "../../store/catalog";
import { supabase as db } from "../../lib/supabase";
import { StoreRequesterHistory } from "./StoreRequesterHistory";
import {
  addToCart,
  cartCount,
  storeCheckoutEnabled,
  useCart,
} from "../../lib/store-cart";
import "./Store.css";

function productInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function StoreProductDetail() {
  const { slug } = useParams<{ slug: string }>();
  const [product, setProduct] = useState<StoreProduct | null | undefined>(
    undefined,
  );
  const [requester, setRequester] = useState({
    name: "",
    email: "",
    phone: "",
  });
  const [requesterId, setRequesterId] = useState<string | null>(null);
  const [requestStatus, setRequestStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submission = useRef<"untouched" | "sending" | "settled">("untouched");
  const cart = useCart();
  const [added, setAdded] = useState("");

  useEffect(() => {
    const fallback = findStoreProduct(slug) ?? null;
    if (!slug || !db) {
      setProduct(fallback);
      return;
    }
    let cancelled = false;
    setProduct(undefined);

    void db
      .from("store_products")
      .select(
        "id,slug,name,short_description,description,image_url,price_minor,currency,category,brand,availability,featured,promo_badge,support_percent,support_statement",
      )
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        setProduct(!error && data ? storeProductFromRecord(data) : fallback);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!db) return;
    const client = db;
    let cancelled = false;

    void client.auth.getUser().then(async ({ data, error }) => {
      if (cancelled || error || !data.user) return;
      const { data: profile } = await client
        .from("profiles")
        .select("full_name,phone")
        .eq("id", data.user.id)
        .maybeSingle();
      if (cancelled || submission.current !== "untouched") return;
      const profileName = profile?.full_name?.trim();
      const accountName =
        typeof data.user.user_metadata.full_name === "string"
          ? data.user.user_metadata.full_name.trim()
          : "";
      setRequester((current) => ({
        name: current.name || profileName || accountName,
        email: current.email || data.user.email || "",
        phone: current.phone || profile?.phone?.trim() || "",
      }));
    });

    const { data: auth } = client.auth.onAuthStateChange((_event, session) => {
      setRequesterId(session?.user.id ?? null);
    });

    return () => {
      cancelled = true;
      auth.subscription.unsubscribe();
    };
  }, []);

  if (product === undefined) {
    return (
      <div className="stPage">
        <section className="stBody">
          <div className="stWrap">
            <p role="status">Loading product…</p>
          </div>
        </section>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="stPage">
        <section className="stBody">
          <div className="stWrap">
            <h1>Product not found</h1>
            <p>
              That product is not in the Store catalog. It may have been renamed
              or retired.
            </p>
            <Link className="stBackLink" to="/store">
              <ArrowLeft aria-hidden="true" /> Back to Store
            </Link>
          </div>
        </section>
      </div>
    );
  }

  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !product || submission.current === "sending") return;
    const requestProduct = product;
    const form = event.currentTarget;
    const fields = new FormData(form);
    submission.current = "sending";
    setSubmitting(true);
    setRequestStatus("");
    try {
      const { error } = await db.rpc("create_store_request", {
        p_product_id: requestProduct.id,
        p_requester_name: requester.name,
        p_requester_email: requester.email,
        p_requester_phone: requester.phone.trim() || null,
        p_requested_size:
          requestProduct.category === "apparel"
            ? fields.get("size") || null
            : null,
        p_quantity: Number(fields.get("quantity") || 1),
        p_notes: fields.get("notes") || null,
      });
      if (error) {
        setRequestStatus(`We could not submit your request. ${error.message}`);
        return;
      }
      form.reset();
      setRequester({ name: "", email: "", phone: "" });
      setRequestStatus(
        `Request received for ${requestProduct.name}. This is not a paid order; our team will follow up if the item is available.`,
      );
    } catch {
      setRequestStatus(
        "We could not confirm whether your request was received.",
      );
    } finally {
      submission.current = "settled";
      setSubmitting(false);
    }
  }

  return (
    <div className="stPage">
      <section className="stBody">
        <div className="stWrap">
          <Link className="stBackLink" to="/store">
            <ArrowLeft aria-hidden="true" /> Back to Store
          </Link>

          <article className="stDetail">
            <div className="stDetailVisual">
              {product.imageUrl ? (
                <img src={product.imageUrl} alt="" />
              ) : (
                <span aria-hidden="true">{productInitials(product.name)}</span>
              )}
              {product.featured && (
                <span className="stBadge stBadgeFeatured">
                  <Sparkles aria-hidden="true" /> Featured
                </span>
              )}
              {product.promoBadge && (
                <span className="stBadge stBadgePromo">
                  <Tag aria-hidden="true" /> {product.promoBadge}
                </span>
              )}
            </div>

            <div className="stDetailBody">
              <span className="stCardBrand">{product.brand}</span>
              <h1>{product.name}</h1>
              <p className="stPrice">{formatStorePrice(product)}</p>
              <span className="stAvailability">
                <Clock aria-hidden="true" />{" "}
                {storeCheckoutEnabled && isRequestable(product)
                  ? "In stock"
                  : storeAvailabilityLabels[product.availability]}
              </span>

              <p className="stDetailDescription">
                {product.description ?? product.shortDescription}
              </p>

              {!storeCheckoutEnabled && (
                <p className="stComingSoonNote">
                  <ShieldCheck aria-hidden="true" />
                  <span>
                    Checkout is not available yet. This price is shown for
                    reference only and cannot be purchased on this storefront
                    until payment processing launches.
                  </span>
                </p>
              )}

              {storeCheckoutEnabled && isRequestable(product) && (
                <form
                  className="stAddForm"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const fields = new FormData(event.currentTarget);
                    addToCart({
                      productId: product.id,
                      slug: product.slug,
                      name: product.name,
                      priceMinor: product.priceMinor,
                      quantity: Number(fields.get("quantity") || 1),
                      size: String(fields.get("size") ?? "").trim(),
                    });
                    setAdded(`${product.name} is in your cart.`);
                  }}
                >
                  {product.category === "apparel" && (
                    <label>
                      Size
                      <select name="size" required defaultValue="">
                        <option value="" disabled>
                          Choose a size
                        </option>
                        {["S", "M", "L", "XL", "2XL"].map((size) => (
                          <option key={size}>{size}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Quantity
                    <input
                      name="quantity"
                      type="number"
                      min="1"
                      max="20"
                      defaultValue="1"
                      required
                    />
                  </label>
                  <Button type="submit">Add to cart</Button>
                  <p role="status">{added}</p>
                  {cart.length > 0 && (
                    <Link className="stCartLink" to="/store/cart">
                      View cart ({cartCount(cart)})
                    </Link>
                  )}
                </form>
              )}

              {!storeCheckoutEnabled && isRequestable(product) && (
                <form className="stRequestForm" onSubmit={submitRequest}>
                  <h2>Request this item</h2>
                  <p>
                    Tell us how to reach you. This is a request, not checkout or
                    a paid order.
                  </p>
                  <label>
                    Name
                    <input
                      name="name"
                      value={requester.name}
                      onChange={(event) =>
                        setRequester((current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                      required
                      maxLength={160}
                    />
                  </label>
                  <label>
                    Email
                    <input
                      name="email"
                      type="email"
                      value={requester.email}
                      onChange={(event) =>
                        setRequester((current) => ({
                          ...current,
                          email: event.target.value,
                        }))
                      }
                      required
                      maxLength={320}
                    />
                  </label>
                  <label>
                    Phone (optional)
                    <input
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={requester.phone}
                      onChange={(event) =>
                        setRequester((current) => ({
                          ...current,
                          phone: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label>
                    Quantity
                    <input
                      name="quantity"
                      type="number"
                      min="1"
                      max="20"
                      defaultValue="1"
                      required
                    />
                  </label>
                  {product.category === "apparel" && (
                    <label>
                      Size (optional)
                      <input name="size" maxLength={80} />
                    </label>
                  )}
                  <label>
                    Notes (optional)
                    <textarea name="notes" />
                  </label>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? "Sending request…" : "Request this item"}
                  </Button>
                  <p role="status" aria-live="polite">
                    {requestStatus}
                  </p>
                </form>
              )}

              {requesterId && (
                <StoreRequesterHistory
                  key={`${requesterId}:${product.slug}`}
                  requesterId={requesterId}
                  productSlug={product.slug}
                  submitting={submitting}
                />
              )}

              <section
                className="stMission"
                aria-labelledby={`store-mission-${product.slug}`}
              >
                <h2 id={`store-mission-${product.slug}`}>
                  Support behind this product
                </h2>
                <p>{product.supportStatement ?? storeMissionStatement}</p>
              </section>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
