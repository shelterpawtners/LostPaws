import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Building2 } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { Badge, Button, Field, PageHeader } from "../design/ui";
import { supabase } from "../lib/supabase";
import { welfareKindLabel, type WelfareKind } from "../lib/directory-listings";
import {
  searchShelters,
  shelterPlace,
  shelterSearchMinLength,
  type ShelterMatch,
} from "../lib/shelter-lookup";
import {
  listingState,
  registrationProblem,
  registrationRow,
  sameNameListings,
  sameNameQuery,
  type ShelterRegistration,
} from "../lib/shelter-onboarding";
import { selectedOrgStorageKey } from "../lib/organization-selection";
import { directoryListingPath } from "./DirectoryListingDetail";
import { FormStatus } from "./FormStatus";
import "./shelter-onboarding.css";

/** How long typing pauses before a search runs. */
const searchDelayMs = 300;
const titleId = "shelter-onboarding-title";

type Step = "find" | "register" | "done";
type Membership = { id: string; name: string };

/**
 * Shelter and rescue sign-up. Most Michigan shelters and rescues already have
 * a directory page, so the first step finds that page and sends staff to the
 * existing claim flow. Registering a new organization is the fallback, and an
 * exact name match with a listed page asks before making a second one.
 * Writes are the same as the old form: one `submitted` organization and the
 * creator's owner membership, under the existing RLS.
 */
export function ShelterOnboarding({ session }: { session: Session | null }) {
  const userId = session?.user.id;
  const [step, setStep] = useState<Step>("find");
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<ShelterRegistration>({
    name: "",
    kind: "shelter",
    email: session?.user.email ?? "",
    phone: "",
    website: "",
    instagram: "",
  });
  const [sameName, setSameName] = useState<ShelterMatch[]>([]);
  const [confirmedDifferent, setConfirmedDifferent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const [created, setCreated] = useState<Membership | null>(null);
  const sameNameHeading = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);

  // A person who already belongs to a shelter or rescue is shown it, so a
  // second visit does not make a duplicate organization.
  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;
    let current = true;
    void client
      .from("organization_memberships")
      .select("organizations(id,public_name,organization_type_code)")
      .eq("user_id", userId)
      .eq("status", "active")
      .then(({ data }) => {
        if (!current || !data) return;
        setMemberships(
          data.flatMap((row) => {
            const org = row.organizations as unknown as {
              id: string;
              public_name: string;
              organization_type_code: string | null;
            } | null;
            return org &&
              (org.organization_type_code === "shelter" ||
                org.organization_type_code === "rescue")
              ? [{ id: org.id, name: org.public_name }]
              : [];
          }),
        );
      });
    return () => {
      current = false;
    };
  }, [userId]);

  // Moving between steps keeps the page, so move focus to the new title.
  // The first view is left to the route's own focus handling.
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    // PageHeader renders the h1; make it focusable only for this move.
    const title = document.getElementById(titleId);
    if (title) {
      title.tabIndex = -1;
      title.focus();
    }
  }, [step]);

  const showSameName = sameName.length > 0 && !confirmedDifferent;
  useEffect(() => {
    if (showSameName) sameNameHeading.current?.focus();
  }, [showSameName]);

  const update = (key: keyof ShelterRegistration, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (key === "name") {
      setSameName([]);
      setConfirmedDifferent(false);
    }
  };

  function fail(message: string) {
    setStatus(message);
    setStatusIsError(true);
  }

  async function register(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const client = supabase;
    if (saving) return;
    setStatusIsError(false);
    const problem = registrationProblem(form);
    if (problem) return fail(problem);
    if (!client) return fail("The development connection is unavailable.");
    if (!userId) return fail("Please sign in before registering.");
    setSaving(true);
    if (!confirmedDifferent) {
      setStatus("Checking the directory…");
      const search = await searchShelters(sameNameQuery(form.name));
      const matches = search.failed
        ? []
        : sameNameListings(form.name, search.matches);
      if (matches.length) {
        setSameName(matches);
        setSaving(false);
        setStatus("");
        return;
      }
    }
    setStatus("Sending your registration…");
    const { data: org, error } = await client
      .from("organizations")
      .insert(registrationRow(form, userId))
      .select("id, public_name")
      .single();
    if (error || !org) {
      setSaving(false);
      return fail(
        `Your registration didn't go through. ${error?.message ?? "Try again."}`,
      );
    }
    const { error: membershipError } = await client
      .from("organization_memberships")
      .insert({ organization_id: org.id, user_id: userId, role: "owner" });
    if (membershipError) {
      setSaving(false);
      return fail(
        `${org.public_name} was saved, but you weren't added to it yet. ${membershipError.message}`,
      );
    }
    // The profile editor opens the stored organization.
    localStorage.setItem(selectedOrgStorageKey(userId), String(org.id));
    setSaving(false);
    setStatus("");
    setCreated({ id: String(org.id), name: org.public_name });
    setStep("done");
  }

  const back = (
    <Link className="shelterOnboardBack" to="/dashboard">
      Back to your dashboard
    </Link>
  );

  if (step === "done" && created)
    return (
      <section className="section shell narrow shelterOnboard">
        <PageHeader
          titleId={titleId}
          title="Your registration is in"
          lead={`${created.name} stays private until our team checks it. You can add details to its profile now.`}
          actions={
            <>
              <Button
                to={`/business?organization=${encodeURIComponent(created.id)}`}
              >
                Add details to the profile
              </Button>
              <Button to="/dashboard" variant="secondary">
                Go to your dashboard
              </Button>
            </>
          }
        />
        <div className="shelterOnboardPanel">
          <h2>Good to add next</h2>
          <ul>
            <li>A short public description</li>
            <li>Your address or service area</li>
            <li>Your logo</li>
          </ul>
        </div>
      </section>
    );

  if (step === "register")
    return (
      <section className="section shell narrow shelterOnboard">
        <PageHeader
          before={
            <button
              type="button"
              className="shelterOnboardBack"
              onClick={() => {
                setStatus("");
                setStep("find");
              }}
            >
              Back to search
            </button>
          }
          titleId={titleId}
          title="Register your shelter or rescue"
          lead="The name and type are all you need to start. Add hours, photos and how to adopt on your profile later."
        />
        <form className="shelterOnboardForm" onSubmit={register} noValidate>
          <Field label="Public name">
            <input
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              required
              autoComplete="organization"
              enterKeyHint="next"
            />
          </Field>
          <fieldset className="shelterOnboardKinds">
            <legend>Which are you?</legend>
            {(["shelter", "rescue"] as WelfareKind[]).map((kind) => (
              <label key={kind} className="shelterOnboardKind">
                <input
                  type="radio"
                  name="kind"
                  value={kind}
                  checked={form.kind === kind}
                  onChange={() => update("kind", kind)}
                />
                <span>{welfareKindLabel[kind]}</span>
              </label>
            ))}
          </fieldset>
          <Field
            label="Contact email"
            help="Where we reach you about this registration. It starts as your account email."
          >
            <input
              type="email"
              value={form.email}
              onChange={(event) => update("email", event.target.value)}
              autoComplete="email"
              inputMode="email"
              enterKeyHint="next"
            />
          </Field>
          <Field label="Phone (optional)">
            <input
              type="tel"
              value={form.phone}
              onChange={(event) => update("phone", event.target.value)}
              autoComplete="tel"
              inputMode="tel"
              enterKeyHint="next"
            />
          </Field>
          <Field label="Website (optional)">
            <input
              type="url"
              value={form.website}
              onChange={(event) => update("website", event.target.value)}
              autoComplete="url"
              inputMode="url"
              placeholder="example.org"
              enterKeyHint="next"
            />
          </Field>
          <Field label="Instagram profile (optional)">
            <input
              value={form.instagram}
              onChange={(event) => update("instagram", event.target.value)}
              placeholder="@username"
              enterKeyHint="done"
            />
          </Field>
          {showSameName && (
            <div
              className="shelterOnboardPanel"
              role="region"
              aria-labelledby="shelter-same-name"
            >
              <h2 id="shelter-same-name" tabIndex={-1} ref={sameNameHeading}>
                Is this your page?
              </h2>
              <p>
                The directory already lists{" "}
                {sameName.length === 1 ? "a page" : "pages"} with this name.
                Claim yours instead of registering it twice.
              </p>
              <ListingResults listings={sameName} />
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirmedDifferent(true);
                  setStatus(
                    "Thanks. Choose Send registration to register a separate organization.",
                  );
                  setStatusIsError(false);
                }}
              >
                Mine is a different organization
              </Button>
            </div>
          )}
          <div className="shelterOnboardActions">
            <Button type="submit" block aria-disabled={saving}>
              {saving ? "Sending…" : "Send registration"}
            </Button>
            <FormStatus message={status} isError={statusIsError} />
          </div>
        </form>
      </section>
    );

  return (
    <section className="section shell narrow shelterOnboard">
      <PageHeader
        before={back}
        titleId={titleId}
        title="Find your shelter or rescue"
        lead="Many shelters and rescues already have a page here, made from what they publish. Claim yours to manage it, or register if it isn't listed."
      />
      {memberships.length > 0 && (
        <div className="shelterOnboardPanel" role="note">
          <p>
            You already manage{" "}
            {memberships.map((org, index) => (
              <span key={org.id}>
                {index > 0 && ", "}
                <Link
                  to={`/business?organization=${encodeURIComponent(org.id)}`}
                >
                  {org.name}
                </Link>
              </span>
            ))}
            . Open it to update its profile.
          </p>
        </div>
      )}
      <ShelterSearch
        query={query}
        onQuery={setQuery}
        onRegister={() => {
          setForm((current) => ({
            ...current,
            name: current.name || query.trim(),
            email: current.email || session?.user.email || "",
          }));
          setStatus("");
          setStep("register");
        }}
      />
    </section>
  );
}

function ShelterSearch({
  query,
  onQuery,
  onRegister,
}: {
  query: string;
  onQuery: (value: string) => void;
  onRegister: () => void;
}) {
  const [matches, setMatches] = useState<ShelterMatch[]>([]);
  const [message, setMessage] = useState("");
  const request = useRef(0);

  useEffect(() => {
    const q = query.trim();
    const id = ++request.current;
    if (q.length < shelterSearchMinLength) {
      setMatches([]);
      setMessage("");
      return;
    }
    setMessage("Searching…");
    const timer = window.setTimeout(() => {
      void searchShelters(q).then((result) => {
        if (id !== request.current) return;
        setMatches(result.matches);
        setMessage(
          result.failed
            ? "Search isn't available right now. You can still register below."
            : result.matches.length === 0
              ? `Nothing named “${q}” is listed yet.`
              : `${result.matches.length} ${result.matches.length === 1 ? "match" : "matches"}${result.more ? " shown. Type more of the name to narrow them" : ""}.`,
        );
      });
    }, searchDelayMs);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <>
      <Field
        label="Shelter or rescue name"
        help="Type part of the name, such as the town or a word from it."
      >
        <input
          type="search"
          value={query}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(event) => onQuery(event.target.value)}
        />
      </Field>
      <p
        className="shelterOnboardHint"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {message}
      </p>
      {matches.length > 0 && <ListingResults listings={matches} />}
      <div className="shelterOnboardPanel">
        <h2>Not listed?</h2>
        <p>
          Register your shelter or rescue. It stays private until our team
          checks it.
        </p>
        <Button onClick={onRegister}>Register a new shelter or rescue</Button>
      </div>
    </>
  );
}

function ListingResults({ listings }: { listings: ShelterMatch[] }) {
  return (
    <ul
      className="shelterOnboardResults"
      aria-label="Listed shelters and rescues"
    >
      {listings.map((listing) => {
        const state = listingState(listing.listing_status);
        const place = shelterPlace(listing.city, listing.state_province);
        return (
          <li key={listing.listing_id} className="shelterOnboardResult">
            <Building2 aria-hidden="true" />
            <div className="shelterOnboardResultText">
              <b>{listing.display_name}</b>
              <span>
                {welfareKindLabel[listing.kind]}
                {place ? ` · ${place}` : ""}
              </span>
              <Badge tone={state.tone}>{state.badge}</Badge>
              <span>{state.next}</span>
            </div>
            {state.claimable ? (
              <Button
                to={directoryListingPath(listing.listing_id, true)}
                variant="secondary"
                size="sm"
                aria-label={`Claim ${listing.display_name}`}
              >
                Claim
              </Button>
            ) : (
              <Button
                to={directoryListingPath(listing.listing_id)}
                variant="ghost"
                size="sm"
                aria-label={`View the page for ${listing.display_name}`}
              >
                View page
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
