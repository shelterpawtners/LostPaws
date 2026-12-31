import { useState, type FormEvent } from "react";
import { Button, Field } from "../../design/ui";
import type { ShelterPet } from "../../lib/shelter-pets";
import { today } from "./shared";

const empty = {
  pet_name: "",
  species: "dog",
  breed: "",
  sex: "",
  approximate_birth_date: "",
  microchip_number: "",
  source_animal_id: "",
};
export type PetFacts = typeof empty;

export const petFacts = (pet: ShelterPet): PetFacts => ({
  pet_name: pet.pet_name,
  species: pet.species,
  breed: pet.breed ?? "",
  sex: pet.sex ?? "",
  approximate_birth_date: pet.approximate_birth_date ?? "",
  microchip_number: pet.microchip_number ?? "",
  source_animal_id: pet.source_animal_id ?? "",
});

/** The pet's own facts: step 1, and Edit on its record. */
export function PetForm({
  initial = empty,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: PetFacts;
  submitLabel: string;
  /** Resolves to an error message, or nothing once saved. */
  onSubmit: (facts: PetFacts) => Promise<string | undefined>;
  onCancel: () => void;
}) {
  const [facts, setFacts] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof PetFacts, value: string) =>
    setFacts((f) => ({ ...f, [key]: value }));
  // A species recorded elsewhere stays selectable.
  const species = ["dog", "cat", "rabbit", "other"];
  if (!species.includes(initial.species)) species.push(initial.species);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!facts.pet_name.trim()) return setError("Add the pet’s name.");
    setBusy(true);
    setError("");
    const problem = await onSubmit(facts);
    setBusy(false);
    if (problem) setError(problem);
  }

  return (
    <form className="adoptionForm" onSubmit={submit} noValidate>
      <fieldset>
        <legend>Pet</legend>
        <Field label="Name">
          <input
            required
            maxLength={100}
            value={facts.pet_name}
            onChange={(e) => set("pet_name", e.target.value)}
          />
        </Field>
        <Field label="Species">
          <select
            value={facts.species}
            onChange={(e) => set("species", e.target.value)}
          >
            {species.map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Breed or mix">
          <input
            maxLength={100}
            value={facts.breed}
            onChange={(e) => set("breed", e.target.value)}
          />
        </Field>
        <Field label="Sex">
          <select
            value={facts.sex}
            onChange={(e) => set("sex", e.target.value)}
          >
            <option value="">Not recorded</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="unknown">Unknown</option>
          </select>
        </Field>
        <Field label="Birth date or estimate">
          <input
            type="date"
            max={today()}
            value={facts.approximate_birth_date}
            onChange={(e) => set("approximate_birth_date", e.target.value)}
          />
        </Field>
        <Field
          label="Microchip number"
          help="9 to 15 letters or digits. Spaces are fine."
        >
          <input
            autoComplete="off"
            maxLength={20}
            value={facts.microchip_number}
            onChange={(e) => set("microchip_number", e.target.value)}
          />
        </Field>
        <Field label="Shelter animal ID" help="Optional.">
          <input
            maxLength={100}
            value={facts.source_animal_id}
            onChange={(e) => set("source_animal_id", e.target.value)}
          />
        </Field>
      </fieldset>
      {error && (
        <p role="alert" className="shelterAdoptions__error">
          {error}
        </p>
      )}
      <div className="adoptionForm__actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
