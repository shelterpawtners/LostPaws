import { Button, Field } from "../../design/ui";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invitationReturn } from "../../lib/guardianship-invitation-link";
import {
  copyReview,
  formatTime,
  lifecycleRpc,
  type CreatedInvitation,
  type InvitationKind,
  type PassportLifecycle,
} from "../../lib/passport-lifecycle";
import {
  ActionFeedback,
  ConfirmAction,
  useLifecycleAction,
} from "./LifecycleForms";

export const invitationLabels: Record<InvitationKind, string> = {
  co_guardian: "Co-Guardian invitation",
  primary_transfer: "Transfer invitation",
};

export function PassportGuardianship({
  petId,
  data,
  reload,
  refreshing,
}: {
  petId: string;
  data: PassportLifecycle;
  reload: () => void;
  refreshing: boolean;
}) {
  const navigate = useNavigate();
  const action = useLifecycleAction(
    "You do not have permission to change this guardianship.",
  );
  const [shared, setShared] = useState<
    (CreatedInvitation & { kind: InvitationKind }) | null
  >(null);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const primary = data.guardian.relationship === "primary";
  const active = data.pet.record_status === "active";
  const url =
    primary && shared
      ? new URL(
          invitationReturn(shared.invitation_token),
          window.location.origin,
        ).href
      : "";

  function create(kind: InvitationKind) {
    void action.run(async () => {
      const [result] = await lifecycleRpc("create_guardianship_invitation", {
        p_pet_id: petId,
        p_invitation_kind: kind,
      });
      if (!result) throw new Error("Missing invitation");
      setShared({ ...result, kind });
      reload();
      return "Invitation link created.";
    }, kind === "primary_transfer");
  }

  function end(id: string, self: boolean) {
    void action.run(async () => {
      await lifecycleRpc("end_guardianship", { p_guardianship_id: id });
      if (self) {
        navigate("/dashboard#guardian-pets", {
          replace: true,
          state: { leftGuardianship: true },
        });
        return;
      }
      heading.current?.focus();
      reload();
      return "Co-Guardian removed.";
    });
  }

  return (
    <section
      className="panel lifecycleStack"
      aria-labelledby="passport-guardianship"
    >
      <h2 id="passport-guardianship" tabIndex={-1} ref={heading}>
        Guardianship
      </h2>
      <p>
        {primary ? "You are the primary Guardian." : "You are a co-Guardian."}
      </p>
      {primary ? (
        <>
          {active ? (
            <div className="lifecycleStack">
              <Button
                variant="primary"
                type="button"
                disabled={action.pending || refreshing}
                onClick={() => create("co_guardian")}
              >
                Invite a co-Guardian
              </Button>
              {data.pet.life_status === "living" ? (
                <ConfirmAction
                  label="Transfer primary guardianship"
                  confirm="Create transfer link"
                  pending={action.pending || refreshing}
                  onConfirm={() => create("primary_transfer")}
                >
                  When the recipient accepts, they become the primary Guardian
                  and your access ends.
                  {data.invitations.some(
                    (invite) => invite.invitation_kind === "primary_transfer",
                  ) && " Creating a new transfer link replaces the open one."}
                </ConfirmAction>
              ) : (
                <p>
                  {copyReview(
                    "A transfer is unavailable while this pet is recorded as deceased.",
                  )}
                </p>
              )}
            </div>
          ) : (
            <p>Invitations are unavailable for this inactive pet record.</p>
          )}
          {url && shared && (
            <div className="lifecycleInset gfFields">
              <Field label={invitationLabels[shared.kind] + " link"}>
                <input ref={input} readOnly value={url} />
              </Field>
              <p>
                Share this private link with the intended recipient. It is shown
                here when created.
              </p>
              <p>
                Expires{" "}
                <time dateTime={shared.expires_at}>
                  {formatTime(shared.expires_at)}
                </time>
                .
              </p>
              <Button
                variant="secondary"
                type="button"
                disabled={action.pending || refreshing}
                onClick={() => {
                  void action.run(async () => {
                    try {
                      await navigator.clipboard.writeText(url);
                      return "Invitation link copied.";
                    } catch {
                      input.current?.focus();
                      input.current?.select();
                      return "Use your device’s copy command to copy the selected link.";
                    }
                  });
                }}
              >
                Copy invitation link
              </Button>
            </div>
          )}
          <h3>Open invitations</h3>
          {data.invitations.length === 0 ? (
            <p>No open invitations.</p>
          ) : (
            <ul className="lifecycleList">
              {data.invitations.map((invite) => (
                <li key={invite.id} className="lifecycleInset lifecycleStack">
                  <strong id={"invite-" + invite.id}>
                    {invitationLabels[invite.invitation_kind]}
                  </strong>
                  <p>
                    Created{" "}
                    <time dateTime={invite.created_at}>
                      {formatTime(invite.created_at)}
                    </time>
                  </p>
                  <p>
                    Expires{" "}
                    <time dateTime={invite.expires_at}>
                      {formatTime(invite.expires_at)}
                    </time>
                  </p>
                  <ConfirmAction
                    label="Revoke invitation"
                    contextId={"invite-" + invite.id}
                    confirm="Confirm revoke"
                    pending={action.pending || refreshing}
                    onConfirm={() => {
                      void action.run(async () => {
                        const [result] = await lifecycleRpc(
                          "revoke_guardianship_invitation",
                          {
                            p_invitation_id: invite.id,
                          },
                        );
                        setShared((current) =>
                          current?.invitation_id === invite.id ? null : current,
                        );
                        heading.current?.focus();
                        reload();
                        return result?.invitation_status === "revoked"
                          ? "Invitation revoked."
                          : "This invitation is already closed.";
                      });
                    }}
                  >
                    The recipient will lose the ability to use this link.
                  </ConfirmAction>
                </li>
              ))}
            </ul>
          )}
          <h3>Co-Guardians</h3>
          {data.coGuardians.length === 0 ? (
            <p>No active co-Guardians.</p>
          ) : (
            <ul className="lifecycleList">
              {data.coGuardians.map((guardian) => (
                <li key={guardian.id} className="lifecycleInset lifecycleStack">
                  <strong id={"guardian-" + guardian.id}>
                    Co-Guardian · account reference{" "}
                    {guardian.guardian_id.slice(-8)}
                  </strong>
                  <p>
                    Joined{" "}
                    <time dateTime={guardian.started_at}>
                      {formatTime(guardian.started_at)}
                    </time>
                  </p>
                  <ConfirmAction
                    label="Remove co-Guardian"
                    contextId={"guardian-" + guardian.id}
                    confirm="Confirm removal"
                    pending={action.pending || refreshing}
                    onConfirm={() => end(guardian.id, false)}
                  >
                    This co-Guardian will lose access to this pet profile.
                  </ConfirmAction>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        data.guardian.relationship === "co_guardian" && (
          <ConfirmAction
            label="Leave as co-Guardian"
            confirm="Confirm leave"
            pending={action.pending || refreshing}
            onConfirm={() => end(data.guardian.id, true)}
          >
            You will lose access to this pet profile.
          </ConfirmAction>
        )
      )}
      <ActionFeedback action={action} reload={reload} />
    </section>
  );
}
