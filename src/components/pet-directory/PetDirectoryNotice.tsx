/**
 * Tells a Guardian about the pet directory the first time they are signed in
 * after it opens (issue 862). The wording waits for attorney review; a
 * material change needs a new version in private.pd_notice_version().
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../design/ui";
import {
  loadDirectorySettings,
  syncListingPhoto,
  useDirectoryOpen,
} from "../../lib/pet-directory";
import { supabase } from "../../lib/supabase";
import "./pet-directory.css";

/** The answer for the signed-in member, kept while they move between pages. */
let checked: { userId: string; petId: string | null } | undefined;

export function PetDirectoryNotice({ userId }: { userId: string }) {
  const open = useDirectoryOpen();
  const [petId, setPetId] = useState<string | null>(
    checked?.userId === userId ? checked.petId : null,
  );

  useEffect(() => {
    if (!open || !supabase || checked?.userId === userId) return;
    let current = true;
    void (async () => {
      const { data } = await supabase!.rpc("pet_directory_notice_due");
      if (data !== true) return null;
      const pets = await loadDirectorySettings();
      // Listings start with a photo without opening each pet profile.
      for (const pet of pets) await syncListingPhoto(pet);
      return pets[0]?.pet_id ?? null;
    })()
      .then((id) => {
        checked = { userId, petId: id };
        if (current) setPetId(id);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [open, userId]);

  if (!open || !petId) return null;

  function seen() {
    checked = { userId, petId: null };
    setPetId(null);
    void supabase!.rpc("mark_pet_directory_notice_seen").then(() => undefined);
  }

  return (
    <aside className="petDirectoryNotice" aria-label="Pet directory notice">
      <div className="shell">
        <p>
          <b>Your pet is now in our public pet directory.</b> It shows a first
          name, main photo, type and city, and nothing else. You can switch it
          off for each pet at any time.
        </p>
        <div className="petDirectoryNoticeActions">
          <Link to={`/pets/${petId}#pet-directory`} onClick={seen}>
            Change or switch off
          </Link>
          <Button variant="secondary" onClick={seen}>
            Got it
          </Button>
        </div>
      </div>
    </aside>
  );
}
