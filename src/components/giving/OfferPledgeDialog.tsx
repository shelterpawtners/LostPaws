// issue 607: add or change the shelter pledge on an offer that is already published.
import { useId, useRef, useState } from "react";
import { Button, FormStatus } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { parseShelterDonation, pledgeProblem } from "../../lib/giveback";
import { GiveBackStep, giveBackInputFrom } from "./GiveBackStep";
import "./Giving.css";

export function OfferPledgeDialog({
  offerId,
  offerTitle,
  organizationId,
  businessName,
  running,
  disabled,
  onSaved,
}: {
  offerId: string;
  offerTitle: string;
  organizationId: string;
  businessName: string;
  running: boolean;
  disabled: boolean;
  onSaved?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const titleId = useId();
  const label = running ? "Change pledge" : "Add pledge";

  async function save(form: FormData) {
    if (pending.current) return;
    const input = giveBackInputFrom(form);
    const parsed = parseShelterDonation(input);
    if (!parsed.ok || !parsed.terms || !supabase) {
      setError(parsed.ok ? pledgeProblem({}) : parsed.problem);
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (input.makeDefault === "on" && input.recipientId)
        await supabase.rpc("set_partner_default_recipient", {
          p_organization_id: organizationId,
          p_recipient_id: input.recipientId,
        });
      const { error: refused } = await supabase.rpc("set_offer_pledge", {
        p_offer_id: offerId,
        p_terms: parsed.terms,
      });
      if (refused) {
        setError(pledgeProblem(refused));
        return;
      }
      dialog.current?.close();
      onSaved?.();
    } catch {
      setError(pledgeProblem({}));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-label={`${label} for ${offerTitle}`}
        onClick={() => {
          setError("");
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {label}
      </Button>
      <dialog
        ref={dialog}
        className="pledgeDialog"
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
      >
        <h2 id={titleId}>
          {label}: {offerTitle}
        </h2>
        {running && (
          <p>
            The new pledge replaces the one running now. Codes you already gave
            out are used under the new pledge.
          </p>
        )}
        {open && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save(new FormData(event.currentTarget));
            }}
          >
            <GiveBackStep
              businessName={businessName}
              organizationId={organizationId}
              replacing
            />
            {error && <FormStatus message={error} isError />}
            <div className="managedOfferButtons">
              <Button
                type="button"
                variant="cancel"
                onClick={() => dialog.current?.close()}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? "Saving…" : "Save pledge"}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
