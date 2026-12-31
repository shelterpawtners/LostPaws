import { useEffect, useState } from "react";
import { Button, Notice } from "../../design/ui";
import { loadPetMoves, type PetMove } from "./pet-moves";

/** On the Guardian's home: a shelter asked for a pet back and needs an answer. */
export function ReturnRequestNotice() {
  const [waiting, setWaiting] = useState<PetMove[]>([]);

  useEffect(() => {
    let current = true;
    loadPetMoves().then(
      (moves) => {
        if (current) setWaiting(moves.filter((move) => move.can_agree));
      },
      // The pet's own page shows the request and any loading problem.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, []);

  return waiting.map((move) => (
    <Notice key={move.move_id} tone="warning">
      <p>
        {move.shelter_name ?? "The shelter"} started a return for{" "}
        {move.pet_name}.
        {move.decision_opens_at &&
          ` Please answer by ${new Date(move.decision_opens_at).toLocaleDateString("en-US")}.`}
      </p>
      <Button size="sm" to={`/pets/${move.pet_id}#pet-move`}>
        Answer for {move.pet_name}
      </Button>
    </Notice>
  ));
}
