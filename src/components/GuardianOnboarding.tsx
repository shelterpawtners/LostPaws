import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { Camera } from "lucide-react";
import { Button, Field, PageHeader } from "../design/ui";
import { imageDataUrl } from "../lib/image-data-url";
import { supabase } from "../lib/supabase";
import { FormStatus } from "./FormStatus";
import { GuardianAdoptionVerification } from "./GuardianAdoptionVerification";
import { useLocation } from "react-router-dom";
import { guardianSignupReturn } from "../lib/sign-in-return";
import "./guardian-forms.css";
import "./shelter-onboarding.css";
import "./guardian-onboarding.css";

const titleId = "guardian-onboarding-title";
const photoExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type Step = "pet" | "adoption";
type SavedPet = { id: string; name: string };

/** Best effort: the pet is saved even if its photo is not. */
async function savePhoto(petId: string, userId: string, file: File) {
  const db = supabase;
  if (!db) return "";
  const extension = photoExtensions[file.type];
  if (!extension || file.size > 5 * 1024 * 1024) {
    return " Photo skipped: use a JPEG, PNG, or WebP photo up to 5 MB.";
  }
  const path = `${userId}/${petId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await db.storage
    .from("pet-photos")
    .upload(path, file, { cacheControl: "3600", upsert: false });
  if (uploadError) return ` Photo skipped: ${uploadError.message}`;
  const { data: inserted, error: insertError } = await db
    .from("pet_media")
    .insert({
      pet_id: petId,
      created_by: userId,
      media_type: "image",
      media_context: "passport",
      storage_bucket: "pet-photos",
      storage_path: path,
      alt_text: `${file.name} — pet photo`,
      sort_order: 0,
      visibility: "private",
      provenance_code: "guardian_entered",
      status: "active",
    })
    .select("id")
    .single();
  if (insertError || !inserted) {
    await db.storage.from("pet-photos").remove([path]);
    return ` Photo skipped: ${insertError?.message || "unable to save photo."}`;
  }
  const { error: primaryError } = await db.rpc("set_primary_pet_media", {
    p_media_id: inserted.id,
  });
  return primaryError ? " Photo added but could not be set as primary." : "";
}

/**
 * Guardian sign-up after the account exists (issue 598). Same shape as the
 * shelter (#597) and Pawtner (#588) entries: one short form, then the one
 * step that matters next. A shelter pet's ShelterCARD eligibility comes from
 * a confirmed shelter adoption, so the second step finds the shelter or
 * rescue and asks it to confirm, reusing the pet profile request form. Skipping
 * is always allowed. Writes are unchanged: the existing pet RPC and the
 * existing adoption verification request.
 */
export function GuardianOnboarding({ session }: { session: Session | null }) {
  // Came from an offer to add a pet: offer the way back to it.
  const back = guardianSignupReturn(
    new URLSearchParams(useLocation().search).get("next"),
  );
  const [step, setStep] = useState<Step>("pet");
  const [pet, setPet] = useState<SavedPet | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [requestState, setRequestState] = useState("");
  const [submissionId] = useState(() => crypto.randomUUID());
  const firstStep = useRef(true);

  useEffect(() => {
    if (!photo) return;
    let current = true;
    imageDataUrl(photo).then(
      (url) => current && setPhotoPreview(url),
      () => {
        // No preview; the photo's name still shows.
      },
    );
    return () => {
      current = false;
    };
  }, [photo]);

  // Moving between steps keeps the page, so move focus to the new title.
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    const title = document.getElementById(titleId);
    if (title) {
      title.tabIndex = -1;
      title.focus();
    }
  }, [step]);

  function fail(message: string) {
    setSaving(false);
    setStatus(message);
    setStatusIsError(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = supabase;
    if (saving) return;
    if (!client) return fail("Development connection is unavailable.");
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    setSaving(true);
    setStatusIsError(false);
    setStatus("Saving…");
    let userId: string;
    try {
      const { data, error } = await client.auth.getUser();
      if (error) throw error;
      if (!data.user) return fail("Please sign in before saving.");
      userId = data.user.id;
    } catch {
      return fail(
        "Unable to verify your session. Check your connection and try again.",
      );
    }
    const { data: savedPetId, error } = await client.rpc(
      "save_guardian_onboarding_pet",
      {
        p_submission_id: submissionId,
        p_name: name,
        p_species: String(form.get("species") || ""),
      },
    );
    if (error || !savedPetId)
      return fail(
        `Unable to save your pet. ${error?.message ?? "Please try again."}`,
      );
    const photoWarning = photo
      ? await savePhoto(String(savedPetId), userId, photo)
      : "";
    setSaving(false);
    setStatus(`${name}’s profile is started.${photoWarning}`);
    setPet({ id: String(savedPetId), name });
    setStep("adoption");
  }

  if (step === "adoption" && pet) {
    const requested = requestState !== "" && requestState !== "Not started";
    return (
      <section className="section shell narrow shelterOnboard guardianOnboard">
        <PageHeader
          titleId={titleId}
          title={`Where did you adopt ${pet.name}?`}
          lead="Find the shelter or rescue and we’ll ask them to confirm the adoption. A confirmed adoption makes your pet a Certified Shelter Pet, which is what qualifies you for ShelterCARD offers."
        />
        <FormStatus message={status} isError={statusIsError} />
        <GuardianAdoptionVerification
          session={session}
          petId={pet.id}
          petName={pet.name}
          canEdit
          onSummaryChange={setRequestState}
        />
        <div className="shelterOnboardPanel">
          <h2>{requested ? "What happens next" : "Not ready yet?"}</h2>
          <p>
            {requested
              ? "The shelter gets a private link and doesn’t need an account. We’ll show the answer on your pet’s profile."
              : "You can ask later from your pet’s profile. Pets not adopted from a shelter can still use offers open to all pets."}
          </p>
          <Button
            to={back ?? "/dashboard"}
            variant={requested || back ? "primary" : "secondary"}
          >
            {back ? "Back to your offer" : "Go to your dashboard"}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="section shell narrow shelterOnboard guardianOnboard">
      <PageHeader
        titleId={titleId}
        title="Add your pet"
        lead="A name and species start your pet’s free profile. Once your shelter confirms the adoption, your pet gets a ShelterCARD for Pawtner rewards."
      />
      <form className="shelterOnboardForm" onSubmit={save}>
        <Field label="Pet name">
          <input name="name" required maxLength={120} autoComplete="off" />
        </Field>
        <Field label="Species">
          <select name="species" required defaultValue="">
            <option value="">Select one</option>
            <option value="dog">Dog</option>
            <option value="cat">Cat</option>
            <option value="other">Other</option>
          </select>
        </Field>
        <label className="gfPhotoPicker">
          {photo && photoPreview.startsWith("data:image/") ? (
            <img
              className="gfPhotoPreview"
              src={photoPreview.replace(/[^\w:/.;,+=-]/g, "")}
              alt=""
            />
          ) : (
            <Camera aria-hidden="true" />
          )}
          <span>{photo ? photo.name : "Add a photo (optional)"}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => {
              const file = event.target.files?.[0] || null;
              setPhotoPreview("");
              setPhoto(file);
            }}
          />
        </label>
        <p className="guardianOnboardHint">
          Breed, birthday, microchip and vet details can wait. Add them to your
          pet’s profile whenever you like.
        </p>
        <div className="shelterOnboardActions">
          <Button type="submit" block disabled={saving}>
            {saving ? "Saving…" : "Save and continue"}
          </Button>
          <FormStatus message={status} isError={statusIsError} />
        </div>
      </form>
    </section>
  );
}
