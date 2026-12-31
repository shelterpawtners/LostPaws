import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../design/ui";
import {
  downloadAdoptionEvidence,
  evidenceAccept,
  evidenceFileError,
  uploadAdoptionEvidence,
} from "../../lib/passport-lifecycle";
import { day, run } from "./shared";

type Paperwork = {
  paperwork_path: string | null;
  uploaded_at: string | null;
  can_change: boolean;
};

/** Uploads the file and puts it in use. Returns a readable error, or nothing. */
export async function savePaperwork(
  shelterId: string,
  activationId: string,
  file: File,
): Promise<string | undefined> {
  const problem = evidenceFileError(file);
  if (problem) return problem;
  try {
    const path = await uploadAdoptionEvidence(
      `shelter/${shelterId}/${activationId}`,
      file,
    );
    const { error } = await run("set_adoption_paperwork", {
      p_activation_id: activationId,
      p_path: path,
    });
    return error;
  } catch {
    return "The paperwork didn’t upload. Check your connection and try again.";
  }
}

/** The paperwork of one named Guardian's adoption, needed before their code. */
export function AdoptionPaperwork({
  shelterId,
  activationId,
  onReady,
}: {
  shelterId: string;
  activationId: string;
  /** Whether the paperwork is in; codes and invitations need it. */
  onReady: (ready: boolean) => void;
}) {
  const [paperwork, setPaperwork] = useState<Paperwork>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { row, error } = await run<Paperwork>("adoption_paperwork", {
      p_activation_id: activationId,
    });
    if (error || !row)
      return setError(error ?? "The paperwork couldn’t be loaded.");
    setPaperwork(row);
    onReady(!!row.paperwork_path);
  }, [activationId, onReady]);
  useEffect(() => {
    void load();
  }, [load]);

  async function choose(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const problem = await savePaperwork(shelterId, activationId, file);
    if (problem) setError(problem);
    else {
      setMessage("Paperwork saved.");
      await load();
    }
    setBusy(false);
  }

  async function open(path: string) {
    setError("");
    try {
      await downloadAdoptionEvidence(path);
    } catch {
      setError("The paperwork couldn’t be opened. Try again.");
    }
  }

  const path = paperwork?.paperwork_path;
  return (
    <div className="adoptionPaperwork">
      {paperwork && (
        <p className="petSteps__text">
          {path
            ? `Adoption paperwork uploaded${paperwork.uploaded_at ? ` on ${day(paperwork.uploaded_at)}` : ""}.`
            : "Upload the adoption paperwork to get the sign-up code. PDF, JPEG or PNG, up to 10 MB."}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept={evidenceAccept}
        aria-label="Adoption paperwork"
        hidden
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <div className="adoptedPet__actions">
        {paperwork?.can_change && (
          <Button
            size="sm"
            variant={path ? "ghost" : "primary"}
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy
              ? "Uploading…"
              : path
                ? "Replace paperwork"
                : "Upload paperwork"}
          </Button>
        )}
        {path && (
          <Button size="sm" variant="ghost" onClick={() => void open(path)}>
            Download paperwork
          </Button>
        )}
      </div>
      <p role="status" className="petSteps__text">
        {message}
      </p>
      {error && (
        <p role="alert" className="shelterAdoptions__error">
          {error}
        </p>
      )}
    </div>
  );
}
