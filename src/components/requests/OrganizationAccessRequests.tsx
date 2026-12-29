import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Field } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import "./requests.css";

export type AccessRequestRow = {
  id: string;
  organization_id: string;
  organization_name: string;
  request_type: "membership" | "ownership_claim";
  requester_name: string;
  requester_email: string | null;
  reason: string | null;
  created_at: string;
};

type Role = "member" | "publisher" | "administrator";

const roleText: Record<Role, string> = {
  member: "Staff (can view and redeem codes)",
  publisher: "Publisher (can post offers and events)",
  administrator: "Administrator (can manage the organization)",
};

/** Every membership role, in the words the screens use. */
export const organizationRoleText: Record<string, string> = {
  owner: "Owner",
  ...roleText,
};

export function requestDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Detroit",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

/**
 * Issue 252: pending requests to join an organization. Organization owners and
 * administrators see membership requests for the organizations they manage
 * (hidden when there are none); platform admins also see ownership claims.
 * Every decision goes through decide_organization_access_request, which
 * records who decided and when.
 */
export function OrganizationAccessRequests({
  scope,
}: {
  scope: "manager" | "admin";
}) {
  const [rows, setRows] = useState<AccessRequestRow[]>();
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");

  const load = useCallback(() => {
    if (!supabase) return () => undefined;
    let current = true;
    void supabase
      .rpc("organization_access_request_queue")
      .then(({ data, error }) => {
        if (!current) return;
        if (error) setProblem("Access requests could not be loaded.");
        else setRows((data as AccessRequestRow[]) ?? []);
      });
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => load(), [load]);

  async function decide(
    row: AccessRequestRow,
    decision: "approve" | "decline",
  ) {
    if (!supabase) return;
    if (
      decision === "decline" &&
      !window.confirm(
        `Decline ${row.requester_name}'s request for ${row.organization_name}? They can ask again later.`,
      )
    )
      return;
    setBusy(row.id);
    setProblem("");
    setStatus("");
    const role = roles[row.id] ?? "member";
    const { data, error } = await supabase.rpc(
      "decide_organization_access_request",
      { p_request_id: row.id, p_decision: decision, p_role: role },
    );
    setBusy("");
    if (error) {
      setProblem(error.message || "The decision could not be saved.");
      load();
      return;
    }
    const granted = (data as { membership_role: string | null }[] | null)?.[0]
      ?.membership_role;
    setStatus(
      decision === "approve"
        ? `${row.requester_name} now has ${granted ?? role} access to ${row.organization_name}.`
        : `${row.requester_name}'s request for ${row.organization_name} was declined.`,
    );
    setRows((current) => current?.filter((r) => r.id !== row.id));
  }

  if (scope === "manager" && !rows?.length && !status && !problem) return null;

  return (
    <section
      className="panel requestQueue"
      aria-labelledby={`access-requests-${scope}`}
    >
      <h2 id={`access-requests-${scope}`}>Access requests</h2>
      <p>
        {scope === "admin"
          ? "People asking to join or claim an organization. Ownership claims are decided here only."
          : "People asking to join an organization you manage. Approve only people you know work with you."}
      </p>
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading access requests…</p>}
      {rows && rows.length === 0 && <p>No pending access requests.</p>}
      {rows && rows.length > 0 && (
        <ul className="requestList">
          {rows.map((row) => {
            const claim = row.request_type === "ownership_claim";
            return (
              <li key={row.id} className="requestItem">
                <div className="requestItemHead">
                  <h3>{row.requester_name}</h3>
                  <Badge tone={claim ? "warning" : "info"}>
                    {claim ? "Ownership claim" : "Membership"}
                  </Badge>
                </div>
                <dl className="requestFacts">
                  <div>
                    <dt>Organization</dt>
                    <dd>{row.organization_name}</dd>
                  </div>
                  {row.requester_email && (
                    <div>
                      <dt>Email</dt>
                      <dd>{row.requester_email}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Requested</dt>
                    <dd>{requestDate(row.created_at)}</dd>
                  </div>
                  {row.reason && (
                    <div>
                      <dt>Note</dt>
                      <dd>{row.reason}</dd>
                    </div>
                  )}
                </dl>
                {claim ? (
                  <p className="requestHint">
                    Approving makes them an owner of this organization.
                  </p>
                ) : (
                  <Field label="Access if approved">
                    <select
                      value={roles[row.id] ?? "member"}
                      onChange={(event) =>
                        setRoles((current) => ({
                          ...current,
                          [row.id]: event.target.value as Role,
                        }))
                      }
                    >
                      {(Object.keys(roleText) as Role[]).map((role) => (
                        <option key={role} value={role}>
                          {roleText[role]}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <div className="requestActions">
                  <Button
                    type="button"
                    variant="save"
                    size="sm"
                    disabled={busy === row.id}
                    onClick={() => decide(row, "approve")}
                    aria-label={`Approve ${row.requester_name} for ${row.organization_name}`}
                  >
                    Approve
                  </Button>
                  <Button
                    type="button"
                    variant="cancel"
                    size="sm"
                    disabled={busy === row.id}
                    onClick={() => decide(row, "decline")}
                    aria-label={`Decline ${row.requester_name} for ${row.organization_name}`}
                  >
                    Decline
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
