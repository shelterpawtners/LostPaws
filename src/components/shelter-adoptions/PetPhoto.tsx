import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Button } from "../../design/ui";
import {
  removePetPhoto,
  uploadPetPhoto,
  usePetPhoto,
} from "../../lib/shelter-pet-photo";
import type { ShelterPet } from "../../lib/shelter-pets";
import { run } from "./shared";

/** The pet's one photo: add, change or remove it while the pet is in care. */
export function PetPhoto({
  pet,
  onDone,
}: {
  pet: ShelterPet;
  /** Reloads the pet and shows the message. */
  onDone: (message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const url = usePetPhoto(pet.photo_path);

  async function save(path: string | null) {
    const { row, error } = await run<{
      previous_photo_path: string | null;
      needs_recertify: boolean;
    }>("set_shelter_pet_photo", {
      p_shelter_pet_id: pet.shelter_pet_id,
      p_photo_path: path,
    });
    if (error) {
      if (path) await removePetPhoto(path);
      return setError(error);
    }
    if (row?.previous_photo_path) await removePetPhoto(row.previous_photo_path);
    await onDone(
      `Photo ${path ? "saved" : "removed"}.${row?.needs_recertify ? " Certify the pet again." : ""}`,
    );
  }

  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    await work();
    setBusy(false);
  }

  const choose = (file: File | undefined) =>
    file &&
    act(async () => {
      const { path, error } = await uploadPetPhoto(
        pet.shelter_organization_id,
        pet.shelter_pet_id,
        file,
      );
      if (path) await save(path);
      else setError(error ?? "The photo didn’t upload.");
    });

  if (!pet.photo_path && !pet.can_edit) return null;
  return (
    <div className="petPhoto">
      {url && <img src={url} alt={`${pet.pet_name}’s photo`} />}
      {pet.photo_path && url === null && (
        <p className="petSteps__text">The photo couldn’t be loaded.</p>
      )}
      {pet.can_edit && (
        <>
          <p className="petSteps__text">
            The public sees the photo only while {pet.pet_name} is marked
            adoptable. A new photo means certifying the pet again.
          </p>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`Photo of ${pet.pet_name}`}
            hidden
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div className="adoptedPet__actions">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <ImagePlus aria-hidden="true" size={18} />{" "}
              {busy ? "Saving…" : pet.photo_path ? "Change photo" : "Add photo"}
            </Button>
            {pet.photo_path && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void act(() => save(null))}
              >
                Remove photo
              </Button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="shelterAdoptions__error">
          {error}
        </p>
      )}
    </div>
  );
}
