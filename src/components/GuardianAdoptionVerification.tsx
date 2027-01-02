import { Button, Field } from "../design/ui";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { BadgeCheck, Clock3, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase as db } from "../lib/supabase";
import { LoadingState } from "./LoadingState";
import { ShelterPicker } from "./ShelterPicker";
import type { ShelterContact } from "../lib/shelter-lookup";
import "./guardian-forms.css";

export type Verification = {
  id: string;
  shelter_name: string;
  shelter_contact_name: string | null;
  shelter_email: string | null;
  shelter_phone: string | null;
  shelter_website_or_social: string | null;
  approximate_adoption_date: string | null;
  response_adoption_date: string | null;
  responder_name: string | null;
  responder_role: string | null;
  status: string;
  token_expires_at: string | null;
  reminder_count: number;
};

const openStates = new Set([
  "draft",
  "submitted",
  "delivery_pending",
  "sent",
  "viewed",
  "more_information_requested",
]);

export type ShelterFields = {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
};

export const emptyShelterFields: ShelterFields = {
  name: "",
  contactName: "",
  email: "",
  phone: "",
  website: "",
};

/** A new request starts from the last one the Guardian sent, so trying a
 * shelter again needs no retyping. */
export function shelterFieldsFrom(
  previous: Verification | null,
): ShelterFields {
  if (!previous) return emptyShelterFields;
  return {
    name: previous.shelter_name ?? "",
    contactName: previous.shelter_contact_name ?? "",
    email: previous.shelter_email ?? "",
    phone: previous.shelter_phone ?? "",
    website: previous.shelter_website_or_social ?? "",
  };
}

/** Picking a listed shelter replaces the shelter's own details with what it
 * publishes. A contact person is never listed, so a name already typed stays
 * unless the shelter changed. */
export function applyShelterContact(
  current: ShelterFields,
  contact: ShelterContact,
): ShelterFields {
  const sameShelter =
    current.name.trim().toLowerCase() === contact.name.trim().toLowerCase();
  return {
    name: contact.name,
    contactName: sameShelter ? current.contactName : "",
    email: contact.email ?? "",
    phone: contact.phone ?? "",
    website: contact.website ?? "",
  };
}

export const shelterRepliedLabel = "Shelter replied, we're checking it";

const statusLabels: Record<string, string> = {
  draft: "Not sent yet",
  submitted: "Sending to your shelter",
  delivery_pending: "Sending to your shelter",
  sent: "Sent to shelter",
  viewed: "Viewed by shelter",
  more_information_requested: "More information requested",
  confirmed: shelterRepliedLabel,
  declined: "Unable to verify",
  delivery_failed: "We couldn’t reach your shelter",
  expired: "Verification link expired",
  canceled: "Canceled",
};

export function GuardianAdoptionVerification({
  session,
  petId,
  petName,
  canEdit,
  certified = false,
  onSummaryChange,
}: {
  session: Session | null;
  petId: string;
  petName: string;
  canEdit: boolean;
  certified?: boolean;
  /** Short state of the latest request, for a collapsed section heading. */
  onSummaryChange?: (summary: string) => void;
}) {
  const [verification, setVerification] = useState<Verification | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [shelter, setShelter] = useState<ShelterFields>(emptyShelterFields);
  const [contactOpen, setContactOpen] = useState(false);
  const setField =
    (field: keyof ShelterFields) =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setShelter((current) => ({ ...current, [field]: event.target.value }));

  const load = useCallback(async () => {
    if (!db || !session || !petId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await db
      .from("adoption_verification_requests")
      .select(
        "id,shelter_name,shelter_contact_name,shelter_email,shelter_phone,shelter_website_or_social,approximate_adoption_date,response_adoption_date,responder_name,responder_role,status,token_expires_at,reminder_count",
      )
      .eq("pet_id", petId)
      .eq("requested_by", session.user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setLoading(false);
    if (error) {
      setStatus(error.message);
      onSummaryChange?.("Status unavailable");
      return;
    }
    const latest = (data as Verification | null) || null;
    setVerification(latest);
    // A repeat request shows the details filled in from last time.
    setContactOpen(latest !== null);
    setShelter(
      latest && !openStates.has(latest.status) && latest.status !== "confirmed"
        ? shelterFieldsFrom(latest)
        : emptyShelterFields,
    );
    onSummaryChange?.(
      certified
        ? "Verified"
        : latest
          ? statusLabels[latest.status] || latest.status
          : "Not started",
    );
  }, [petId, session, onSummaryChange, certified]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !session || !canEdit || saving) return;
    if (
      ![shelter.email, shelter.phone, shelter.website].some((value) =>
        value.trim(),
      )
    ) {
      setContactOpen(true);
      setStatus(
        "Add the shelter’s email, phone or website so we can reach them.",
      );
      return;
    }
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setStatus("Submitting shelter verification request…");
    const { error } = await db.rpc("request_adoption_verification", {
      p_pet_id: petId,
      p_shelter_name: shelter.name.trim(),
      p_shelter_contact_name: shelter.contactName.trim() || null,
      p_shelter_email: shelter.email.trim() || null,
      p_shelter_phone: shelter.phone.trim() || null,
      p_shelter_website_or_social: shelter.website.trim() || null,
      p_pet_name_at_adoption:
        String(form.get("pet_name_at_adoption") || "") || null,
      p_approximate_adoption_date:
        String(form.get("approximate_adoption_date") || "") || null,
    });
    setSaving(false);
    if (error) {
      setStatus(`Unable to submit verification. ${error.message}`);
      return;
    }
    setStatus(
      "Request received. We’ll contact your shelter and update you here.",
    );
    await load();
  }

  const isOpen = verification ? openStates.has(verification.status) : false;
  const canStart =
    canEdit &&
    !certified &&
    (!verification || !isOpen) &&
    verification?.status !== "confirmed";

  return (
    <section
      className="panel detail"
      aria-labelledby="adoption-verification-heading"
    >
      <span className="eyebrow">Adoption verification</span>
      <h2 id="adoption-verification-heading">Shelter-confirmed adoption</h2>
      <p>
        {certified
          ? "This adoption is verified."
          : "Ask the shelter or rescue to confirm the adoption. We’ll contact your shelter and update you here."}
        {canEdit && !certified && (
          <>
            {" "}
            We also need your papers:{" "}
            <Link to="#passport-evidence" className="gfInlineLink">
              upload your adoption papers
            </Link>
            .
          </>
        )}
      </p>

      {loading ? (
        <LoadingState>Loading adoption verification…</LoadingState>
      ) : verification?.status === "confirmed" ? (
        <div className="notice">
          <BadgeCheck />
          <div>
            <b>
              {certified
                ? `Verified by ${verification.shelter_name}`
                : shelterRepliedLabel}
            </b>
            <p>
              Adoption date:{" "}
              {verification.response_adoption_date || "Confirmed"}
              {verification.responder_name
                ? ` · ${verification.responder_name}${verification.responder_role ? `, ${verification.responder_role}` : ""}`
                : ""}
            </p>
          </div>
        </div>
      ) : isOpen && verification ? (
        <div className="notice">
          <Clock3 />
          <div>
            <b>{statusLabels[verification.status] || verification.status}</b>
            <p>
              {verification.shelter_name}. We’ll contact your shelter and update
              you here.
            </p>
            {verification.token_expires_at ? (
              <p>
                Secure link expires{" "}
                {new Date(verification.token_expires_at).toLocaleDateString()}.
              </p>
            ) : null}
          </div>
        </div>
      ) : verification ? (
        <div className="notice">
          <Clock3 />
          <div>
            <b>{statusLabels[verification.status] || verification.status}</b>
            <p>
              The previous request is no longer active. Its shelter details are
              filled in below, so you can check them and send a new request.
            </p>
          </div>
        </div>
      ) : null}

      {canStart ? (
        <form
          onSubmit={submit}
          // A bad address inside the closed section has to be reachable.
          onInvalidCapture={() => setContactOpen(true)}
          className="gfFields"
        >
          <ShelterPicker
            onPick={(contact) =>
              setShelter((current) => applyShelterContact(current, contact))
            }
          />
          <Field label="Shelter or rescue name">
            <input
              name="shelter_name"
              required
              maxLength={200}
              autoComplete="organization"
              value={shelter.name}
              onChange={setField("name")}
            />
          </Field>
          <Field label="Approximate adoption date">
            <input name="approximate_adoption_date" type="date" />
          </Field>
          <details
            className="gfContact"
            open={contactOpen}
            onToggle={(event) => setContactOpen(event.currentTarget.open)}
          >
            <summary>Shelter contact details</summary>
            <div className="gfFields">
              <p>
                A listed shelter fills these in. Otherwise add an email, phone
                or website.
              </p>
              <Field label="Contact name (optional)">
                <input
                  name="shelter_contact_name"
                  autoComplete="off"
                  value={shelter.contactName}
                  onChange={setField("contactName")}
                />
              </Field>
              <Field label="Shelter email">
                <input
                  name="shelter_email"
                  type="email"
                  autoComplete="off"
                  value={shelter.email}
                  onChange={setField("email")}
                />
              </Field>
              <Field label="Shelter phone">
                <input
                  name="shelter_phone"
                  type="tel"
                  autoComplete="off"
                  value={shelter.phone}
                  onChange={setField("phone")}
                />
              </Field>
              <Field label="Website or social profile">
                <input
                  name="shelter_website_or_social"
                  type="url"
                  autoComplete="off"
                  value={shelter.website}
                  onChange={setField("website")}
                />
              </Field>
              <Field label="Pet name at adoption">
                <input name="pet_name_at_adoption" defaultValue={petName} />
              </Field>
            </div>
          </details>
          <label className="check">
            <input name="contact_consent" type="checkbox" required />I authorize
            ShelterPawtners to contact this shelter or rescue about this
            adoption.
          </label>
          <Button type="submit" variant="primary" disabled={saving}>
            <Send /> {saving ? "Submitting…" : "Request shelter verification"}
          </Button>
        </form>
      ) : !canEdit && !verification ? (
        <p>Primary Guardian authority is required to start verification.</p>
      ) : null}

      <p role="status" aria-live="polite" aria-atomic="true">
        {status}
      </p>
    </section>
  );
}
