import { useEffect, useState } from "react";
import { FileText, Lock } from "lucide-react";
import { Button } from "../design/ui";
import {
  adoptionPaperPreview,
  downloadAdoptionEvidence,
  formatDate,
} from "../lib/passport-lifecycle";
import { supabase } from "../lib/supabase";

export type AdoptionPaper = {
  paper_path: string;
  adoption_date: string | null;
  shelter_name: string;
};

/** The signed-in Guardian's own adoption paper for this pet, if there is one. */
export function useAdoptionPaper(petId: string, userId: string | undefined) {
  const [loaded, setLoaded] = useState<{
    key: string;
    paper?: AdoptionPaper;
  }>();
  const key = `${userId}/${petId}`;
  useEffect(() => {
    if (!supabase || !petId || !userId) return;
    let current = true;
    void supabase
      .rpc("my_adoption_paper", { p_pet_id: petId })
      .then(({ data }) => {
        if (current) setLoaded({ key, paper: data?.[0] });
      });
    return () => {
      current = false;
    };
  }, [petId, userId, key]);
  return loaded?.key === key ? loaded.paper : undefined;
}

/** Shown beside the pet's main photo. Never part of the pet's shared photos. */
export function AdoptionPaperCard({ paper }: { paper: AdoptionPaper }) {
  const { paper_path: path } = paper;
  const isPdf = path.toLowerCase().endsWith(".pdf");
  const [preview, setPreview] = useState<{ path: string; url: string }>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (isPdf) return;
    let current = true;
    adoptionPaperPreview(path).then(
      (url) => current && setPreview({ path, url }),
      () => {
        // The icon stays, and the download still works or says why not.
      },
    );
    return () => {
      current = false;
    };
  }, [path, isPdf]);

  async function open() {
    setError("");
    try {
      await downloadAdoptionEvidence(path);
    } catch {
      setError("The adoption paper couldn’t be opened. Try again.");
    }
  }

  return (
    <article
      className="petMediaCard adoptionPaperCard"
      aria-label="Adoption paper"
    >
      <div className="petMediaImageWrap">
        {preview?.path === path ? (
          <img src={preview.url} alt="Adoption paper" />
        ) : (
          <div className="adoptionPaperCard__file" aria-hidden="true">
            <FileText />
            {isPdf ? "PDF" : "Image"}
          </div>
        )}
        <span className="petMediaPrimary">
          <Lock aria-hidden="true" /> Private
        </span>
      </div>
      <p>Adoption paper</p>
      <small>
        {paper.shelter_name}
        {paper.adoption_date && ` · ${formatDate(paper.adoption_date)}`}
      </small>
      <div className="petMediaActions">
        <Button size="sm" variant="ghost" onClick={() => void open()}>
          Download paper
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
