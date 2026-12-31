/** A pet profile's choices for the public pet directory (issue 862). */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, Field } from "../../design/ui";
import {
  isCityName,
  loadDirectorySettings,
  placeLabel,
  syncListingPhoto,
  useDirectoryOpen,
  type DirectorySettings,
} from "../../lib/pet-directory";
import { supabase } from "../../lib/supabase";
import "./pet-directory.css";

export function PetDirectorySettings({
  petId,
  photoVersion,
}: {
  petId: string;
  /** Changes when the main photo does, so the listing's copy is remade. */
  photoVersion: string;
}) {
  const open = useDirectoryOpen();
  const [pet, setPet] = useState<DirectorySettings>();
  const [city, setCity] = useState("");
  const [savedCity, setSavedCity] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const find = async () =>
      (await loadDirectorySettings()).find((row) => row.pet_id === petId);
    let row = await find();
    if (row && (await syncListingPhoto(row))) row = await find();
    setPet(row);
  }, [petId]);

  useEffect(() => {
    if (!open) return;
    void load().catch(() =>
      setStatus("Your directory choices didn’t load. Reload the page."),
    );
  }, [open, load, photoVersion]);

  useEffect(() => {
    if (!open || !supabase) return;
    void supabase
      .from("pet_profile_details")
      .select("city")
      .eq("pet_id", petId)
      .maybeSingle()
      .then(({ data }) => {
        const value = (data?.city as string | null) ?? "";
        setCity(value);
        setSavedCity(value);
      });
  }, [open, petId]);

  // The sign-in notice links here; the panel appears after the page does.
  const ready = Boolean(pet);
  useEffect(() => {
    if (ready && window.location.hash === "#pet-directory")
      document.getElementById("pet-directory")?.scrollIntoView();
  }, [ready]);

  if (!open || (!pet && !status)) return null;

  async function change(
    key: "show_in_directory" | "direct_offers",
    value: boolean,
  ) {
    setBusy(true);
    setStatus("Saving…");
    const { error } = await supabase!.rpc("save_pet_directory_settings", {
      p_pet_id: petId,
      p_settings: { [key]: value },
    });
    if (!error) await load().catch(() => undefined);
    setStatus(error ? "That didn’t save. Try again." : "Saved.");
    setBusy(false);
  }

  async function saveCity(event: FormEvent) {
    event.preventDefault();
    const value = city.trim().replace(/\s+/g, " ");
    if (value && !isCityName(value))
      return setStatus("Enter a city name only, with no street or ZIP.");
    setBusy(true);
    setStatus("Saving…");
    const { error } = await supabase!.rpc("save_pet_profile_details", {
      p_pet_id: petId,
      p_details: { city: value },
    });
    if (!error) {
      setSavedCity(value);
      await load().catch(() => undefined);
    }
    setStatus(error ? "The city didn’t save. Try again." : "City saved.");
    setBusy(false);
  }

  const where = pet && placeLabel(pet.listed_city, pet.listed_place);
  return (
    <section
      className="panel petDirectoryPanel"
      id="pet-directory"
      aria-labelledby="pet-directory-heading"
    >
      <h2 id="pet-directory-heading">Pet directory</h2>
      {pet && (
        <>
          <p>
            The public <Link to="/pets">Pets page</Link> shows a first name,
            main photo, type and city. Nothing else, and never who you are.
          </p>
          <p className="petDirectoryState">
            {pet.listed ? (
              <>
                <b>Listed now</b> as{" "}
                {[pet.listed_name ?? "a pet with no name shown", where]
                  .filter(Boolean)
                  .join(", ")}
                {pet.photo_ready ? "." : ", without a photo."}
              </>
            ) : pet.hidden_by_admin ? (
              <>
                <b>Not listed.</b> ShelterPawtners has hidden this pet.{" "}
                <Link to="/support">Contact support</Link>.
              </>
            ) : (
              <b>Not listed.</b>
            )}
          </p>
          <Switch
            label="Show in the pet directory"
            help="Turn this off at any time, for example if your pet goes missing."
            checked={pet.show_in_directory}
            disabled={busy || (!pet.show_in_directory && !pet.can_turn_on)}
            onChange={(value) => void change("show_in_directory", value)}
          />
          <Switch
            label="Receive direct offers"
            help="Local businesses can add their own offers to this pet’s ShelterCARD."
            checked={pet.direct_offers}
            disabled={busy || (!pet.direct_offers && !pet.can_turn_on)}
            onChange={(value) => void change("direct_offers", value)}
          />
          {pet.can_turn_on ? (
            <form className="petDirectoryCity" onSubmit={saveCity} noValidate>
              <Field
                label="City for this pet"
                help="City only. Leave it empty to show the shelter’s city."
              >
                <input
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  maxLength={60}
                  autoComplete="address-level2"
                />
              </Field>
              <Button
                type="submit"
                variant="secondary"
                disabled={busy || city.trim() === savedCity}
              >
                Save city
              </Button>
            </form>
          ) : (
            <p>Only the primary Guardian can turn these on or set the city.</p>
          )}
        </>
      )}
      <p role="status" aria-live="polite" aria-atomic="true">
        {status}
      </p>
    </section>
  );
}

function Switch({
  label,
  help,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  help: string;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="petDirectorySwitch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-label={label}
      />
      <span>
        <b>{label}</b>
        <small>{help}</small>
      </span>
    </label>
  );
}
