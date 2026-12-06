import { ActionButton } from "./ActionButton";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { ShieldCheck } from "lucide-react";
import { supabase as db } from "../lib/supabase";
import { LoadingState } from "./LoadingState";
import { GuardianAdoptionVerification } from "./GuardianAdoptionVerification";
import { PetMediaGallery } from "./PetMediaGallery";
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

function weightToText(minor: number | null) {
  return minor == null ? "" : (minor / 10).toString();
}

function PassportAllergies({ petId }: { petId: string }) {
  const read = useCallback(async () => {
    if (!db) throw new Error("PawsPort connection unavailable");
    const { data, error } = await db
      .from("pet_allergies")
      .select("allergen")
      .eq("pet_id", petId)
      .eq("record_status", "active")
      .order("allergen");
    if (error) throw error;
    return data.map(({ allergen }) => allergen);
  }, [petId]);
  const { data, loading, failed } = useLifecycleRead(read);

  return (
    <p>
      <b>Allergies:</b>{" "}
      {loading
        ? "Loading…"
        : failed
          ? "Unavailable"
          : data?.join(", ") || "not recorded"}
    </p>
  );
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
    setStatus("Saving PawsPort…");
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
          setStatus("Unable to save PawsPort details. Please try again.");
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
              ? "PawsPort details saved. The microchip number is already registered. Check the number before trying again."
              : "PawsPort details saved. The microchip number could not be saved. Try saving it again.",
          );
          return;
        }
        setMicrochip(data as Microchip);
      }
      for (const name of ["identifier_value", "issuer_manufacturer"]) {
        const input = formElement.elements.namedItem(name);
        if (input instanceof HTMLInputElement) input.value = "";
      }
      setStatus("PawsPort saved.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="section shell narrow petDetail pawsPort">
      <Link to="/dashboard">Back to your pets</Link>
      {loading ? (
        <LoadingState>Loading PawsPort…</LoadingState>
      ) : pet ? (
        <>
          <div
            className="panel passportLead pawsPortCover"
            data-certified={certified === true}
            id="pawsport-cover"
          >
            <div className="passportLeadCopy">
              <img
                className="pawsPortBrand"
                src={
                  import.meta.env.BASE_URL +
                  "brand/ShelterPawtners/Shelter%20Pawtners%20Logo%20-%20black%20text.png"
                }
                alt="ShelterPawtners"
              />
              <span className="eyebrow">
                {certified ? "Shelter Certified PawsPort" : "Pet PawsPort"}
              </span>
              <h1>{pet.name}</h1>
              <p>
                {[
                  pet.species,
                  pet.breed,
                  pet.birth_date ? "Born " + pet.birth_date : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p>
                <ShieldCheck aria-hidden="true" /> Private to active Guardians
              </p>
            </div>
            {primaryPhoto && (
              <img
                className="pawsPortPhoto"
                src={primaryPhoto}
                alt={pet.name}
              />
            )}
          </div>

          <div className="pawsPortNavigation">
            {pets.length > 1 && (
              <label>
                Choose a pet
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
              </label>
            )}
            <div role="navigation" aria-label="PawsPort sections">
              <a href="#pawsport-today">Today</a>
              <a href="#pawsport-cover">PawsPort</a>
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
            <h2 id="pawsport-basics">PawsPort basics</h2>
            <form id="pawsport-form" onSubmit={save} noValidate>
              <fieldset className="gfFields" disabled={saving}>
                <label>
                  Pet name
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
                </label>
                <label>
                  Species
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
                </label>
              </fieldset>
              <div className="notice">
                <p>
                  <b>Adoption status:</b>{" "}
                  {certified
                    ? "Certified Shelter Pet"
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
                <PassportAllergies key={pet.id} petId={pet.id} />
              </div>
            </form>
            <section
              className="gfChecklist"
              aria-labelledby="pawsport-complete"
            >
              <div className="gfChecklistIntro">
                <h2 id="pawsport-complete">Complete this PawsPort</h2>
                {canEdit && (
                  <p>Optional details can be saved together below.</p>
                )}
              </div>
              <fieldset className="gfFields" disabled={saving}>
                {canEdit &&
                  (!hasBreed || !hasBirthDate || !hasAlteredStatus) && (
                    <button
                      type="button"
                      className="btn quiet"
                      aria-expanded={showEmptyBasics}
                      aria-controls="pawsport-optional-basics"
                      onClick={() => setShowEmptyBasics((shown) => !shown)}
                    >
                      {showEmptyBasics
                        ? "Hide optional basics"
                        : "Add optional basics"}
                    </button>
                  )}
                <div className="gfFields" id="pawsport-optional-basics">
                  {(hasBreed || (canEdit && showEmptyBasics)) && (
                    <label>
                      Breed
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
                    </label>
                  )}
                  {(hasBirthDate || (canEdit && showEmptyBasics)) && (
                    <label>
                      Birth date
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
                    </label>
                  )}
                  {(hasAlteredStatus || (canEdit && showEmptyBasics)) && (
                    <label>
                      Spay/neuter status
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
                    </label>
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
                          <label>
                            Weight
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
                          </label>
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
                        Private to your PawsPort. Full microchip numbers are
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
                          <label>
                            {microchip
                              ? "Add a corrected microchip number"
                              : "Microchip number"}
                            <input
                              form="pawsport-form"
                              name="identifier_value"

                              autoComplete="off"
                              inputMode="numeric"
                            />
                          </label>
                          <label>
                            Manufacturer or issuer (optional)
                            <input
                              form="pawsport-form"
                              name="issuer_manufacturer"

                              autoComplete="off"
                            />
                          </label>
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
              <PetMediaGallery
                session={session}
                petId={pet.id}
                canEdit={canEdit}
                onPrimaryPhoto={setPrimaryPhoto}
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
                    />
                  </div>
                </details>
                {session && (
                  <PassportLifecycleSections
                    petId={pet.id}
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
            <Link className="btn quiet" to="/marketplace?channel=pet">
              Browse pet offers
            </Link>
          </section>
          <section
            className="panel pawsPortOffers"
            id="pawsport-offers"
            aria-labelledby="pawsport-offers-heading"
          >
            <h2 id="pawsport-offers-heading">Offers and savings</h2>
            <div className="pawsPortOfferSections">
              <section>
                <h3>Claimed offers</h3>
                <p>Claim history will appear here when available.</p>
              </section>
              <section>
                <h3>Redeemed offers</h3>
                <p>Redemption history will appear here when available.</p>
              </section>
              <section>
                <h3>Savings</h3>
                <p>Verified savings will appear here when available.</p>
              </section>
            </div>
          </section>

          {canEdit && (
            <div className="pawsPortSave">
              <ActionButton
                variant="save"
                type="submit"
                form="pawsport-form"
                disabled={saving}
              >
                {saving ? "Saving…" : "Save PawsPort"}
              </ActionButton>
              <p role="status" aria-live="polite" aria-atomic="true">
                {status}
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="panel">
          <h1>Pet unavailable</h1>
          <p>This pet is not available under your active guardianships.</p>
          {status && <p role="status">{status}</p>}
        </div>
      )}
    </section>
  );
}
