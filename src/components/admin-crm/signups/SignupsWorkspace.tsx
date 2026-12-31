import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge } from "../../../design/ui";
import { supabase } from "../../../lib/supabase";
import { requestDate } from "../../requests/OrganizationAccessRequests";
import "../../requests/requests.css";
import {
  Facts,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Column,
  type SavedView,
} from "../../workspace";
import "../admin-crm.css";
import { loadAll } from "../load-all";
import { SaverPets } from "../SaversWorkspace";
import { TransactionList } from "../transactions";
import {
  ARRIVED_LABEL,
  MEASURE_LABEL,
  MEASURES,
  measureTotal,
  reasonsText,
  type Days,
  type Measure,
  type Signup,
  type SignupTotal,
} from "./signups";
import "./signups.css";

const WINDOWS: { days: Days; label: string }[] = [
  { days: 1, label: "Today" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
];

const signupName = (row: Signup) => row.full_name ?? row.email ?? "Unnamed";
const arrived = (row: Signup) =>
  ARRIVED_LABEL[row.arrived_as] ?? row.arrived_as;
const profile = (row: Signup) =>
  row.profile_completed
    ? "Complete"
    : `Missing ${row.profile_missing
        .map((m) => (m === "location" ? "city or ZIP" : m))
        .join(" and ")}`;
const place = (row: Signup) =>
  [row.city, row.postal_code].filter(Boolean).join(" ");
const badge = (row: Signup) =>
  row.review_reasons.length > 0 ? (
    <Badge tone="warning">Needs a look</Badge>
  ) : null;

const columns: Column<Signup>[] = [
  { id: "name", label: "Name", value: signupName },
  { id: "email", label: "Email", value: (r) => r.email ?? "" },
  {
    id: "joined",
    label: "Joined",
    value: (r) => r.joined_at,
    render: (r) => requestDate(r.joined_at),
  },
  { id: "arrived", label: "How they arrived", value: arrived },
  {
    id: "confirmed",
    label: "Email confirmed",
    value: (r) => (r.email_confirmed ? "Yes" : "No"),
  },
  { id: "profile", label: "Profile", value: profile },
  { id: "pets", label: "Pets", value: (r) => r.pet_count },
  { id: "opened", label: "Offers opened", value: (r) => r.opened_count },
  { id: "claimed", label: "Offers claimed", value: (r) => r.claimed_count },
  {
    id: "active",
    label: "Last active",
    value: (r) => r.last_active_at ?? "",
    render: (r) => r.last_active_at && requestDate(r.last_active_at),
  },
  { id: "why", label: "Why look", value: reasonsText },
  { id: "place", label: "City or ZIP", value: place, optional: true },
];

const views: SavedView<Signup>[] = [
  { id: "all", label: "All", match: () => true },
  {
    id: "look",
    label: "Needs a look",
    match: (r) => r.review_reasons.length > 0,
  },
];

const facts = (row: Signup) => (
  <Facts
    items={[
      ["Email", row.email],
      ["Joined", requestDate(row.joined_at)],
      ["How they arrived", arrived(row)],
      ["Signed up with", row.sign_up_method],
      ["Email confirmed", row.email_confirmed ? "Yes" : "No"],
      ["Profile", profile(row)],
      ["City or ZIP", place(row) || null],
      ["Pets", row.pet_count],
      ["Offers opened", row.opened_count],
      ["Offers claimed", row.claimed_count],
      ["Last active", row.last_active_at && requestDate(row.last_active_at)],
      ["Why look", reasonsText(row) || null],
    ]}
  />
);

/** The members behind one total. Remounted when the choice changes. */
function SignupList({
  days,
  measure,
}: {
  days: Days | null;
  measure: Measure;
}) {
  const [rows, setRows] = useState<Signup[]>();
  const [problem, setProblem] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();

  useEffect(() => {
    let current = true;
    loadAll<Signup>("platform_signups", {
      p_days: days,
      p_measure: measure,
    }).then(
      (all) => current && setRows(all),
      () => current && setProblem("Sign-ups could not be loaded."),
    );
    return () => {
      current = false;
    };
  }, [days, measure]);

  const record = rows?.find((r) => r.member_id === recordId);
  if (problem) return <p role="alert">{problem}</p>;
  if (!rows) return <p role="status">Loading sign-ups…</p>;
  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <RecordPage
            key={record.member_id}
            title={signupName(record)}
            badge={badge(record)}
            backLabel="Back to sign-ups"
            onBack={() => setRecordId(null)}
            details={facts(record)}
            tabs={[
              {
                id: "pets",
                label: "Pets and cards",
                panel: <SaverPets memberId={record.member_id} />,
              },
              {
                id: "claims",
                label: "Claims",
                // Same pass-through as the Shelter Savers record.
                panel: (
                  <TransactionList
                    {...({ p_member_id: record.member_id } as object)}
                  />
                ),
              },
            ]}
          />
        )
      }
    >
      <RecordList
        label="Sign-ups"
        csvName="sign-ups"
        rows={rows}
        rowId={(r) => r.member_id}
        columns={columns}
        views={views}
        initialSort={{ column: "joined", direction: "descending" }}
        emptyText="No members match this number."
        selectedId={selectedId}
        onSelect={setSelectedId}
        onOpen={setRecordId}
        panel={(row) => (
          <>
            {badge(row)}
            {facts(row)}
          </>
        )}
      />
    </RecordWorkspace>
  );
}

/** Issue 607: who is signing up, and what they do next. */
export function SignupsWorkspace() {
  const [totals, setTotals] = useState<SignupTotal[]>();
  const [problem, setProblem] = useState("");
  const [params, setParams] = useSearchParams();
  const days =
    WINDOWS.find((w) => String(w.days) === params.get("days"))?.days ?? null;
  const measure =
    MEASURES.find((m) => m === params.get("measure")) ?? "signups";

  useEffect(() => {
    void supabase!.rpc("platform_signup_totals").then(({ data, error }) => {
      if (error) setProblem("Totals could not be loaded.");
      else setTotals((data ?? []) as SignupTotal[]);
    });
  }, []);

  function show(nextDays: Days | null, nextMeasure: Measure) {
    const next = new URLSearchParams(params);
    next.delete("record");
    next.set("measure", nextMeasure);
    if (nextDays) next.set("days", String(nextDays));
    else next.delete("days");
    setParams(next);
  }

  const chosen = `${MEASURE_LABEL[measure]}, ${
    days ? (days === 1 ? "today" : `last ${days} days`) : "all time"
  }`;

  return (
    <>
      {!params.get("record") && (
        <>
          <h1 className="workspacePageTitle">Sign-ups and activity</h1>
          {problem && <p role="alert">{problem}</p>}
          {!totals && !problem && <p role="status">Loading totals…</p>}
          {totals && (
            <table className="signupTotals">
              <caption>
                How many members did each thing in the period, whenever they
                joined. Rows for new members cover those who joined in it.
                Choose a number to list them.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Activity</th>
                  {WINDOWS.map((w) => (
                    <th scope="col" key={w.days}>
                      {w.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MEASURES.map((m) => (
                  <tr key={m}>
                    <th scope="row">{MEASURE_LABEL[m]}</th>
                    {WINDOWS.map((w) => (
                      <td key={w.days}>
                        <button
                          type="button"
                          aria-pressed={days === w.days && measure === m}
                          aria-label={`${MEASURE_LABEL[m]}, ${w.label}: ${measureTotal(totals, w.days, m)}`}
                          onClick={() => show(w.days, m)}
                        >
                          {measureTotal(totals, w.days, m)}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="signupChosen">
            <b>Showing: {chosen}</b>{" "}
            {(days || measure !== "signups") && (
              <button type="button" onClick={() => show(null, "signups")}>
                Show all sign-ups
              </button>
            )}
          </p>
        </>
      )}
      <SignupList key={`${days}-${measure}`} days={days} measure={measure} />
    </>
  );
}
