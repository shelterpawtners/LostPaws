import { useEffect, useState } from "react";
import { Button, Field } from "../design/ui";
import {
  catalogFailure,
  marketSides,
  runCatalogOperation,
  type MarketSide,
} from "../lib/business-catalog";
import { addBusinessCategory } from "../lib/business-approval";
import { supabase } from "../lib/supabase";
import {
  addressErrors,
  addressForm,
  isConfirmedAddress,
  primaryLocation,
  saveShopAddress,
  type AddressErrors,
} from "../lib/shop-address";
import { ShopAddressFields, useShopLocations } from "./ShopAddressForm";
import "./business-approval.css";

const sideText: Record<MarketSide, string> = {
  pets: "Pets: care, food or supplies",
  people: "People: something for the person",
};

type Category = { id: string; label: string };

/** Issue 607: the answers a first offer needs, asked where it starts. */
export function FirstOfferSetup({
  organizationId,
  onReady,
}: {
  organizationId: string;
  onReady: () => void;
}) {
  const [categories, setCategories] = useState<Category[]>();
  const [saved, setSaved] = useState<string[]>([]);
  const [side, setSide] = useState<MarketSide>();
  const [category, setCategory] = useState("");
  const [locations, setLocations] = useShopLocations(organizationId);
  const [address, setAddress] = useState(() => addressForm());
  const [addressProblems, setAddressProblems] = useState<AddressErrors>({});
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let current = true;
    void Promise.all([
      supabase
        .from("partner_categories")
        .select("id,label")
        .eq("is_active", true)
        .order("sort_order"),
      supabase
        .from("organization_categories")
        .select("category_id")
        .eq("organization_id", organizationId),
    ]).then(([all, mine]) => {
      if (!current) return;
      // A failed read only hides the category question; it stays editable on
      // the profile and never blocks the first offer.
      if (all.error || mine.error) return setCategories([]);
      setSaved(
        ((mine.data as { category_id: string }[] | null) ?? []).map(
          (row) => row.category_id,
        ),
      );
      setCategories((all.data as Category[] | null) ?? []);
    });
    return () => {
      current = false;
    };
  }, [organizationId]);

  // The address typed at sign-up is a starting point until the shop saves it.
  useEffect(() => {
    if (locations) setAddress(addressForm(primaryLocation(locations)));
  }, [locations]);

  const askAddress = !!locations && !locations.some(isConfirmedAddress);
  const askCategory = !!categories?.length && saved.length === 0;

  async function save() {
    if (busy) return;
    if (!side) return setProblem("Choose Pets or People.");
    if (askCategory && !category)
      return setProblem("Choose your business category.");
    if (askAddress && !onlineOnly) {
      const found = addressErrors(address);
      setAddressProblems(found);
      if (Object.keys(found).length)
        return setProblem("Check your Pawtner address.");
    }
    setBusy(true);
    setProblem("");
    try {
      if (askAddress && !onlineOnly) {
        const saved = await saveShopAddress(
          organizationId,
          address,
          primaryLocation(locations)?.id,
        );
        setLocations([saved]);
      }
      // The side goes last, so a failure leaves this form open to retry.
      if (askCategory) await addBusinessCategory(organizationId, category);
      await runCatalogOperation("set_organization_market_side", {
        p_organization_id: organizationId,
        p_market_side: side,
        p_action: "activate",
      });
      onReady();
    } catch (error) {
      setProblem(catalogFailure(error).message);
      setBusy(false);
    }
  }

  if (!categories) return <p role="status">Loading the first step…</p>;
  return (
    <form
      className="firstOfferSetup"
      aria-labelledby="first-offer-title"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h2 id="first-offer-title">Set up your first offer</h2>
      <fieldset disabled={busy}>
        <legend>Who is your first offer for?</legend>
        {marketSides.map((option) => (
          <label key={option} className="firstOfferSide">
            <input
              type="radio"
              name="first-offer-side"
              value={option}
              checked={side === option}
              onChange={() => {
                setSide(option);
                setProblem("");
              }}
            />
            <span>{sideText[option]}</span>
          </label>
        ))}
      </fieldset>
      <p>You can add the other one later in your business catalog.</p>
      {askCategory && (
        <Field
          label="Business category"
          help="This is how your business shows in the directory."
        >
          <select
            value={category}
            disabled={busy}
            onChange={(event) => {
              setCategory(event.currentTarget.value);
              setProblem("");
            }}
          >
            <option value="">Choose a category</option>
            {categories.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {askAddress && (
        <fieldset disabled={busy}>
          <legend>Where is your Pawtner location?</legend>
          <p>
            Guardians see this address on your offers, so they can find you.
          </p>
          {!onlineOnly && (
            <ShopAddressFields
              value={address}
              errors={addressProblems}
              onChange={(next) => {
                setAddress(next);
                setAddressProblems({});
                setProblem("");
              }}
            />
          )}
          <label className="firstOfferSide">
            <input
              type="checkbox"
              checked={onlineOnly}
              onChange={(event) => {
                setOnlineOnly(event.currentTarget.checked);
                setProblem("");
              }}
            />
            <span>We only sell online</span>
          </label>
        </fieldset>
      )}
      {problem && <p role="alert">{problem}</p>}
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : "Continue to the offer"}
      </Button>
    </form>
  );
}
