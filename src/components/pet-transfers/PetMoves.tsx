import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, EmptyState, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { ReasonedActions, type Choice } from "../workspace/ReasonedActions";
import {
  loadPetMoves,
  moveKind,
  moveStatus,
  petMoveError,
  type PetMove,
} from "./pet-moves";
import "./pet-transfers.css";

const day = (value: string) => new Date(value).toLocaleDateString("en-US");

function choices(move: PetMove, asShelter: boolean): Choice[] {
  if (move.can_review)
    return (["keep", "end"] as const).map((decision) => ({
      id: decision,
      label: decision === "keep" ? "Keep Certified" : "End Certified",
      title: `${decision === "keep" ? "Keep" : "End"} Certified status for ${move.pet_name}`,
      variant: decision === "keep" ? "save" : "cancel",
      run: async (reason) => {
        const { error } = await supabase!.rpc("review_private_rehome", {
          p_move_id: move.move_id,
          p_decision: decision,
          p_note: reason,
        });
        return { error: error ? { message: petMoveError(error) } : null };
      },
      done: `${move.pet_name}’s review is saved.`,
    }));
  if (!move.can_close) return [];
  return [
    {
      id: "close",
      label: asShelter ? "Decline" : "Cancel move",
      title: `${asShelter ? "Decline" : "Cancel"} the move for ${move.pet_name}`,
      effect: "The pet stays with its Guardian.",
      variant: "cancel",
      run: async (reason) => {
        const { error } = await supabase!.rpc("close_pet_move", {
          p_move_id: move.move_id,
          p_reason: reason,
        });
        return { error: error ? { message: petMoveError(error) } : null };
      },
      done: `${move.pet_name}’s move is ${asShelter ? "declined" : "cancelled"}.`,
    },
  ];
}

function ConfirmMove({
  move,
  onDone,
}: {
  move: PetMove;
  onDone: (message: string) => void;
}) {
  const rehome = move.move_kind === "rehome";
  const [date, setDate] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (rehome && !date) return setProblem("Add the adoption date.");
    if (!agreed) return setProblem("Tick the box to confirm.");
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("confirm_pet_move", {
      p_move_id: move.move_id,
      p_guardian: rehome
        ? { adoption_date: date, consent_basis: "adopter_requested" }
        : null,
    });
    setBusy(false);
    if (error) return setProblem(petMoveError(error));
    onDone(
      rehome
        ? `${move.pet_name}’s new Guardian is named. Add the adoption paperwork next.`
        : `${move.pet_name} is back in your shelter’s care.`,
    );
  }

  return (
    <form className="petMoves__confirm" onSubmit={submit} noValidate>
      <p>
        The current Guardian’s access and open offer codes end when you confirm.
      </p>
      {rehome && (
        <Field label="Adoption date">
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.currentTarget.value)}
          />
        </Field>
      )}
      <label className="petMoves__check">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.currentTarget.checked)}
        />
        <span>
          {rehome
            ? "Our shelter agrees, and the new Guardian asked for an invitation."
            : `Our shelter has ${move.pet_name}.`}
        </span>
      </label>
      {problem && <p role="alert">{problem}</p>}
      <Button type="submit" size="sm" variant="save" disabled={busy}>
        {busy ? "Saving…" : rehome ? "Confirm new Guardian" : "Confirm return"}
      </Button>
    </form>
  );
}

/** Returns and rehoming: a shelter's list, a Guardian's own, or the review list. */
export function PetMoves({
  shelterId,
  petId,
  onChanged,
}: {
  shelterId?: string;
  /** Only this pet's requests, for its own page. */
  petId?: string;
  onChanged?: () => void;
}) {
  const [moves, setMoves] = useState<PetMove[] | null>();
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    const all = await loadPetMoves(shelterId).catch(() => null);
    setMoves(all && petId ? all.filter((m) => m.pet_id === petId) : all);
  }, [shelterId, petId]);
  useEffect(() => {
    void load();
  }, [load]);

  const done = (message: string) => {
    setStatus(message);
    void load();
    onChanged?.();
  };

  return (
    <section className="petMoves" aria-label="Returns and rehoming">
      <p role="status">
        {status || (moves === undefined ? "Loading moves…" : "")}
      </p>
      {moves === null && (
        <p role="alert">We couldn’t load the moves. Try again.</p>
      )}
      {moves?.length === 0 && !petId && (
        <EmptyState title="No returns or rehoming">
          A pet going back to its shelter or to a new Guardian shows here.
        </EmptyState>
      )}
      {moves?.map((move) => (
        <Card key={move.move_id} as="article" className="petMoves__card">
          <h2>{move.pet_name}</h2>
          <Badge>{moveStatus[move.move_status]}</Badge>
          <p>
            {[moveKind[move.move_kind], move.shelter_name]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p>Started {day(move.requested_at)}</p>
          {move.reason && <p>Reason: {move.reason}</p>}
          {move.new_guardian_name && (
            <p>
              New Guardian: {move.new_guardian_name}, {move.new_guardian_email}
            </p>
          )}
          {move.can_confirm && <ConfirmMove move={move} onDone={done} />}
          <ReasonedActions
            subject={move.pet_name}
            choices={choices(move, move.can_confirm)}
            minReason={1}
            onDone={done}
          />
        </Card>
      ))}
    </section>
  );
}
