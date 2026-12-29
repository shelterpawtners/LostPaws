import { useEffect, useState } from "react";
import { Camera, UserRound } from "lucide-react";
import { Button, Card, Field } from "../design/ui";
import { suggestNames, usStates, zipPattern } from "../lib/guardian-details";
import { LoadingState } from "./LoadingState";
import type {
  GuardianDetails,
  GuardianProfile,
} from "./saver-home/useGuardianProfile";
import "../guardian-profile-lite.css";
import "./guardian-forms.css";

export function AvatarUpload({
  profile,
  label,
}: {
  profile: GuardianProfile;
  label: string;
}) {
  return (
    <label className="guardianAvatarUpload">
      <Camera aria-hidden="true" />
      <span>{profile.uploadingAvatar ? "Uploading…" : label}</span>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={profile.uploadingAvatar}
        onChange={(event) => void profile.uploadAvatar(event.target.files)}
      />
    </label>
  );
}

/** The Guardian's own photo, name, ZIP, contact details and address. */
export function GuardianProfileLite({ profile }: { profile: GuardianProfile }) {
  const { details, fullName, avatarUrl, loading, failed, saving, status } =
    profile;
  // Saved as one name before the two fields existed: suggest, then let the
  // person check it. Nothing is stored until they save.
  const unconfirmed = !!fullName && !details.first_name && !details.last_name;
  const [draft, setDraft] = useState<GuardianDetails>(details);
  // `details` only changes when it loads or saves, so typing is never lost.
  useEffect(
    () =>
      setDraft(
        unconfirmed ? { ...details, ...suggestNames(fullName) } : details,
      ),
    [details, fullName, unconfirmed],
  );
  const set =
    (key: keyof GuardianDetails) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft((current) => ({ ...current, [key]: event.target.value }));

  const hasAddress = !!(
    details.street_address_1 ||
    details.city ||
    details.state_province
  );

  return (
    <Card
      as="section"
      className="guardianProfileCard"
      aria-labelledby="guardian-profile-heading"
    >
      <h3 id="guardian-profile-heading">Your Guardian details</h3>
      <p>Private to your account. Never shown on a pet or business page.</p>
      {loading ? (
        <LoadingState>Loading your profile…</LoadingState>
      ) : failed ? (
        <>
          <p role="status">Your details didn’t load.</p>
          <Button variant="secondary" onClick={profile.reload}>
            Try again
          </Button>
        </>
      ) : (
        <form
          className="detail"
          onSubmit={(event) => {
            event.preventDefault();
            void profile.save(draft);
          }}
        >
          <div className="guardianProfileIdentity">
            <div className="guardianProfileAvatar">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={`${fullName || "Guardian"} profile`}
                />
              ) : (
                <UserRound aria-hidden="true" />
              )}
            </div>
            <AvatarUpload profile={profile} label="Choose profile photo" />
            <small>JPEG, PNG, or WebP up to 5 MB.</small>
          </div>
          <div className="gfFields">
            {unconfirmed && (
              <p className="gfHint gfWide" id="guardian-name-check">
                We have your name as “{fullName}”.{" "}
                {draft.first_name
                  ? "Check both name fields, then save."
                  : "Enter your first and last name, then save."}
              </p>
            )}
            <Field label="First name">
              <input
                value={draft.first_name}
                onChange={set("first_name")}
                autoComplete="given-name"
                aria-describedby={
                  unconfirmed ? "guardian-name-check" : undefined
                }
                maxLength={80}
                required
              />
            </Field>
            <Field label="Last name">
              <input
                value={draft.last_name}
                onChange={set("last_name")}
                autoComplete="family-name"
                maxLength={80}
                required
              />
            </Field>
            <Field
              label="ZIP code"
              className="gfWide"
              helpToggle={{
                field: "ZIP code",
                children:
                  "We save it now. Local matching is not live yet. No business or shelter can see it.",
              }}
              help="To match local offers."
            >
              <input
                value={draft.postal_code}
                onChange={set("postal_code")}
                autoComplete="postal-code"
                inputMode="numeric"
                pattern={zipPattern}
                title="5-digit ZIP code"
                maxLength={10}
              />
            </Field>
            <Field label="Phone (optional)">
              <input
                type="tel"
                value={draft.phone}
                onChange={set("phone")}
                autoComplete="tel"
              />
            </Field>
            <Field label="Instagram (optional)">
              <input
                value={draft.instagram_handle}
                onChange={set("instagram_handle")}
                placeholder="@username"
              />
            </Field>
          </div>
          <details className="gfContact" open={hasAddress || undefined}>
            <summary>Address (optional)</summary>
            <div className="gfFields">
              <Field label="Street address" className="gfWide">
                <input
                  value={draft.street_address_1}
                  onChange={set("street_address_1")}
                  autoComplete="address-line1"
                  maxLength={200}
                />
              </Field>
              <Field label="Apartment or unit" className="gfWide">
                <input
                  value={draft.street_address_2}
                  onChange={set("street_address_2")}
                  autoComplete="address-line2"
                  maxLength={200}
                />
              </Field>
              <Field label="City">
                <input
                  value={draft.city}
                  onChange={set("city")}
                  autoComplete="address-level2"
                  maxLength={120}
                />
              </Field>
              <Field label="State">
                <select
                  value={draft.state_province}
                  onChange={set("state_province")}
                  autoComplete="address-level1"
                >
                  <option value="">Choose</option>
                  {usStates.map((state) => (
                    <option key={state}>{state}</option>
                  ))}
                </select>
              </Field>
            </div>
          </details>
          <Button variant="save" type="submit" block disabled={saving}>
            {saving ? "Saving…" : "Save my details"}
          </Button>
          <p role="status" aria-live="polite" aria-atomic="true">
            {status}
          </p>
        </form>
      )}
    </Card>
  );
}
