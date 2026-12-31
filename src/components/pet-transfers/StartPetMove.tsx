import { useState, type FormEvent } from "react";
import { Button, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { petMoveError } from "./pet-moves";
import "./pet-transfers.css";

/** A primary Guardian asks to return a pet, or to pass it to someone new. */
export function StartPetMove({
  petId,
  petName,
  onDone,
}: {
  petId: string;
  petName: string;
  onDone: (message: string) => void;
}) {
  const [kind, setKind] = useState<"return" | "rehome">("return");
  const [reason, setReason] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!reason.trim()) return setProblem("Add a short reason.");
    if (kind === "rehome" && (!name.trim() || !email.trim()))
      return setProblem("Add the new Guardian’s name and email.");
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("start_pet_move", {
      p_pet_id: petId,
      p_move_kind: kind,
      p_reason: reason,
      p_new_guardian:
        kind === "rehome" ? { adopter_name: name, adopter_email: email } : null,
    });
    setBusy(false);
    if (error) return setProblem(petMoveError(error));
    onDone(`${petName}’s shelter can now confirm the move.`);
  }

  return (
    <form className="petMoves__confirm" onSubmit={submit} noValidate>
      <p>
        {petName} stays with you until the shelter confirms. Then your access
        and open offer codes for {petName} end.
      </p>
      <Field label="What is happening?">
        <select
          value={kind}
          onChange={(event) =>
            setKind(event.currentTarget.value as "return" | "rehome")
          }
        >
          <option value="return">Going back to the shelter</option>
          <option value="rehome">Going to a new Guardian</option>
        </select>
      </Field>
      {kind === "rehome" && (
        <>
          <Field label="New Guardian’s name">
            <input
              autoComplete="off"
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </Field>
          <Field
            label="New Guardian’s email"
            help="For the shelter, to invite them if it agrees."
          >
            <input
              type="email"
              autoComplete="off"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
            />
          </Field>
        </>
      )}
      <Field
        label="Reason"
        help="The shelter sees this. A later Guardian never does."
      >
        <textarea
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.currentTarget.value)}
        />
      </Field>
      {problem && <p role="alert">{problem}</p>}
      <Button type="submit" size="sm" variant="save" disabled={busy}>
        {busy ? "Saving…" : "Ask the shelter"}
      </Button>
    </form>
  );
}
