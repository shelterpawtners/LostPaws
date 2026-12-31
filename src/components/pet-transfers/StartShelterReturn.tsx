import { useState, type FormEvent } from "react";
import { Button, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { petMoveError } from "./pet-moves";
import "./pet-transfers.css";

type AdoptedPet = {
  shelter_pet_id: string;
  pet_id: string;
  pet_name: string;
  source_animal_id: string | null;
};

/** Shelter staff start a return. The Guardian is asked to agree first. */
export function StartShelterReturn({
  shelterId,
  onStarted,
}: {
  shelterId: string;
  onStarted: () => void;
}) {
  const [pets, setPets] = useState<AdoptedPet[]>();
  const [petId, setPetId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");

  async function open() {
    setBusy(true);
    setProblem("");
    setMessage("");
    const { data, error } = await supabase!.rpc("list_shelter_pets", {
      p_shelter_organization_id: shelterId,
      p_pet_status: "adopted",
      p_limit: 200,
    });
    setBusy(false);
    if (error)
      return setProblem("We couldn’t load your adopted pets. Try again.");
    // A pet adopted twice has two records here; the newest comes first.
    const seen = new Set<string>();
    setPets(
      ((data ?? []) as AdoptedPet[]).filter(
        (pet) => !seen.has(pet.pet_id) && seen.add(pet.pet_id),
      ),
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
    setPetId("");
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
          <p>
            The Guardian is asked to agree. If they don’t answer in 7 days,
            ShelterPawtners decides. Then you confirm that you have the pet.
          </p>
          <Field label="Pet">
            <select
              value={petId}
              onChange={(event) => setPetId(event.currentTarget.value)}
            >
              <option value="">Choose a pet</option>
              {pets.map((pet) => (
                <option key={pet.shelter_pet_id} value={pet.shelter_pet_id}>
                  {pet.pet_name}
                  {pet.source_animal_id ? ` (${pet.source_animal_id})` : ""}
                </option>
              ))}
            </select>
          </Field>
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
