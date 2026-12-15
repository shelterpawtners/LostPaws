import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { invitationPath } from "../../lib/guardianship-invitation-link";
import { formatTime, lifecycleRpc } from "../../lib/passport-lifecycle";
import { FormStatus } from "../FormStatus";
import { ActionFeedback, useLifecycleAction } from "./LifecycleForms";
import { invitationLabels } from "./PassportGuardianship";
import { useLifecycleRead } from "./useLifecycleRead";
import "./passport-lifecycle.css";

type Outcome = { message: string; petId?: string };
const unavailable = {
  message:
    "This invitation is unavailable. Ask the primary Guardian for a new link.",
};

export function GuardianshipInvitation({
  token,
  signedIn,
  loading,
}: {
  token: string | undefined;
  signedIn: boolean;
  loading: boolean;
}) {
  return (
    <section className="section shell narrow">
      <div className="panel lifecycleStack">
        <h1>Guardianship invitation</h1>
        {!token ? (
          <FormStatus message={unavailable.message} />
        ) : loading ? (
          <FormStatus message="Loading your account…" />
        ) : signedIn ? (
          <InvitationResponse key={token} token={token} />
        ) : (
          <>
            <p>
              Sign in to preview this invitation and choose whether to accept
              it.
            </p>
            <Link
              className="btn"
              to={`/login?next=${encodeURIComponent(invitationPath)}#invite=${token}`}
            >
              Sign in to see invitation
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

function InvitationResponse({ token }: { token: string }) {
  const read = useCallback(async () => {
    const [invite] = await lifecycleRpc("guardianship_invitation_by_token", {
      p_token: token,
    });
    return invite ?? null;
  }, [token]);
  const { data, loading, failed, reload } = useLifecycleRead(read);
  const action = useLifecycleAction(
    "Sign in again to respond to this invitation.",
  );
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (outcome) result.current?.focus();
  }, [outcome]);

  function respond(decision: "accept" | "decline") {
    void action.run(async () => {
      if (decision === "decline") {
        const reply = await lifecycleRpc("decline_guardianship_invitation", {
          p_token: token,
        });
        setOutcome(
          reply === "declined"
            ? { message: "Invitation declined." }
            : unavailable,
        );
        return;
      }
      const [reply] = await lifecycleRpc("accept_guardianship_invitation", {
        p_token: token,
      });
      if (!reply?.pet_id || reply.result === "unavailable") {
        setOutcome(unavailable);
        return;
      }
      setOutcome({
        message:
          reply.result === "already_guardian"
            ? "You already have access to this pet profile."
            : "Invitation accepted.",
        petId: reply.pet_id,
      });
    }, data?.invitation_kind === "primary_transfer");
  }

  if (outcome)
    return (
      <>
        <h2 ref={result} tabIndex={-1}>
          {outcome.message}
        </h2>
        {outcome.petId && (
          <Link
            className="btn"
            to={`/pets/${encodeURIComponent(outcome.petId)}`}
          >
            Open pet profile
          </Link>
        )}
      </>
    );
  if (loading) return <FormStatus message="Loading invitation…" />;
  if (failed)
    return (
      <>
        <FormStatus
          message="The invitation could not be checked. Try again."
          isError
        />
        <button className="btn quiet" type="button" onClick={reload}>
          Reload invitation
        </button>
      </>
    );
  if (!data) return <FormStatus message={unavailable.message} />;

  return (
    <>
      <h2>{data.pet_name}</h2>
      <p>
        {invitationLabels[data.invitation_kind]} · {data.pet_species}
      </p>
      <p>
        Expires{" "}
        <time dateTime={data.expires_at}>{formatTime(data.expires_at)}</time>.
      </p>
      <p>
        {data.invitation_kind === "primary_transfer"
          ? "If you accept, you will become the primary Guardian and the current primary Guardian will lose access."
          : "If you accept, you will be able to view this pet’s profile as a co-Guardian."}
      </p>
      <div className="lifecycleActions">
        <button
          className="btn"
          type="button"
          disabled={action.pending}
          onClick={() => respond("accept")}
        >
          Accept invitation
        </button>
        <button
          className="btn quiet"
          type="button"
          disabled={action.pending}
          onClick={() => respond("decline")}
        >
          Decline invitation
        </button>
      </div>
      <ActionFeedback action={action} reload={reload} />
    </>
  );
}
