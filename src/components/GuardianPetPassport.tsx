import { PawsPortClaims } from "./PawsPortClaims";
import { Badge, Button, buttonClass, Field, PageHeader } from "../design/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { BookOpen, PawPrint, ShieldCheck } from "lucide-react";
import { supabase as db } from "../lib/supabase";
import { LoadingState } from "./LoadingState";
import {
  GuardianAdoptionVerification,
  shelterRepliedLabel,
} from "./GuardianAdoptionVerification";
import { PetMediaGallery } from "./PetMediaGallery";
import { PetDirectorySettings } from "./pet-directory/PetDirectorySettings";
import { PassportLifecycleSections } from "./passport-lifecycle/PassportLifecycleSections";
import { useLifecycleRead } from "./passport-lifecycle/useLifecycleRead";
import "./guardian-forms.css";

type PassportPet = {
  id: string;
  name: string;
  species: string;
  breed: string | null;
  birth_date: string | null;
  altered_status: string | null;
  adopted_self_reported: boolean | null;
  weight_minor: number | null;
  weight_unit: string | null;
};

type PassportForm = {
  name: string;
  species: string;
  breed: string;
  birth_date: string;
  altered_status: string;
};

type Microchip = {
  id: string;
  identifier_value: string;
  issuer_manufacturer: string | null;
  verification_status: string;
  created_at: string;
};

const emptyForm: PassportForm = {
  name: "",
  species: "",
  breed: "",
  birth_date: "",
  altered_status: "unknown",
};

// Reuse the shelter request summary already reported by the verification form.
const pendingConfirmationSummaries = new Set([
  "Sending to your shelter",
  "Sent to shelter",
  "Viewed by shelter",
  "More information requested",
]);

function weightToText(minor: number | null) {
  return minor == null ? "" : (minor / 10).toString();
}

export function GuardianPetPassport({
  session,
  petId,
}: {
  session: Session | null;
  petId: string;
}) {
  const [verificationSummary, setVerificationSummary] = useState("");
  const [pet, setPet] = useState<PassportPet | null>(null);
  const [form, setForm] = useState<PassportForm>(emptyForm);
  const navigate = useNavigate();
  const [pets, setPets] = useState<PassportPet[]>([]);
  const [primaryPhoto, setPrimaryPhoto] = useState("");
  const [showEmptyBasics, setShowEmptyBasics] = useState(false);
  const saveInFlight = useRef(false);
  const [relationship, setRelationship] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  const [weightValue, setWeightValue] = useState("");
  const [weightUnit, setWeightUnit] = useState<"lb" | "kg">("lb");

  const [microchip, setMicrochip] = useState<Microchip | null>(null);
  const [microchipLoading, setMicrochipLoading] = useState(true);
  const [microchipStatus, setMicrochipStatus] = useState("");

  useEffect(() => {
    if (!db || !session || !petId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void db
      .from("guardianships")
      .select(
        "relationship,pets(id,name,species,breed,birth_date,altered_status,adopted_self_reported,weight_minor,weight_unit)",
      )
      .eq("guardian_id", session.user.id)
      .eq("status", "active")
      .is("ended_at", null)
      .then(({ data, error }) => {
        setLoading(false);
        if (error) {
          setStatus(error.message);
          return;
        }
        const guardianships = (data ?? []).flatMap((row) => {
          const related = row.pets as PassportPet | PassportPet[] | null;
          return (
            Array.isArray(related) ? related : related ? [related] : []
          ).map((pet) => ({ pet, relationship: row.relationship }));
        });
        const selected = guardianships.find(({ pet }) => pet.id === petId);
        const current = selected?.pet ?? null;
        setPets(
          guardianships
            .map(({ pet }) => pet)
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
        setRelationship(selected?.relationship || "");
        setPet(current);
        if (!current) return;
        setForm({
          name: current.name,
          species: current.species,
          breed: current.breed || "",
          birth_date: current.birth_date || "",
          altered_status: current.altered_status || "unknown",
        });
        setWeightValue(weightToText(current.weight_minor));
        setWeightUnit(current.weight_unit === "kg" ? "kg" : "lb");
      });
  }, [petId, session]);

  const loadMicrochip = useCallback(async () => {
    if (!db || !session || !petId) {
      setMicrochipLoading(false);
      return;
    }
    setMicrochipLoading(true);
    const { data, error } = await db
      .from("pet_identifiers")
      .select(
        "id,identifier_value,issuer_manufacturer,verification_status,created_at",
      )
      .eq("pet_id", petId)
      .eq("identifier_type", "microchip")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setMicrochipLoading(false);
    if (error) {
      setMicrochipStatus(error.message);
      return;
    }
    setMicrochip((data as Microchip | null) || null);
  }, [petId, session]);

  useEffect(() => {
    void loadMicrochip();
  }, [loadMicrochip]);

  const readCertification = useCallback(async () => {
    if (!db || !petId || !session) return [];
    const { data, error } = await db
      .from("pet_adoption_records")
      .select("id,record_status")
      .eq("pet_id", petId)
      .in("record_status", ["verified", "revoked"]);
    if (error) throw error;
    return (data ?? []) as { id: string; record_status: string }[];
  }, [petId, session]);
  const { data: adoptionRecords } = useLifecycleRead(readCertification);
  const certified = adoptionRecords?.some(
    ({ record_status }) => record_status === "verified",
  );
  const certificationRemoved =
    !certified &&
    adoptionRecords?.some(({ record_status }) => record_status === "revoked");
  const shelterReplied =
    !certified &&
    !certificationRemoved &&
    verificationSummary === shelterRepliedLabel;
  const pendingConfirmation =
    adoptionRecords !== undefined &&
    !certificationRemoved &&
    pendingConfirmationSummaries.has(verificationSummary);

  const canEdit = relationship === "primary";
  const hasBreed = Boolean(pet?.breed?.trim());
  const hasBirthDate = Boolean(pet?.birth_date);
  const hasAlteredStatus = Boolean(
    pet?.altered_status && pet.altered_status !== "unknown",
  );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !pet || !session || saveInFlight.current || !canEdit) return;
    const formElement = event.currentTarget;
    const invalid = Array.from(formElement.elements).find(
      (element): element is HTMLInputElement | HTMLSelectElement =>
        (element instanceof HTMLInputElement ||
          element instanceof HTMLSelectElement) &&
        !element.validity.valid,
    );
    if (invalid) {
      const disclosure = invalid.closest("details");
      if (disclosure) disclosure.open = true;
      invalid.reportValidity();
      return;
    }
    const fields = new FormData(formElement);
    const chip = String(fields.get("identifier_value") ?? "").trim();
    const issuer = String(fields.get("issuer_manufacturer") ?? "").trim();
    if (!form.name.trim() || !form.species) {
      setStatus("Pet name and species are required.");
      return;
    }
    if (issuer && !chip) {
      setStatus("Enter a microchip number to save its manufacturer or issuer.");
      return;
    }
    const minor = weightValue.trim()
      ? Math.round(Number(weightValue) * 10)
      : null;
    if (
      minor !== null &&
      (!Number.isSafeInteger(minor) || minor < 0 || minor > 2_147_483_647)
    ) {
      setStatus("Enter a valid weight of 0 or more.");
      return;
    }

    saveInFlight.current = true;
    setSaving(true);
    setStatus("Saving pet profile…");
    const values = {
      name: form.name.trim(),
      species: form.species,
      breed: form.breed.trim() || null,
      birth_date: form.birth_date || null,
      altered_status: form.altered_status || "unknown",
      weight_minor: minor,
      weight_unit: minor === null ? null : weightUnit,
    };
    // Write only edited columns so retries cannot overwrite another saved field.
    const changes = Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) =>
          (pet[key as keyof typeof values] ??
            (key === "altered_status" ? "unknown" : null)) !== value,
      ),
    );
    try {
      if (Object.keys(changes).length) {
        const { error } = await db
          .from("pets")
          .update(changes)
          .eq("id", pet.id)
          .select("id")
          .single();
        if (error) {
          setStatus("Unable to save profile details. Please try again.");
          return;
        }
        setPet({ ...pet, ...values });
        setPets((current) =>
          current.map((entry) =>
            entry.id === pet.id ? { ...entry, ...values } : entry,
          ),
        );
      }
      if (
        chip &&
        (chip !== microchip?.identifier_value ||
          issuer !== (microchip?.issuer_manufacturer ?? ""))
      ) {
        const { data, error } = await db
          .from("pet_identifiers")
          .insert({
            pet_id: pet.id,
            identifier_type: "microchip",
            identifier_value: chip,
            issuer_manufacturer: issuer || null,
            provenance_code: "guardian_entered",
            created_by: session.user.id,
          })
          .select(
            "id,identifier_value,issuer_manufacturer,verification_status,created_at",
          )
          .single();
        if (error || !data) {
          setStatus(
            error?.code === "23505"
              ? "Profile details saved. The microchip number is already registered. Check the number before trying again."
              : "Profile details saved. The microchip number could not be saved. Try saving it again.",
          );
          return;
        }
        setMicrochip(data as Microchip);
      }
      for (const name of ["identifier_value", "issuer_manufacturer"]) {
        const input = formElement.elements.namedItem(name);
        if (input instanceof HTMLInputElement) input.value = "";
      }
      setStatus("Pet profile saved.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="section shell narrow petDetail pawsPort">
      <Link to="/dashboard">Back to your pets</Link>
      {loading ? (
        <LoadingState>Loading pet profile…</LoadingState>
      ) : pet ? (
        <>
          <div
            className="panel passportLead pawsPortCover"
            data-certified={certified === true}
            id="pawsport-cover"
          >
            {primaryPhoto ? (
              <img
                className="pawsPortPhoto"
                src={primaryPhoto}
                alt={pet.name}
              />
            ) : (
              <div className="pawsPortPhoto pawsPortNoPhoto">
                <PawPrint aria-hidden="true" />
                {canEdit ? (
                  <a href="#pet-photos-heading">Add photo</a>
                ) : (
                  <span>No photo yet</span>
                )}
              </div>
            )}
            <div className="passportLeadCopy">
              <PageHeader title={pet.name} />
              <Badge tone={certified ? "brand" : "neutral"}>
                {certified
                  ? "ShelterCARD active"
                  : shelterReplied
                    ? shelterRepliedLabel
                    : pendingConfirmation
                      ? "Pending confirmation"
                      : "Pet profile"}
              </Badge>
              <p>
                {[
                  pet.species.charAt(0).toUpperCase() + pet.species.slice(1),
                  pet.breed,
                  pet.birth_date ? "Born " + pet.birth_date : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p>
                <ShieldCheck aria-hidden="true" /> Private to active Guardians
              </p>
              <p>
                <Link
                  className={buttonClass({ variant: "secondary" })}
                  to={`/pets/${pet.id}/pawsport`}
                >
                  <BookOpen aria-hidden="true" /> View {pet.name}’s profile as a
                  book
                </Link>
              </p>
              {certified && (
                <p>
                  <Link
                    className={buttonClass({ variant: "secondary" })}
                    to={`/pets/${pet.id}/book`}
                  >
                    {pet.name}’s Offer Rewards Book
                  </Link>
                </p>
              )}
            </div>
          </div>

          <div className="pawsPortNavigation">
            {pets.length > 1 && (
              <Field label="Choose a pet">
                <select
                  value={pet.id}
                  disabled={saving}
                  onChange={(event) => navigate("/pets/" + event.target.value)}
                >
                  {pets.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div role="navigation" aria-label="Profile sections">
              <a href="#pawsport-today">Today</a>
              <a href="#pawsport-cover">Pet profile</a>
              <a href="#pawsport-care">Care</a>
              <a href="#pawsport-offers">Offers</a>
              <a href="#pawsport-sharing">Sharing</a>
            </div>
          </div>

          <section
            className="panel detail passportBasicsPanel"
            id="pawsport-care"
            aria-labelledby="pawsport-basics"
          >
            <h2 id="pawsport-basics">Profile basics</h2>
            <form id="pawsport-form" onSubmit={save} noValidate>
              <fieldset className="gfFields" disabled={saving}>
                <Field label="Pet name">
                  <input
                    value={form.name}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                    required
                    disabled={!canEdit}
                  />
                </Field>
                <Field label="Species">
                  <select
                    value={form.species}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        species: event.target.value,
                      }))
                    }
                    required
                    disabled={!canEdit}
                  >
                    <option value="dog">Dog</option>
                    <option value="cat">Cat</option>
                    <option value="other">Other</option>
                  </select>
                </Field>
              </fieldset>
              <div className="notice">
                <p>
                  <b>Adoption status:</b>{" "}
                  {certified
                    ? "Certified Shelter Pet"
                    : shelterReplied
                      ? shelterRepliedLabel
                      : pet.adopted_self_reported
                        ? "Guardian reported adopted"
                        : "Not reported as adopted"}
                </p>
                {certified && <p>Shelter adoption verified.</p>}
                {certificationRemoved && (
                  <p>
                    Adoption verification removed. Open claims keep their
                    original terms.{" "}
                    <Link className="textButton" to="/support">
                      Contact Adoption Support
                    </Link>
                  </p>
                )}
              </div>
            </form>
            <section
              className="gfChecklist"
              aria-labelledby="pawsport-complete"
            >
              <div className="gfChecklistIntro">
                <h2 id="pawsport-complete">Complete this pet profile</h2>
                {canEdit && (
                  <p>Optional details can be saved together below.</p>
                )}
              </div>
              <fieldset className="gfFields" disabled={saving}>
                {canEdit &&
                  (!hasBreed || !hasBirthDate || !hasAlteredStatus) && (
                    <Button
                      type="button"
                      variant="secondary"
                      aria-expanded={showEmptyBasics}
                      aria-controls="pawsport-optional-basics"
                      onClick={() => setShowEmptyBasics((shown) => !shown)}
                    >
                      {showEmptyBasics
                        ? "Hide optional basics"
                        : "Add optional basics"}
                    </Button>
                  )}
                <div className="gfFields" id="pawsport-optional-basics">
                  {(hasBreed || (canEdit && showEmptyBasics)) && (
                    <Field label="Breed">
                      <input
                        form="pawsport-form"
                        value={form.breed}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            breed: event.target.value,
                          }))
                        }
                        disabled={!canEdit}
                      />
                    </Field>
                  )}
                  {(hasBirthDate || (canEdit && showEmptyBasics)) && (
                    <Field label="Birth date">
                      <input
                        form="pawsport-form"
                        type="date"
                        value={form.birth_date}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            birth_date: event.target.value,
                          }))
                        }
                        disabled={!canEdit}
                      />
                    </Field>
                  )}
                  {(hasAlteredStatus || (canEdit && showEmptyBasics)) && (
                    <Field label="Spay/neuter status">
                      <select
                        form="pawsport-form"
                        value={form.altered_status}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            altered_status: event.target.value,
                          }))
                        }
                        disabled={!canEdit}
                      >
                        <option value="unknown">Unknown</option>
                        <option value="unaltered">Not spayed/neutered</option>
                        <option value="spayed">Spayed</option>
                        <option value="neutered">Neutered</option>
                      </select>
                    </Field>
                  )}
                </div>
                {(canEdit || pet.weight_minor !== null) && (
                  <details className="gfAccordion">
                    <summary>
                      <span className="gfAccordionTitle">Weight</span>
                      <span className="gfAccordionHint">
                        {pet.weight_minor === null
                          ? "Add weight"
                          : `${weightToText(pet.weight_minor)} ${pet.weight_unit || "lb"}`}
                      </span>
                    </summary>
                    <div className="gfAccordionBody">
                      <p>Track the weight from your pet's last vet visit.</p>
                      {canEdit ? (
                        <div className="gfFields">
                          <Field label="Weight">
                            <input
                              form="pawsport-form"
                              type="number"
                              inputMode="decimal"
                              step="0.1"
                              min="0"
                              value={weightValue}
                              onChange={(event) =>
                                setWeightValue(event.target.value)
                              }
                            />
                          </Field>
                          <div
                            className="gfChoiceRow"
                            role="group"
                            aria-label="Weight unit"
                          >
                            <button
                              type="button"
                              className="gfChoice"
                              aria-pressed={weightUnit === "lb"}
                              onClick={() => setWeightUnit("lb")}
                            >
                              lb
                            </button>
                            <button
                              type="button"
                              className="gfChoice"
                              aria-pressed={weightUnit === "kg"}
                              onClick={() => setWeightUnit("kg")}
                            >
                              kg
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p>
                          Primary Guardian authority is required to edit weight.
                        </p>
                      )}
                    </div>
                  </details>
                )}

                {(canEdit || (microchip && !microchipLoading)) && (
                  <details className="gfAccordion">
                    <summary>
                      <span className="gfAccordionTitle">Microchip</span>
                      <span className="gfAccordionHint">
                        {microchipLoading
                          ? "Loading…"
                          : microchip
                            ? "On file"
                            : "Not added yet"}
                      </span>
                    </summary>
                    <div className="gfAccordionBody">
                      <p>
                        Private to your pet profile. Full microchip numbers are
                        never shown on {pet.name}'s public profile.
                      </p>
                      {microchipLoading ? (
                        <LoadingState>Loading microchip details…</LoadingState>
                      ) : microchip ? (
                        <div className="notice">
                          <div>
                            <b>{microchip.identifier_value}</b>
                            <p>
                              {microchip.issuer_manufacturer
                                ? `${microchip.issuer_manufacturer} · `
                                : ""}
                              {microchip.verification_status === "verified"
                                ? "Verified"
                                : "Unverified"}
                            </p>
                          </div>
                        </div>
                      ) : null}
                      {microchipStatus && (
                        <p role="status">{microchipStatus}</p>
                      )}
                      {canEdit && !microchipLoading && !microchipStatus ? (
                        <div className="gfFields">
                          <Field
                            label={
                              microchip
                                ? "Add a corrected microchip number"
                                : "Microchip number"
                            }
                          >
                            <input
                              form="pawsport-form"
                              name="identifier_value"

                              autoComplete="off"
                              inputMode="numeric"
                            />
                          </Field>
                          <Field label="Manufacturer or issuer (optional)">
                            <input
                              form="pawsport-form"
                              name="issuer_manufacturer"

                              autoComplete="off"
                            />
                          </Field>
                        </div>
                      ) : (
                        <p>
                          Primary Guardian authority is required to add a
                          microchip.
                        </p>
                      )}
                    </div>
                  </details>
                )}
              </fieldset>
              {canEdit && (
                <div className="pawsPortSave">
                  <Button
                    variant="save"
                    type="submit"
                    form="pawsport-form"
                    disabled={saving}
                  >
                    {saving ? "Saving…" : "Save pet profile"}
                  </Button>
                  <p role="status" aria-live="polite" aria-atomic="true">
                    {status}
                  </p>
                </div>
              )}
              <PetMediaGallery
                session={session}
                petId={pet.id}
                canEdit={canEdit}
                onPrimaryPhoto={setPrimaryPhoto}
              />
              <PetDirectorySettings
                key={pet.id}
                petId={pet.id}
                photoVersion={primaryPhoto.split("?")[0]}
              />
              <div className="gfChecklist" id="pawsport-sharing">
                <details className="gfAccordion">
                  <summary>
                    <span className="gfAccordionTitle">
                      Adoption verification
                    </span>
                    <span className="gfAccordionHint">
                      {verificationSummary}
                    </span>
                  </summary>
                  <div className="gfAccordionBody">
                    <GuardianAdoptionVerification
                      session={session}
                      petId={pet.id}
                      petName={pet.name}
                      onSummaryChange={setVerificationSummary}
                      canEdit={canEdit}
                      certified={certified === true}
                    />
                  </div>
                </details>
                {session && (
                  <PassportLifecycleSections
                    petId={pet.id}
                    petName={pet.name}
                    userId={session.user.id}
                  />
                )}
              </div>
            </section>
            {!canEdit && (
              <p>Only the primary Guardian can edit these details.</p>
            )}
          </section>

          <section
            className="panel pawsPortToday"
            id="pawsport-today"
            aria-labelledby="pawsport-today-heading"
          >
            <h2 id="pawsport-today-heading">Today</h2>
            <p>Review your pet’s care details or browse Marketplace offers.</p>
            <Button variant="secondary" to="/marketplace?channel=pet">
              Browse pet offers
            </Button>
          </section>
          <section
            className="pawsPortOffers"
            id="pawsport-offers"
            aria-labelledby="pawsport-offers-heading"
          >
            <h2 id="pawsport-offers-heading">Offer history</h2>
            {session && (
              <PawsPortClaims
                key={session.user.id + ":" + pet.id}
                petId={pet.id}
                petName={pet.name}
              />
            )}
          </section>
        </>
      ) : (
        <div className="panel">
          <PageHeader title="Pet unavailable" />
          <p>This pet is not available under your active guardianships.</p>
          {status && <p role="status">{status}</p>}
        </div>
      )}
    </section>
  );
}
