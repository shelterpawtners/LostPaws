import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../design/ui";
import { PetMoves } from "./PetMoves";
import { loadPetMoves } from "./pet-moves";
import { StartPetMove } from "./StartPetMove";

/** On the primary Guardian's pet page: ask for a return or a new Guardian. */
export function GuardianPetMove({
  petId,
  petName,
}: {
  petId: string;
  petName: string;
}) {
  const [waiting, setWaiting] = useState<boolean>();
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState("");
  const [round, setRound] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  const check = useCallback(async () => {
    const moves = await loadPetMoves().catch(() => null);
    setWaiting(
      moves?.some((m) => m.pet_id === petId && m.move_status === "requested") ??
        false,
    );
  }, [petId]);
  useEffect(() => {
    void check();
  }, [check]);

  // This section appears after the page has handled its own link target.
  useEffect(() => {
    if (window.location.hash !== "#pet-move") return;
    heading.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="panel lifecycleStack" aria-labelledby="pet-move">
      <h2 id="pet-move" ref={heading} tabIndex={-1}>
        Return or rehome
      </h2>
      <p>
        If {petName} is going back to the shelter or to a new Guardian through
        the shelter, ask the shelter here.
      </p>
      {message && <p role="status">{message}</p>}
      {waiting === false &&
        (starting ? (
          <StartPetMove
            petId={petId}
            petName={petName}
            onDone={(done) => {
              setStarting(false);
              setMessage(done);
              setRound((n) => n + 1);
              void check();
            }}
          />
        ) : (
          <div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setMessage("");
                setStarting(true);
              }}
            >
              Start a return or rehome
            </Button>
          </div>
        ))}
      <PetMoves
        key={round}
        petId={petId}
        onChanged={() => {
          setMessage("");
          void check();
        }}
      />
    </section>
  );
}
