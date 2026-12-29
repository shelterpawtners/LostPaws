import { useEffect, useRef, useState } from "react";
import { Button, Field, Notice } from "../design/ui";
import {
  addressErrors,
  addressForm,
  isConfirmedAddress,
  isInStore,
  primaryLocation,
  readShopLocations,
  saveShopAddress,
  type AddressErrors,
  type AddressForm,
  type ShopLocation,
} from "../lib/shop-address";
import { supabase } from "../lib/supabase";
import "./shop-address.css";

export function ShopAddressFields({
  value,
  errors,
  disabled,
  onChange,
}: {
  value: AddressForm;
  errors: AddressErrors;
  disabled?: boolean;
  onChange: (next: AddressForm) => void;
}) {
  const input = (name: keyof AddressForm, autoComplete: string) => ({
    value: value[name],
    autoComplete,
    disabled,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      onChange({ ...value, [name]: event.currentTarget.value }),
  });
  return (
    <div className="shopAddressFields">
      <Field label="Street address" error={errors.street}>
        <input maxLength={200} {...input("street", "address-line1")} />
      </Field>
      <Field label="Suite or unit (optional)">
        <input maxLength={100} {...input("street2", "address-line2")} />
      </Field>
      <Field label="City" error={errors.city}>
        <input maxLength={100} {...input("city", "address-level2")} />
      </Field>
      <div className="shopAddressRow">
        <Field label="State" error={errors.state}>
          <input
            maxLength={20}
            autoCapitalize="characters"
            {...input("state", "address-level1")}
          />
        </Field>
        <Field label="ZIP code" error={errors.postal}>
          <input
            maxLength={10}
            inputMode="numeric"
            {...input("postal", "postal-code")}
          />
        </Field>
      </div>
    </div>
  );
}

/**
 * Adds or edits one address. A group rather than a form, because it also sits
 * inside the profile and next to the offer builder's own form.
 */
export function ShopAddressForm({
  organizationId,
  location,
  onSaved,
  onCancel,
}: {
  organizationId: string;
  location?: ShopLocation;
  onSaved: (saved: ShopLocation) => void;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState(() => addressForm(location));
  const [errors, setErrors] = useState<AddressErrors>({});
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const group = useRef<HTMLDivElement>(null);

  async function save() {
    if (busy) return;
    const found = addressErrors(form);
    setErrors(found);
    setProblem("");
    if (Object.keys(found).length) {
      requestAnimationFrame(() =>
        group.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    setBusy(true);
    try {
      const saved = await saveShopAddress(organizationId, form, location?.id);
      onSaved({ ...saved, is_primary: location?.is_primary ?? true });
    } catch {
      setProblem("We couldn’t save the address. Your entry is still here.");
      setBusy(false);
    }
  }

  return (
    <div
      ref={group}
      className="shopAddressForm"
      role="group"
      aria-label="Shop address"
      onKeyDown={(event) => {
        if (
          event.key !== "Enter" ||
          !(event.target instanceof HTMLInputElement)
        )
          return;
        event.preventDefault();
        void save();
      }}
    >
      <ShopAddressFields
        value={form}
        errors={errors}
        disabled={busy}
        onChange={(next) => {
          setForm(next);
          setErrors({});
        }}
      />
      {problem && <p role="alert">{problem}</p>}
      <div className="shopAddressActions">
        <Button type="button" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save and show address"}
        </Button>
        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

/** Every saved address on the business profile, each one editable. */
export function ShopAddressEditor({
  organizationId,
  locations,
  canEdit,
  onSaved,
}: {
  organizationId: string;
  locations: ShopLocation[];
  canEdit: boolean;
  onSaved: (saved: ShopLocation) => void;
}) {
  const [editing, setEditing] = useState<string>();
  const [saved, setSaved] = useState(false);
  const rows: (ShopLocation | undefined)[] = primaryLocation(locations)
    ? locations
    : [undefined, ...locations];
  return (
    <div className="shopAddressEditor">
      {rows.map((location) => {
        const key = location?.id ?? "new";
        const shown = location && isConfirmedAddress(location);
        const text = [
          location?.street_address_1,
          location?.street_address_2,
          location?.city,
          [location?.state_province, location?.postal_code]
            .filter(Boolean)
            .join(" "),
        ]
          .filter(Boolean)
          .join(", ");
        if (canEdit && editing === key)
          return (
            <ShopAddressForm
              key={key}
              organizationId={organizationId}
              location={location}
              onCancel={() => setEditing(undefined)}
              onSaved={(next) => {
                setEditing(undefined);
                setSaved(true);
                onSaved(next);
              }}
            />
          );
        return (
          <div key={key} className="shopAddressSaved">
            <p>
              {text || "No address saved."}
              {text && !shown && (
                <span className="shopAddressHidden">
                  Guardians can’t see the street address yet.
                </span>
              )}
            </p>
            {canEdit && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSaved(false);
                  setEditing(key);
                }}
              >
                {shown
                  ? "Edit address"
                  : text
                    ? "Check and show address"
                    : "Add address"}
              </Button>
            )}
          </div>
        );
      })}
      <p role="status">
        {saved && "Address saved. Guardians can see it on your live offers."}
      </p>
    </div>
  );
}

/** Undefined until read, and when the read fails: the database still decides. */
export function useShopLocations(organizationId: string, version?: unknown) {
  const [locations, setLocations] = useState<ShopLocation[]>();
  useEffect(() => {
    let current = true;
    setLocations(undefined);
    readShopLocations(organizationId).then(
      (rows) => current && setLocations(rows),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [organizationId, version]);
  return [locations, setLocations] as const;
}

/** Offers that went live before an address was needed: ask the shop for it. */
export function LiveOfferAddressPrompt({
  organizationId,
  liveVersionIds,
}: {
  organizationId: string;
  liveVersionIds: string[];
}) {
  const [locations, setLocations] = useShopLocations(organizationId);
  const [inStore, setInStore] = useState(false);
  const [saved, setSaved] = useState(false);
  const key = [...liveVersionIds].sort().join(",");
  const missing = !!locations && !locations.some(isConfirmedAddress);
  useEffect(() => {
    if (!supabase || !key || !missing) return;
    let current = true;
    void supabase
      .from("offer_locations")
      .select("applicability")
      .in("offer_version_id", key.split(","))
      .then(({ data }) => {
        if (current)
          setInStore(isInStore((data ?? []).map((row) => row.applicability)));
      });
    return () => {
      current = false;
    };
  }, [key, missing]);
  if (saved)
    return <p role="status">Address saved. It shows on your offers.</p>;
  if (!missing || !inStore) return null;
  return (
    <Notice
      tone="warning"
      role="status"
      title="Your live offers don’t show an address"
    >
      <p>Add it so Guardians can find your shop.</p>
      <ShopAddressForm
        organizationId={organizationId}
        location={primaryLocation(locations)}
        onSaved={(next) => {
          setLocations([next]);
          setSaved(true);
        }}
      />
    </Notice>
  );
}
