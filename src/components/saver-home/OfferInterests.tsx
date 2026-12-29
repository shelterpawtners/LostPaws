import { useEffect, useState } from "react";
import { Button, Card } from "../../design/ui";
import { offerInterests } from "../../lib/offer-interests";
import { FieldHelp } from "../FieldHelp";
import type { GuardianProfile } from "./useGuardianProfile";

/** Types of offers for people. Saves choices only: nothing is sent yet. */
export function OfferInterests({ profile }: { profile: GuardianProfile }) {
  const { interests, loading, failed, saveInterests } = profile;
  const [picked, setPicked] = useState(interests);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => setPicked(interests), [interests]);
  if (loading || failed) return null;

  return (
    <Card as="section" aria-labelledby="saver-interests-title">
      <div className="saverHead">
        <h3 id="saver-interests-title">Offers I want to hear about</h3>
        <FieldHelp field="Offers I want to hear about">
          This only saves your choices. We don’t send offer alerts yet. Pet
          interests stay in each pet’s profile.
        </FieldHelp>
      </div>
      <p>Offers for you, not your pet. Pick any you like.</p>
      <div
        className="saverChips"
        role="group"
        aria-labelledby="saver-interests-title"
      >
        {offerInterests.map(([code, label]) => (
          <button
            key={code}
            type="button"
            className="saverChip"
            aria-pressed={picked.includes(code)}
            onClick={() => {
              setStatus("");
              setPicked((current) =>
                current.includes(code)
                  ? current.filter((item) => item !== code)
                  : [...current, code],
              );
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <Button
        variant="save"
        block
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          const error = await saveInterests(picked);
          setSaving(false);
          setStatus(
            error ? `Your choices didn’t save. ${error}` : "Choices saved.",
          );
        }}
      >
        {saving ? "Saving…" : "Save my choices"}
      </Button>
      <p role="status" aria-live="polite" aria-atomic="true">
        {status}
      </p>
    </Card>
  );
}
