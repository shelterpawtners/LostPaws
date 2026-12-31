import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Card, PageHeader } from "../../design/ui";
import { adoptionClaimPath } from "../../lib/adopted-out";
import {
  adoptionInvitePath,
  forgetInviteToken,
  inviteTokenFromLink,
  keepInviteToken,
  keptInviteToken,
} from "../../lib/adoption-invite";
import { guardianJoinPath } from "../../lib/sign-in-return";
import { supabase } from "../../lib/supabase";
import "./shelter-adoptions.css";

type Preview = {
  availability: "open" | "expired" | "closed";
  shelter_name: string;
  pet_name: string;
  species: string;
  breed: string | null;
  sex: string | null;
  adoption_date: string;
  link_candidate_pet_ids: string[];
};
type State =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "gone"; title: string; lead: string }
  | { kind: "open"; preview: Preview; candidates: Candidate[] };
type Candidate = { id: string; name: string };

const gone = {
  unknown: {
    title: "This invitation link doesn’t work",
    lead: "Open the newest email from your shelter, or ask them to send it again.",
  },
  expired: {
    title: "This invitation has expired",
    lead: "Ask your shelter to send a new one.",
  },
  closed: {
    title: "This invitation has already been used",
    lead: "If you added your pet, you’ll find them on your dashboard. Otherwise, ask your shelter for a new invitation.",
  },
  conflict: {
    title: "Your shelter needs to check this one",
    lead: "This pet may already be linked to another account, so nothing was added. Contact your shelter.",
  },
  review: {
    title: "We need to check this one",
    lead: "You’re signed in with a different account than your shelter expected, so nothing was added yet. Contact your shelter, or write to adoptions@shelterpawtners.com. Once it’s approved, open the same link again.",
  },
  declined: {
    title: "Thanks for letting us know",
    lead: "Nothing was added to your account, and your shelter will see that this wasn’t your pet.",
  },
} as const;

/** Who accepted needs a look; the pet itself is fine. */
const reviewReasons = new Set([
  "email_mismatch",
  "shelter_member",
  "recorder_is_invitee",
]);

/** The adopter opens the link in the shelter's invitation email. */
export function AdoptionInviteAccept({
  signedIn,
  email,
}: {
  signedIn: boolean;
  email: string | null;
}) {
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const [token] = useState(
    () => inviteTokenFromLink(hash) ?? keptInviteToken(),
  );
  const [state, setState] = useState<State>({ kind: "loading" });
  const [linkPetId, setLinkPetId] = useState("");
  const [declining, setDeclining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLDivElement>(null);

  // Keep the token for sign-up, and take it out of the address bar.
  useEffect(() => {
    if (!token) return;
    keepInviteToken(token);
    if (hash) navigate(pathname, { replace: true });
  }, [token, hash, pathname, navigate]);

  function end(reason: keyof typeof gone) {
    forgetInviteToken();
    setState({ kind: "gone", ...gone[reason] });
    heading.current?.focus();
  }

  const read = useCallback(async () => {
    if (!supabase || !token || !signedIn) return;
    setState({ kind: "loading" });
    const { data, error } = await supabase.rpc("preview_adoption_activation", {
      p_token: token,
    });
    if (error) return setState({ kind: "failed" });
    const preview = (data?.[0] ?? null) as Preview | null;
    if (!preview) return end("unknown");
    if (preview.availability !== "open") return end(preview.availability);
    const ids = preview.link_candidate_pet_ids ?? [];
    let candidates: Candidate[] = [];
    if (ids.length) {
      const pets = await supabase.from("pets").select("id,name").in("id", ids);
      if (pets.error) return setState({ kind: "failed" });
      candidates = (pets.data ?? []) as Candidate[];
    }
    setLinkPetId(candidates[0]?.id ?? "");
    setState({ kind: "open", preview, candidates });
  }, [token, signedIn]);

  useEffect(() => {
    void read();
  }, [read]);

  async function accept() {
    if (!supabase || !token || busy) return;
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("accept_adoption_activation", {
      p_token: token,
      ...(linkPetId ? { p_link_existing_pet_id: linkPetId } : {}),
    });
    setBusy(false);
    const row = data?.[0] as
      | {
          result: string;
          pet_id: string | null;
          conflict_reason: string | null;
        }
      | undefined;
    if (error?.hint === "paperwork_needed")
      return setError(
        "The shelter still has to add the adoption paperwork. Ask them, then open this invitation again.",
      );
    if (error || !row)
      return setError("That didn’t work. Check your connection and try again.");
    if (
      (row.result === "accepted" || row.result === "already_accepted") &&
      row.pet_id
    ) {
      forgetInviteToken();
      return navigate(`/pets/${row.pet_id}/book`, {
        replace: true,
        state: { adoptionConfirmed: true },
      });
    }
    if (row.result === "conflict")
      return end(
        reviewReasons.has(row.conflict_reason ?? "") ? "review" : "conflict",
      );
    end(row.result === "expired" ? "expired" : "closed");
  }

  async function decline() {
    if (!supabase || !token || busy) return;
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("decline_adoption_activation", {
      p_token: token,
    });
    setBusy(false);
    if (error)
      return setError("That didn’t work. Check your connection and try again.");
    end(data?.[0]?.result === "declined" ? "declined" : "closed");
  }

  function view() {
    if (!token)
      return (
        <>
          <PageHeader
            title="Open your shelter’s invitation"
            lead="Use the link in the email from your shelter. Have a sign-up code instead?"
          />
          <div className="adoptionForm__actions">
            <Button to={adoptionClaimPath}>Enter a sign-up code</Button>
          </div>
        </>
      );
    if (!signedIn)
      return (
        <>
          <PageHeader
            title="Your shelter invited you"
            lead="Join free or sign in to see your pet and add their ShelterCARD to your account. Your invitation stays with you."
          />
          <div className="adoptionForm__actions">
            <Button to={guardianJoinPath(adoptionInvitePath)}>Join free</Button>
            <Button
              variant="secondary"
              to={`/login?next=${encodeURIComponent(adoptionInvitePath)}`}
            >
              Sign in
            </Button>
          </div>
        </>
      );
    if (state.kind === "loading")
      return <p role="status">Checking your invitation…</p>;
    if (state.kind === "failed")
      return (
        <>
          <PageHeader
            title="We couldn’t check your invitation"
            lead="Check your connection and try again."
          />
          <div className="adoptionForm__actions">
            <Button onClick={() => void read()}>Try again</Button>
          </div>
        </>
      );
    if (state.kind === "gone")
      return (
        <>
          <PageHeader title={state.title} lead={state.lead} />
          <div className="adoptionForm__actions">
            <Button to="/dashboard">Go to your dashboard</Button>
          </div>
        </>
      );
    const { preview, candidates } = state;
    const facts = [preview.species, preview.breed, preview.sex]
      .filter((fact) => fact && fact !== "unknown")
      .join(" · ");
    return (
      <>
        <PageHeader
          title={`Is ${preview.pet_name} your pet?`}
          lead={`${preview.shelter_name} recorded this adoption and invited you. Accepting gives you ${preview.pet_name}’s personalized ShelterCARD.`}
        />
        <Card
          as="section"
          aria-labelledby="invite-pet-title"
          className="adoptionClaim__pet"
        >
          <h2 id="invite-pet-title">{preview.pet_name}</h2>
          <p>{facts}</p>
          <p>
            Adopted from {preview.shelter_name} on{" "}
            {new Date(`${preview.adoption_date}T12:00:00`).toLocaleDateString()}
          </p>
          {candidates.length > 0 && (
            <fieldset disabled={busy} className="adoptionInvite__choices">
              <legend>You already have a pet with the same microchip</legend>
              {[...candidates, { id: "", name: "" }].map((pet) => (
                <label key={pet.id}>
                  <input
                    type="radio"
                    name="link-pet"
                    checked={linkPetId === pet.id}
                    onChange={() => setLinkPetId(pet.id)}
                  />
                  {pet.id
                    ? `Add this adoption to ${pet.name}`
                    : "Keep them as separate pets"}
                </label>
              ))}
            </fieldset>
          )}
          <p>
            [Placeholder, not approved: attorney wording on what the shelter
            shared and what accepting means.]
          </p>
          {email && <p>You’re signed in as {email}.</p>}
          {error && (
            <p role="alert" className="shelterAdoptions__error">
              {error}
            </p>
          )}
          {declining ? (
            <div role="group" aria-labelledby="invite-decline-title">
              <h3 id="invite-decline-title">Decline this invitation?</h3>
              <p>
                The link stops working, and your shelter will see that you
                declined.
              </p>
              <div className="adoptionForm__actions">
                <Button onClick={() => void decline()} disabled={busy}>
                  Yes, this isn’t my pet
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setDeclining(false)}
                  disabled={busy}
                >
                  Go back
                </Button>
              </div>
            </div>
          ) : (
            <div className="adoptionForm__actions">
              <Button onClick={() => void accept()} disabled={busy}>
                {busy ? "Adding…" : `Yes, add ${preview.pet_name}`}
              </Button>
              <Button
                variant="secondary"
                onClick={() => setDeclining(true)}
                disabled={busy}
              >
                This isn’t my pet
              </Button>
            </div>
          )}
        </Card>
      </>
    );
  }

  return (
    <div className="adoptionClaim" ref={heading} tabIndex={-1}>
      {view()}
    </div>
  );
}
