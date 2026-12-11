/**
 * /pets/:petId/pawsport (issue 558, P3): the PawsPort book rendered from
 * `pawsport_view`. The edition, every field and every stamp come from the
 * database; blank fields are hidden. Lazy-loaded (src/main.tsx).
 */
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { LoadingState } from "../LoadingState";
import { Book3D, buildBook } from "./PawsPortBook";
import { toPetRecord, type PetRecord } from "./pawsport-record";

type Load =
  | { state: "loading" }
  | { state: "missing" }
  | { state: "error" }
  | { state: "ready"; record: PetRecord };

export function PawsPortPage() {
  const { petId = "" } = useParams();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [photo, setPhoto] = useState<string>();
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState<"L" | "R" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setLoad({ state: "loading" });
    if (!supabase) {
      setLoad({ state: "error" });
      return;
    }
    void supabase
      .rpc("pawsport_view", { p_pet_id: petId })
      .then(({ data, error }) => {
        if (!current) return;
        if (error)
          setLoad({
            state:
              error.code === "42501" || error.code === "22P02"
                ? "missing"
                : "error",
          });
        else setLoad({ state: "ready", record: toPetRecord(petId, data) });
      });
    return () => {
      current = false;
    };
  }, [petId, attempt]);

  const photoPath =
    load.state === "ready" ? load.record.identity.photoPath : undefined;
  useEffect(() => {
    if (!supabase || !photoPath) return;
    let current = true;
    void supabase.storage
      .from("pet-photos")
      .createSignedUrl(photoPath, 600)
      .then(({ data, error }) => {
        if (current && !error) setPhoto(data?.signedUrl);
      });
    return () => {
      current = false;
    };
  }, [photoPath]);

  const record = load.state === "ready" ? load.record : null;
  const book = useMemo(
    () => (record ? buildBook(record, photo) : null),
    [record, photo],
  );
  const closeZoom = useCallback((side: "L" | "R" | null) => setZoom(side), []);

  if (load.state === "loading")
    return <LoadingState>Opening the PawsPort…</LoadingState>;
  if (load.state !== "ready" || !book || !record)
    return (
      <section className="section shell narrow">
        <h1>
          {load.state === "missing"
            ? "This PawsPort isn’t available"
            : "The PawsPort didn’t load"}
        </h1>
        <p>
          {load.state === "missing"
            ? "Only a pet’s current Guardians can open its PawsPort. Check that you’re signed in to the right account."
            : "Check your connection and try again."}
        </p>
        <p>
          {load.state === "error" && (
            <button
              type="button"
              className="ppStep"
              onClick={() => setAttempt((a) => a + 1)}
            >
              Try again
            </button>
          )}{" "}
          <Link to="/dashboard">Back to your pets</Link>
        </p>
      </section>
    );

  const last = book.leaves.length;
  const spreadLabel = (p: number) =>
    p === 0
      ? "Cover"
      : book.tabs
          .filter((t) => t.spread === p)
          .map((t) => t.label)
          .join(" and ") || "Notes";
  const go = (p: number) => {
    setZoom(null);
    setPage(Math.max(0, Math.min(last, p)));
  };
  const name = record.identity.name;

  return (
    <div className="pp ppScreen section shell">
      <div className="ppScreenHead">
        <Link to={`/pets/${record.petId}`}>Back to {name}’s profile</Link>
        <h1>{name}’s PawsPort</h1>
        <p>
          {record.edition === "certified"
            ? "Shelter Certified PawsPort. The shelter confirmed this adoption."
            : "Pet PawsPort. Private to this pet’s Guardians."}
        </p>
      </div>

      <Book3D
        edition={record.edition}
        leaves={book.leaves}
        basePage={book.basePage}
        page={page}
        onOpen={() => go(1)}
        pressing={page > 0 && page === book.certSpread}
        zoom={zoom}
        onZoom={closeZoom}
      />

      <div className="ppControls" role="group" aria-label="PawsPort pages">
        <div className="ppSteps">
          <button
            type="button"
            className="ppStep"
            onClick={() => go(page - 1)}
            disabled={page === 0}
          >
            <ChevronLeft aria-hidden="true" /> Previous
          </button>
          <button
            type="button"
            className="ppStep"
            onClick={() => go(page + 1)}
            disabled={page === last}
          >
            {page === 0 ? "Open" : "Next"} <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <ul className="ppTabs">
          <li>
            <button
              type="button"
              className="ppTab"
              aria-current={page === 0}
              onClick={() => go(0)}
            >
              Cover
            </button>
          </li>
          {book.tabs.map((t) => (
            <li key={t.key}>
              <button
                type="button"
                className="ppTab"
                aria-current={page === t.spread}
                onClick={() => go(t.spread)}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
        {page > 0 && (
          <div className="ppEnlarges">
            <button
              type="button"
              className="ppEnlarge"
              onClick={() => setZoom("L")}
            >
              <Maximize2 aria-hidden="true" /> Read left page
            </button>
            <button
              type="button"
              className="ppEnlarge"
              onClick={() => setZoom("R")}
            >
              <Maximize2 aria-hidden="true" /> Read right page
            </button>
          </div>
        )}
      </div>
      <p className="ppSr" aria-live="polite">
        Showing {spreadLabel(page)}
      </p>
    </div>
  );
}
