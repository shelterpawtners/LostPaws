import { useEffect, useState } from "react";
import { Camera, UserRound } from "lucide-react";
import { Button, Card, Field } from "../design/ui";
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

/** The Guardian's own photo, name, phone and Instagram. */
export function GuardianProfileLite({ profile }: { profile: GuardianProfile }) {
  const { details, avatarUrl, loading, saving, status } = profile;
  const [draft, setDraft] = useState<GuardianDetails>(details);
  // `details` only changes when it loads or saves, so typing is never lost.
  useEffect(() => setDraft(details), [details]);
  const set =
    (key: keyof GuardianDetails) =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setDraft((current) => ({ ...current, [key]: event.target.value }));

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
                  alt={`${details.full_name || "Guardian"} profile`}
                />
              ) : (
                <UserRound aria-hidden="true" />
              )}
            </div>
            <AvatarUpload profile={profile} label="Choose profile photo" />
            <small>JPEG, PNG, or WebP up to 5 MB.</small>
          </div>
          <div className="gfFields">
            <Field label="Full name">
              <input
                value={draft.full_name}
                onChange={set("full_name")}
                autoComplete="name"
                required
              />
            </Field>
            <Field label="Phone">
              <input
                type="tel"
                value={draft.phone}
                onChange={set("phone")}
                autoComplete="tel"
              />
            </Field>
            <Field label="Instagram">
              <input
                value={draft.instagram_handle}
                onChange={set("instagram_handle")}
                placeholder="@username"
              />
            </Field>
          </div>
          <Button variant="save" type="submit" block disabled={saving}>
            {saving ? "Saving…" : "Save private profile"}
          </Button>
          <p role="status" aria-live="polite" aria-atomic="true">
            {status}
          </p>
        </form>
      )}
    </Card>
  );
}
