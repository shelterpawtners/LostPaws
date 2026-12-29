import { useEffect, useState } from "react";
import type { Tables } from "../../supabase/types/database";
import { supabase } from "./supabase";

/** An address as Guardians see it. */
export type PublicShopAddress = {
  street: string;
  street2: string | null;
  city: string;
  state: string;
  postal: string;
};

export const cityLine = (address: PublicShopAddress) =>
  `${address.city}, ${address.state} ${address.postal}`;

/** Opens the visitor's own maps app or site. We send no location of theirs. */
export function directionsUrl(name: string, address: PublicShopAddress) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    [name, address.street, cityLine(address)].join(", "),
  )}`;
}

/** The short place on an offer card: "Royal Oak, MI" or "Royal Oak, MI + 2 more". */
export function shopPlace(addresses: PublicShopAddress[] | undefined) {
  if (!addresses?.length) return "";
  const places = [
    ...new Set(addresses.map(({ city, state }) => `${city}, ${state}`)),
  ];
  return places.length > 1
    ? `${places[0]} + ${places.length - 1} more`
    : places[0];
}

/** Offers used in a shop. The database asks for an address for the same ones. */
export const isInStore = (applicability: readonly string[] | null) =>
  !!applicability?.some((value) => value !== "online");

const noAddresses: ReadonlyMap<string, PublicShopAddress[]> = new Map();
const batch = 200;

/** Shop addresses by offer, in one read. Empty until read or when hidden. */
export function useOfferAddresses(offerIds: readonly string[]) {
  const [found, setFound] = useState(noAddresses);
  const key = [...new Set(offerIds)].sort().join(",");
  useEffect(() => {
    setFound(noAddresses);
    if (!supabase || !key) return;
    const db = supabase;
    let current = true;
    const ids = key.split(",");
    const batches = Array.from(
      { length: Math.ceil(ids.length / batch) },
      (_, index) => ids.slice(index * batch, (index + 1) * batch),
    );
    void Promise.all(
      batches.map((p_offer_ids) =>
        db.rpc("offer_shop_addresses", { p_offer_ids }),
      ),
    ).then(
      (results) => {
        if (!current) return;
        const next = new Map<string, PublicShopAddress[]>();
        for (const { data, error } of results)
          if (!error && Array.isArray(data))
            for (const row of data)
              next.set(row.offer_id, [
                ...(next.get(row.offer_id) ?? []),
                {
                  street: row.street_address_1,
                  street2: row.street_address_2,
                  city: row.city,
                  state: row.state,
                  postal: row.postal_code,
                },
              ]);
        setFound(next);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [key]);
  return found;
}

// --- The business's own view -----------------------------------------------

export const shopLocationColumns =
  "id,location_type,street_address_1,street_address_2,city,state_province,postal_code,is_primary,address_confirmed_at";
export type ShopLocation = Pick<
  Tables<"organization_locations">,
  | "id"
  | "location_type"
  | "street_address_1"
  | "street_address_2"
  | "city"
  | "state_province"
  | "postal_code"
  | "is_primary"
  | "address_confirmed_at"
>;
export type AddressForm = {
  street: string;
  street2: string;
  city: string;
  state: string;
  postal: string;
};
export type AddressErrors = Partial<Record<keyof AddressForm, string>>;

/** Same rule as private.sa1_is_shop_address. */
export const isConfirmedAddress = (location: ShopLocation) =>
  !!location.address_confirmed_at &&
  location.location_type === "physical" &&
  [
    location.street_address_1,
    location.city,
    location.state_province,
    location.postal_code,
  ].every((value) => value?.trim());

/** The row an unanswered address question should fill in. */
export const primaryLocation = (locations: ShopLocation[]) =>
  locations.find(({ is_primary }) => is_primary);

export const addressForm = (location?: ShopLocation): AddressForm => ({
  street: location?.street_address_1 ?? "",
  street2: location?.street_address_2 ?? "",
  city: location?.city ?? "",
  state: location?.state_province ?? "",
  postal: location?.postal_code ?? "",
});

export function addressErrors(form: AddressForm): AddressErrors {
  const errors: AddressErrors = {};
  if (!form.street.trim()) errors.street = "Enter the street address.";
  if (!form.city.trim()) errors.city = "Enter the city.";
  if (!/^[a-z]{2}$/i.test(form.state.trim()))
    errors.state = "Use two letters, like MI.";
  if (!/^\d{5}(-\d{4})?$/.test(form.postal.trim()))
    errors.postal = "Enter a 5-digit ZIP code.";
  return errors;
}

export async function readShopLocations(organizationId: string) {
  if (!supabase) throw new Error("Connection unavailable");
  const { data, error } = await supabase
    .from("organization_locations")
    .select(shopLocationColumns)
    .eq("organization_id", organizationId);
  if (error) throw error;
  return (data ?? []) as ShopLocation[];
}

/** Without a location id the primary address is saved. */
export async function saveShopAddress(
  organizationId: string,
  form: AddressForm,
  locationId?: string,
): Promise<ShopLocation> {
  if (!supabase) throw new Error("Connection unavailable");
  const { data, error } = await supabase.rpc("save_business_address", {
    p_organization_id: organizationId,
    p_street_address_1: form.street.trim(),
    p_street_address_2: form.street2.trim() || undefined,
    p_city: form.city.trim(),
    p_state: form.state.trim().toUpperCase(),
    p_postal_code: form.postal.trim(),
    p_location_id: locationId,
  });
  if (error) throw error;
  const saved = data?.[0];
  if (!saved) throw new Error("Missing address result");
  return {
    id: saved.location_id,
    location_type: "physical",
    street_address_1: form.street.trim(),
    street_address_2: form.street2.trim() || null,
    city: form.city.trim(),
    state_province: form.state.trim().toUpperCase(),
    postal_code: form.postal.trim(),
    is_primary: !locationId,
    address_confirmed_at: saved.confirmed_at,
  };
}
