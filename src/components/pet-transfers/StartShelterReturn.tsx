import { useState, type FormEvent } from "react";
import { Button, Field } from "../../design/ui";
import { petStays, type ShelterPet } from "../../lib/shelter-pets";
import { supabase } from "../../lib/supabase";
import { loadShelterPets } from "../shelter-adoptions/shared";
import { petMoveError } from "./pet-moves";
import "./pet-transfers.css";

/** Shelter staff start a return. The Guardian is asked to agree first. */
export function StartShelterReturn({
  shelterId,
  pet,
  onStarted,
}: {
  shelterId: string;
  /** Set on that pet's own page, so there is nothing to choose. */
  pet?: ShelterPet;
  onStarted: () => void;
}) {
  const [pets, setPets] = useState<ShelterPet[]>();
  const [petId, setPetId] = useState(pet?.shelter_pet_id ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");

  async function open() {
    setProblem("");
    setMessage("");
    if (pet) return setPets([pet]);
    setBusy(true);
    const rows = await loadShelterPets(shelterId).catch(() => null);
    setBusy(false);
    if (!rows)
      return setProblem("We couldn’t load your adopted pets. Try again.");
    // Only pets whose latest stay ended in adoption can come back.
    setPets(
      petStays(rows)
        .map((stay) => stay.current)
        .filter((pet) => pet.pet_status === "adopted"),
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!petId) return setProblem("Choose a pet.");
    if (!reason.trim()) return setProblem("Add a short reason.");
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("shelter_start_pet_return", {
      p_shelter_pet_id: petId,
      p_reason: reason,
    });
    setBusy(false);
    if (error) return setProblem(petMoveError(error));
    setPets(undefined);
    setPetId(pet?.shelter_pet_id ?? "");
    setReason("");
    setMessage("Return started. The Guardian sees it on their dashboard.");
    onStarted();
  }

  if (!pets)
    return (
      <div className="petMoves__confirm">
        {message && <p role="status">{message}</p>}
        {problem && <p role="alert">{problem}</p>}
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => void open()}
        >
          {busy ? "Loading…" : "Start a return"}
        </Button>
      </div>
    );

  return (
    <form
      className="petMoves__confirm"
      aria-label="Start a return"
      onSubmit={submit}
      noValidate
    >
      {pets.length === 0 ? (
        <p>No pet has been adopted from your shelter here yet.</p>
      ) : (
        <>
          {/* New legal wording: waiting for the attorney. */}
          <p>
            The Guardian has 7 days to agree. If they don’t answer in 7 days,
            ShelterPawtners decides. If they say no, the pet stays with them.
            After a yes, you confirm that you have the pet.
          </p>
          {!pet && (
            <Field label="Pet">
              <select
                value={petId}
                onChange={(event) => setPetId(event.currentTarget.value)}
              >
                <option value="">Choose a pet</option>
                {pets.map((row) => (
                  <option key={row.shelter_pet_id} value={row.shelter_pet_id}>
                    {row.pet_name}
                    {row.source_animal_id ? ` (${row.source_animal_id})` : ""}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Reason" help="The Guardian sees this.">
            <textarea
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.currentTarget.value)}
            />
          </Field>
        </>
      )}
      {problem && <p role="alert">{problem}</p>}
      <div className="reasonedActions">
        {pets.length > 0 && (
          <Button type="submit" size="sm" variant="save" disabled={busy}>
            {busy ? "Saving…" : "Ask the Guardian"}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setPets(undefined);
            setProblem("");
          }}
        >
          Go back
        </Button>
      </div>
    </form>
  );
}
