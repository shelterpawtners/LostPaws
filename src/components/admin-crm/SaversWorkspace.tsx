import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button } from "../../design/ui";
import { passwordRecoveryRedirectUrl } from "../../lib/auth-recovery";
import { botCheckMessage, useBotCheck } from "../../lib/bot-check";
import { supabase } from "../../lib/supabase";
import { requestDate } from "../requests/OrganizationAccessRequests";
import "../requests/requests.css";
import {
  Facts,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Column,
  type SavedView,
} from "../workspace";
import "./admin-crm.css";
import { loadAll } from "./load-all";
import { MemberCases } from "./support/MemberCases";
import { TransactionList } from "./transactions";

/** One row of platform_members. */
type Saver = {
  member_id: string;
  full_name: string | null;
  email: string | null;
  email_confirmed: boolean;
  joined_at: string;
  last_sign_in_at: string | null;
  is_admin: boolean;
  organization_names: string[];
  pet_count: number;
  sheltercard_count: number;
  claimed_count: number;
  redeemed_count: number;
};

/** One row of platform_member_pets. */
type SaverPet = {
  pet_id: string;
  pet_name: string | null;
  species: string | null;
  breed: string | null;
  relationship: string;
  guardian_since: string;
  life_status: string;
  certificate_code: string | null;
  shelter_name: string | null;
  card_issued_at: string | null;
};

const saverName = (row: Saver) => row.full_name ?? row.email ?? "Unnamed";
const badge = (row: Saver) =>
  row.sheltercard_count > 0 ? (
    <Badge tone="success">ShelterCARD</Badge>
  ) : row.email_confirmed ? (
    <Badge tone="neutral">No ShelterCARD</Badge>
  ) : (
    <Badge tone="warning">Email not confirmed</Badge>
  );
const words = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ");

const columns: Column<Saver>[] = [
  { id: "name", label: "Name", value: saverName },
  { id: "email", label: "Email", value: (r) => r.email ?? "" },
  { id: "pets", label: "Pets", value: (r) => r.pet_count },
  { id: "cards", label: "ShelterCARDs", value: (r) => r.sheltercard_count },
  { id: "claimed", label: "Claimed", value: (r) => r.claimed_count },
  { id: "redeemed", label: "Redeemed", value: (r) => r.redeemed_count },
  {
    id: "joined",
    label: "Joined",
    value: (r) => r.joined_at.slice(0, 10),
    render: (r) => requestDate(r.joined_at),
  },
  {
    id: "seen",
    label: "Last sign-in",
    value: (r) => r.last_sign_in_at?.slice(0, 10) ?? "",
    render: (r) => r.last_sign_in_at && requestDate(r.last_sign_in_at),
    optional: true,
  },
  {
    id: "organizations",
    label: "Organizations",
    value: (r) => r.organization_names.join(", "),
    optional: true,
  },
];

const views: SavedView<Saver>[] = [
  { id: "all", label: "All", match: () => true },
  {
    id: "card",
    label: "With a ShelterCARD",
    match: (r) => r.sheltercard_count > 0,
  },
  { id: "nopet", label: "No pets", match: (r) => r.pet_count === 0 },
  {
    id: "unconfirmed",
    label: "Email not confirmed",
    match: (r) => !r.email_confirmed,
  },
];

const facts = (row: Saver) => (
  <Facts
    items={[
      ["Email", row.email],
      ["Email confirmed", row.email_confirmed ? "Yes" : "No"],
      ["Joined", requestDate(row.joined_at)],
      ["Last sign-in", row.last_sign_in_at && requestDate(row.last_sign_in_at)],
      ["Administrator", row.is_admin ? "Yes" : null],
      ["Organizations", row.organization_names.join(", ") || null],
      ["Pets", row.pet_count],
      ["ShelterCARDs", row.sheltercard_count],
      ["Offers claimed", row.claimed_count],
      ["Offers redeemed", row.redeemed_count],
    ]}
  />
);

/** Asks first, because it sends the member a real email. */
function PasswordReset({
  row,
  onDone,
}: {
  row: Saver;
  onDone: (message: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const { botCheckRef, getBotToken } = useBotCheck("admin-reset");
  const email = row.email;
  if (!email) return null;
  async function send(to: string) {
    setBusy(true);
    setProblem("");
    const captchaToken = await getBotToken();
    const { error } = await supabase!.auth.resetPasswordForEmail(to, {
      captchaToken,
      redirectTo: passwordRecoveryRedirectUrl(
        location.origin,
        import.meta.env.BASE_URL,
      ),
    });
    setBusy(false);
    if (error)
      return setProblem(
        botCheckMessage(error) ?? "The email could not be sent.",
      );
    setAsking(false);
    onDone("Password reset email requested.");
  }
  return (
    <div className="reasonedForm">
      {asking && <p>Send a password reset email to {email}?</p>}
      {problem && <p role="alert">{problem}</p>}
      <div ref={botCheckRef} />
      <div className="reasonedActions">
        <Button
          type="button"
          size="sm"
          variant={asking ? "save" : "secondary"}
          disabled={busy}
          aria-label={`${asking ? "Send email" : "Reset password"}: ${saverName(row)}`}
          onClick={() => (asking ? void send(email) : setAsking(true))}
        >
          {busy ? "Sending…" : asking ? "Send email" : "Reset password"}
        </Button>
        {asking && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => setAsking(false)}
          >
            Go back
          </Button>
        )}
      </div>
    </div>
  );
}

export function SaverPets({ memberId }: { memberId: string }) {
  const [rows, setRows] = useState<SaverPet[]>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    void supabase!
      .rpc("platform_member_pets", { p_member_id: memberId })
      .then(({ data, error }) => {
        if (error) setProblem("Pets could not be loaded.");
        else setRows((data ?? []) as SaverPet[]);
      });
  }, [memberId]);
  return (
    <div className="requestGroup">
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading pets…</p>}
      {rows?.length === 0 && <p>No pets yet.</p>}
      <ul className="requestPeople" aria-label="Pets and ShelterCARDs">
        {rows?.map((pet) => (
          <li key={pet.pet_id}>
            <p>
              <Link to={`?page=pets&record=${pet.pet_id}`}>
                {pet.pet_name || "Unnamed pet"}
              </Link>{" "}
              {pet.certificate_code ? (
                <Badge tone="success">ShelterCARD</Badge>
              ) : (
                <Badge tone="neutral">No ShelterCARD</Badge>
              )}
            </p>
            <p>
              {[
                pet.species && words(pet.species),
                pet.breed,
                words(pet.relationship),
                `Since ${requestDate(pet.guardian_since)}`,
                pet.life_status === "deceased" && "Deceased",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {pet.certificate_code && (
              <p>
                {[
                  `Card ${pet.certificate_code}`,
                  pet.shelter_name,
                  pet.card_issued_at &&
                    `Issued ${requestDate(pet.card_issued_at)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Issue 607: the people with accounts, their pets, cards and claims. */
export function SaversWorkspace() {
  const [rows, setRows] = useState<Saver[]>();
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();

  const load = useCallback(async () => {
    try {
      setRows(await loadAll<Saver>("platform_members"));
      setProblem("");
    } catch {
      setProblem("Shelter Savers could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const actions = (row: Saver) => (
    <PasswordReset key={row.member_id} row={row} onDone={setMessage} />
  );
  const record = rows?.find((r) => r.member_id === recordId);

  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <RecordPage
            key={record.member_id}
            title={saverName(record)}
            badge={badge(record)}
            backLabel="Back to Shelter Savers"
            onBack={() => setRecordId(null)}
            status={message}
            actions={actions(record)}
            details={facts(record)}
            tabs={[
              {
                id: "pets",
                label: "Pets and cards",
                panel: (
                  <SaverPets
                    key={record.member_id}
                    memberId={record.member_id}
                  />
                ),
              },
              {
                id: "claims",
                label: "Claims",
                panel: (
                  <TransactionList
                    key={record.member_id}
                    p_member_id={record.member_id}
                  />
                ),
              },
              {
                id: "support",
                label: "Support",
                panel: (
                  <MemberCases
                    key={record.member_id}
                    memberId={record.member_id}
                    memberName={saverName(record)}
                  />
                ),
              },
            ]}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Shelter Savers</h1>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading Shelter Savers…</p>}
      {rows && (
        <RecordList
          label="Shelter Savers"
          csvName="shelter-savers"
          rows={rows}
          rowId={(r) => r.member_id}
          columns={columns}
          views={views}
          initialSort={{ column: "joined", direction: "descending" }}
          emptyText="No accounts yet."
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectedId(id);
            setMessage("");
          }}
          onOpen={(id) => {
            setMessage("");
            setRecordId(id);
          }}
          panelStatus={message}
          panel={(row) => (
            <>
              {badge(row)}
              {actions(row)}
              {facts(row)}
            </>
          )}
        />
      )}
    </RecordWorkspace>
  );
}
