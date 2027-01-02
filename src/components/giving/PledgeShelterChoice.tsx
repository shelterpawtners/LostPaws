// issue 607: when neither the pet's ShelterCARD nor the business names a shelter, the
// Guardian picks who receives the pledge, once, before getting a code.
import { useEffect, useState } from "react";
import { Button, Field, FormStatus } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import { pledgePayeeNote, pledgeProblem } from "../../lib/giveback";

type Shelter = { id: string; public_name: string; designation: string | null };

export function PledgeShelterChoice({ onSaved }: { onSaved: () => void }) {
  const [shelters, setShelters] = useState<Shelter[] | null>();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void supabase?.rpc("list_giveback_recipients").then(({ data, error }) => {
      if (current) setShelters(error ? null : ((data as Shelter[]) ?? []));
    });
    return () => {
      current = false;
    };
  }, []);

  async function save() {
    if (!supabase || !picked || busy) return;
    setBusy(true);
    setError("");
    const { error: refused } = await supabase.rpc("choose_pledge_shelter", {
      p_recipient_id: picked,
    });
    setBusy(false);
    if (refused) setError(pledgeProblem(refused));
    else onSaved();
  }

  return (
    <section
      className="pledgeShelterChoice"
      aria-labelledby="pledge-shelter-title"
    >
      <h3 id="pledge-shelter-title">Pick a shelter</h3>
      <p>
        The business pledges a gift when you use this offer. Your pet’s card
        names no shelter, so you choose who it is recommended for. It costs you
        nothing, and we remember your choice. {pledgePayeeNote}
      </p>
      {shelters === undefined ? (
        <p role="status">Loading shelters and rescues…</p>
      ) : !shelters?.length ? (
        <p role="alert">
          {shelters
            ? "No shelter or rescue can receive pledges yet, so this offer can’t be claimed for this pet right now."
            : "We couldn’t load the list of shelters. Please try again later."}
        </p>
      ) : (
        <>
          <Field label="Shelter or rescue">
            <select
              value={picked}
              onChange={(event) => setPicked(event.target.value)}
            >
              <option value="">Choose a shelter or rescue</option>
              {shelters.map((item) => (
                <option key={item.id} value={item.id}>
                  {[item.public_name, item.designation]
                    .filter(Boolean)
                    .join(" ")}
                </option>
              ))}
            </select>
          </Field>
          {error && <FormStatus message={error} isError />}
          <Button
            type="button"
            variant="secondary"
            disabled={!picked || busy}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Save and get my code"}
          </Button>
        </>
      )}
    </section>
  );
}
