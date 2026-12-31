/** The public Pets page (issue 862): first name, photo, type and city only. */
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PawPrint } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  LoadingState,
  PageHeader,
} from "../../design/ui";
import { imageDataUrl } from "../../lib/image-data-url";
import {
  petTypeLabel,
  petTypes,
  placeLabel,
  useDirectoryOpen,
  type DirectoryListing,
} from "../../lib/pet-directory";
import { supabase } from "../../lib/supabase";
import { NotFoundPage } from "../NotFoundPage";
import "./pet-directory.css";

const PAGE_SIZE = 24;

export function PetDirectoryPage() {
  const open = useDirectoryOpen();
  if (open === undefined) return <LoadingState>Loading pets…</LoadingState>;
  return open ? <Listings /> : <NotFoundPage />;
}

function Listings() {
  const [params, setParams] = useSearchParams();
  const type = params.get("type") ?? "";
  const city = params.get("city") ?? "";
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  const [cities, setCities] = useState<string[]>([]);
  const [result, setResult] = useState<{
    key: string;
    rows: DirectoryListing[];
    error: string;
  }>();
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([type, city, page, attempt]);
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    void supabase!
      .rpc("public_pet_directory_cities")
      .then(({ data }) =>
        setCities((data ?? []).map((row: { city: string }) => row.city)),
      );
  }, []);

  useEffect(() => {
    let live = true;
    void supabase!
      .rpc("public_pet_directory", {
        p_type: type || null,
        p_city: city || null,
        p_limit: PAGE_SIZE,
        p_offset: (page - 1) * PAGE_SIZE,
      })
      .then(({ data, error }) => {
        if (!live) return;
        setResult({
          key,
          rows: (data ?? []) as DirectoryListing[],
          error: !error
            ? ""
            : error.hint === "too_many_requests"
              ? error.message
              : "The pets didn’t load. Check your connection and try again.",
        });
      });
    return () => {
      live = false;
    };
  }, [key, type, city, page]);

  function set(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== "page") next.delete("page");
    setParams(next);
  }

  const total = current?.rows[0]?.total_count ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  return (
    <section className="section shell petDirectoryPage">
      {/* Kept out of search results. */}
      <meta name="robots" content="noindex" />
      <PageHeader
        title="Pets"
        lead="Shelter pets in our community, and the ones ready for a home."
      />
      <form
        className="petDirectoryFilters"
        onSubmit={(event) => event.preventDefault()}
      >
        <Field label="Type of pet">
          <select
            value={type}
            onChange={(event) => set("type", event.target.value)}
          >
            <option value="">All pets</option>
            {petTypes.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="City">
          <select
            value={city}
            onChange={(event) => set("city", event.target.value)}
          >
            <option value="">All cities</option>
            {(city && !cities.includes(city) ? [city, ...cities] : cities).map(
              (name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ),
            )}
          </select>
        </Field>
      </form>
      {!current ? (
        <LoadingState>Loading pets…</LoadingState>
      ) : current.error ? (
        <div role="alert">
          <p>{current.error}</p>
          <Button onClick={() => setAttempt(attempt + 1)}>Try again</Button>
        </div>
      ) : !current.rows.length ? (
        <EmptyState
          title="No pets to show"
          action={
            type || city || page > 1 ? (
              <Button variant="secondary" onClick={() => setParams({})}>
                Show all pets
              </Button>
            ) : undefined
          }
        >
          Try another type or city.
        </EmptyState>
      ) : (
        <>
          <p role="status">
            {total} {total === 1 ? "pet" : "pets"}
          </p>
          <ul className="petDirectoryGrid">
            {current.rows.map((pet) => (
              <Listing key={pet.listing_id} pet={pet} />
            ))}
          </ul>
          {pages > 1 && (
            <nav className="petDirectoryPages" aria-label="Pages of pets">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => set("page", String(page - 1))}
              >
                Previous
              </Button>
              <span>
                Page {page} of {pages}
              </span>
              <Button
                variant="secondary"
                disabled={page >= pages}
                onClick={() => set("page", String(page + 1))}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

/** Photos are downloaded, never linked, so switching a pet off ends access. */
function usePhoto(bucket: string | null, path: string | null) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!bucket || !path) return;
    let live = true;
    void supabase!.storage
      .from(bucket)
      .download(path)
      .then(({ data }) => (data ? imageDataUrl(data) : ""))
      .catch(() => "")
      .then((value) => live && setUrl(value));
    return () => {
      live = false;
    };
  }, [bucket, path]);
  return url;
}

function Listing({ pet }: { pet: DirectoryListing }) {
  const photo = usePhoto(pet.photo_bucket, pet.photo_path);
  const name = pet.pet_name ?? "Shelter pet";
  const where = placeLabel(pet.city, pet.place);
  return (
    <Card as="li" className="petDirectoryCard">
      <div className="petDirectoryPhoto">
        {photo ? (
          <img src={photo} alt={`Photo of ${name}`} />
        ) : (
          <PawPrint aria-hidden="true" />
        )}
      </div>
      <h2>{name}</h2>
      <p>{[petTypeLabel(pet.pet_type), where].filter(Boolean).join(" · ")}</p>
      {pet.adoptable && pet.adopt_code && (
        <>
          <Badge tone="brand">Adopt me!</Badge>
          <Link
            className="petDirectoryAdopt"
            to={`/verify/${pet.adopt_code}`}
            aria-label={`Meet ${name}`}
          >
            Meet {name}
          </Link>
        </>
      )}
    </Card>
  );
}
