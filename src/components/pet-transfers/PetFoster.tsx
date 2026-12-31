import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { day, today } from "../shelter-adoptions/shared";
import "./pet-transfers.css";

export type Foster = {
  foster_id: string;
  foster_name: string;
  starts_on: string;
  ends_on: string;
  ended_on: string | null;
};

/**
 * One pet's foster placements. `undefined` while loading or while the database
 * has no command to read them, so the section stays out of sight rather than
 * offering a placement nobody could end. `null` when loading failed.
 */
export function usePetFosters(shelterPetId: string | undefined) {
  const [state, setState] = useState<{ id: string; rows?: Foster[] | null }>();
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const turn = ++latest.current;
    if (!shelterPetId) return;
    const { data, error } = await supabase!.rpc("shelter_pet_fosters", {
      p_shelter_pet_id: shelterPetId,
    });
    if (turn !== latest.current) return;
    setState({
      id: shelterPetId,
      rows: !error
        ? ((data ?? []) as Foster[])
        : error.code === "PGRST202"
          ? undefined
          : null,
    });
  }, [shelterPetId]);
  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    fosters: state && state.id === shelterPetId ? state.rows : undefined,
    reload,
  };
}

function fosterError(error: {
  code?: string;
  hint?: string;
  message?: string;
}) {
  if (error.code === "42501")
    return "Only active staff of a verified shelter or rescue can do that.";
  if (error.hint === "foster_open")
    return "This pet is already in foster care. Reload to see it.";
  if (error.hint === "adopted" || error.hint === "withdrawn")
    return "This pet is no longer in your shelter’s care.";
  if (error.code === "22023" && error.message) return error.message;
  return "That didn’t save. Check your connection and try again.";
}

/** Shelter staff place a pet with a foster, and end it (issue 607 L4). */
export function PetFoster({
  shelterPetId,
  petName,
  fosters,
  onSaved,
}: {
  shelterPetId: string;
  petName: string;
  fosters: Foster[] | null;
  onSaved: (message: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [starts, setStarts] = useState(today);
  const [ends, setEnds] = useState("");
  const [endedOn, setEndedOn] = useState(today);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  if (fosters === null)
    return <p role="alert">We couldn’t load foster care. Try again.</p>;
  const open = fosters.find((f) => !f.ended_on);
  const past = fosters.filter((f) => f.ended_on);

  async function save(
    command: string,
    args: Record<string, unknown>,
    done: string,
  ) {
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc(command, args);
    if (error) setProblem(fosterError(error));
    else {
      setName("");
      setEnds("");
      await onSaved(done);
    }
    setBusy(false);
  }

  function place(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) return setProblem("Add the foster’s name.");
    if (!starts || !ends) return setProblem("Add both dates.");
    // A placement that has not started could not be ended.
    if (starts > today())
      return setProblem("The start date can’t be after today.");
    if (ends < starts)
      return setProblem("The end date can’t be before the start date.");
    void save(
      "start_pet_foster",
      {
        p_shelter_pet_id: shelterPetId,
        p_foster_name: name.trim(),
        p_starts_on: starts,
        p_ends_on: ends,
      },
      `${petName} is now in foster care.`,
    );
  }

  return (
    <div className="petFoster">
      {open ? (
        <form
          className="petMoves__confirm"
          aria-label="End foster care"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            if (!endedOn || endedOn < open.starts_on || endedOn > today())
              return setProblem("Choose a day from the start date to today.");
            void save(
              "end_pet_foster",
              { p_foster_id: open.foster_id, p_ended_on: endedOn },
              `Foster care has ended for ${petName}.`,
            );
          }}
        >
          <p>
            <strong>{open.foster_name}</strong> has {petName} since{" "}
            {day(open.starts_on)}. Planned end: {day(open.ends_on)}.
          </p>
          <Field label="Last day of foster care">
            <input
              type="date"
              min={open.starts_on}
              max={today()}
              value={endedOn}
              onChange={(event) => setEndedOn(event.currentTarget.value)}
            />
          </Field>
          {problem && <p role="alert">{problem}</p>}
          <Button type="submit" size="sm" variant="save" disabled={busy}>
            {busy ? "Saving…" : "End foster care"}
          </Button>
        </form>
      ) : (
        <form
          className="petMoves__confirm"
          aria-label="Place with a foster"
          noValidate
          onSubmit={place}
        >
          <p>
            Temporary care while {petName} stays your shelter’s pet. A foster
            gets no account and no ShelterCARD offers.
          </p>
          {/* New privacy wording: waiting for the attorney. */}
          <Field
            label="Foster’s name"
            help="Only your shelter’s staff see this name."
          >
            <input
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </Field>
          <Field label="Start date">
            <input
              type="date"
              max={today()}
              value={starts}
              onChange={(event) => setStarts(event.currentTarget.value)}
            />
          </Field>
          <Field label="Planned end date">
            <input
              type="date"
              min={starts}
              value={ends}
              onChange={(event) => setEnds(event.currentTarget.value)}
            />
          </Field>
          {problem && <p role="alert">{problem}</p>}
          <Button type="submit" size="sm" variant="save" disabled={busy}>
            {busy ? "Saving…" : "Place with foster"}
          </Button>
        </form>
      )}
      {past.length > 0 && (
        <ul className="custodyHistory" aria-label="Past foster care">
          {past.map((f) => (
            <li key={f.foster_id}>
              <strong>{f.foster_name}</strong>
              <span>
                {day(f.starts_on)} to {day(f.ended_on!)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
