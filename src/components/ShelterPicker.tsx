import { useEffect, useId, useRef, useState } from "react";
import { Building2 } from "lucide-react";
import { Field } from "../design/ui";
import { welfareKindLabel } from "../lib/directory-listings";
import {
  filledSummary,
  loadShelterContact,
  searchShelters,
  shelterMatchLabel,
  shelterPlace,
  shelterSearchMinLength,
  type ShelterContact,
  type ShelterMatch,
} from "../lib/shelter-lookup";
import "./guardian-forms.css";

/** How long typing pauses before a search runs. */
export const shelterSearchDelayMs = 300;

/** Search the shelters and rescues the site already lists and hand the one a
 * person picks to the form, so its public contact details need no typing.
 * The form's own fields stay editable and stay the fallback: nothing here is
 * required, and a failed or empty search says so and leaves typing open. */
export function ShelterPicker({
  label = "Find your shelter or rescue",
  onPick,
  describeFill = true,
}: {
  label?: string;
  onPick: (contact: ShelterContact) => void;
  /** Say which details the listing filled. Off when the form fills only the
   * name. */
  describeFill?: boolean;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<ShelterMatch[]>([]);
  const [more, setMore] = useState(false);
  const [message, setMessage] = useState("");
  const [picking, setPicking] = useState(false);
  const picked = useRef<string | null>(null);
  const request = useRef(0);

  useEffect(() => {
    const q = query.trim();
    const id = ++request.current;
    if (q.length < shelterSearchMinLength || q === picked.current) {
      setMatches([]);
      setMore(false);
      if (q !== picked.current) setMessage("");
      return;
    }
    setMessage("Searching…");
    const timer = window.setTimeout(() => {
      void searchShelters(q).then((result) => {
        if (id !== request.current) return;
        setMatches(result.matches);
        setMore(result.more);
        setMessage(
          result.failed
            ? "Search isn't available right now. Type the shelter's details below."
            : result.matches.length === 0
              ? `No shelter or rescue named “${q}” is listed yet. Type its details below.`
              : `${result.matches.length} ${result.matches.length === 1 ? "match" : "matches"}${result.more ? " shown" : ""}. Pick yours to fill in its details.`,
        );
      });
    }, shelterSearchDelayMs);
    return () => window.clearTimeout(timer);
  }, [query]);

  async function pick(match: ShelterMatch) {
    if (picking) return;
    setPicking(true);
    request.current++;
    const contact = await loadShelterContact(match);
    picked.current = contact.name;
    setQuery(contact.name);
    setMatches([]);
    setMore(false);
    setPicking(false);
    onPick(contact);
    setMessage(
      describeFill
        ? filledSummary(contact)
        : `Using ${contact.name}. Change the name below if it's different on your papers.`,
    );
  }

  return (
    <div className="gfShelterSearch">
      <Field
        label={label}
        help="Type part of the name. Picking a listed shelter fills in its details, or you can skip this and type them below."
      >
        <input
          type="search"
          value={query}
          autoComplete="off"
          enterKeyHint="search"
          aria-controls={matches.length ? listId : undefined}
          onChange={(event) => {
            picked.current = null;
            setQuery(event.target.value);
          }}
          onKeyDown={(event) => {
            // Enter in the search box must not send the surrounding form.
            if (event.key === "Enter") event.preventDefault();
          }}
        />
      </Field>
      <p
        className="gfHint gfShelterStatus"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {picking ? "Getting the shelter's details…" : message}
      </p>
      {matches.length > 0 && (
        <ul
          id={listId}
          className="gfShelterMatches"
          aria-label="Matching shelters and rescues"
        >
          {matches.map((match) => {
            const place = shelterPlace(match.city, match.state_province);
            return (
              <li key={match.listing_id}>
                <button
                  type="button"
                  className="gfShelterMatch"
                  aria-label={`Use ${shelterMatchLabel(match)}`}
                  disabled={picking}
                  onClick={() => void pick(match)}
                >
                  <Building2 aria-hidden="true" />
                  <span>
                    <span className="gfShelterMatchName">
                      {match.display_name}
                    </span>
                    <span className="gfShelterMatchMeta">
                      {welfareKindLabel[match.kind]}
                      {place ? ` · ${place}` : ""}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {more && matches.length > 0 && (
        <p className="gfHint">Type more of the name to narrow the list.</p>
      )}
    </div>
  );
}
