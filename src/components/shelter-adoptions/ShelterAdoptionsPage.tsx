import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
} from "../../design/ui";
import {
  Facts,
  ReasonedActions,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Column,
  type SavedView,
} from "../workspace";
import { formatSignupCode, reportCardRows } from "../../lib/adopted-out";
import {
  inviteStatus,
  nextStepLabel,
  isCertified,
  petStatus,
  type PetStatus,
  petStays,
  type ShelterPet,
} from "../../lib/shelter-pets";
import {
  loadShelterOrgs,
  type ShelterOrg,
} from "../../lib/shelter-organizations";
import { supabase } from "../../lib/supabase";
import { CustodyHistory } from "../pet-transfers/CustodyHistory";
import { PetFoster, usePetFosters } from "../pet-transfers/PetFoster";
import { PetMoves } from "../pet-transfers/PetMoves";
import { StartShelterReturn } from "../pet-transfers/StartShelterReturn";
import { ShelterWorkspace } from "../shelter-dashboard/ShelterWorkspace";
import { petFacts, PetForm, type PetFacts } from "./PetForm";
import { PetOffers } from "./PetOffers";
import { PetSteps } from "./PetSteps";
import { day, run, loadShelterPets } from "./shared";
import "./shelter-adoptions.css";

const basics = (row: ShelterPet) =>
  [row.species, row.breed, row.sex].filter(Boolean).join(" · ");
/** A certified pet that is not advertised yet is not a draft to its shelter. */
const badge = (row: ShelterPet) =>
  row.pet_status === "draft" && isCertified(row) ? (
    <Badge tone="success">Certified</Badge>
  ) : (
    <Badge tone={petStatus[row.pet_status][1]}>
      {petStatus[row.pet_status][0]}
    </Badge>
  );
const invite = (row: ShelterPet) =>
  row.invite_status ? inviteStatus[row.invite_status][0] : "";

const columns: Column<ShelterPet>[] = [
  { id: "pet", label: "Pet", value: (r) => r.pet_name },
  { id: "species", label: "Species", value: (r) => r.species, filter: true },
  {
    id: "status",
    label: "Status",
    value: (r) => petStatus[r.pet_status][0],
    render: badge,
  },
  { id: "invite", label: "Invitation", value: invite, filter: true },
  { id: "next", label: "Next step", value: nextStepLabel },
  {
    id: "added",
    label: "Added",
    value: (r) => r.created_at,
    render: (r) => day(r.created_at),
  },
  {
    id: "guardian",
    label: "Guardian",
    value: (r) => r.adopter_name ?? "",
    optional: true,
  },
  {
    id: "email",
    label: "Guardian email",
    value: (r) => r.adopter_email ?? "",
    optional: true,
  },
  {
    id: "microchip",
    label: "Microchip",
    value: (r) => r.microchip_number ?? "",
    optional: true,
  },
  {
    id: "animal",
    label: "Animal ID",
    value: (r) => r.source_animal_id ?? "",
    optional: true,
  },
];

const view = (status?: PetStatus): SavedView<ShelterPet> => ({
  id: status ?? "all",
  label: status ? petStatus[status][0] : "All",
  match: (r) => !status || r.pet_status === status,
});
const views = [
  view(),
  view("draft"),
  view("adoptable"),
  view("waiting_for_guardian"),
  view("adopted"),
  view("withdrawn"),
];

/** Sends the form's facts; empty optional fields are cleared or left out. */
function petPayload(facts: PetFacts, keepEmpty: boolean) {
  const out: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(facts)) {
    const text = value.trim();
    if (text) out[key] = text;
    else if (keepEmpty) out[key] = null;
  }
  return out;
}

/** Shelter staff: add pets and take each through the five steps (issue 607 S3). */
export function ShelterAdoptionsPage({ userId }: { userId: string }) {
  const [orgs, setOrgs] = useState<ShelterOrg[] | null>();
  const [orgId, setOrgId] = useState("");
  const [rows, setRows] = useState<ShelterPet[] | null>();
  // One request id per opened form, so a retried save adds nothing.
  const [adding, setAdding] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();
  // A link from the shelter dashboard names the shelter its pet is at.
  const askedOrg = useSearchParams()[0].get("shelter");
  const firstOrg = useRef(askedOrg);
  const shownOrg = useRef("");
  // Counts returns started here, so the pet's request list reloads.
  const [returns, setReturns] = useState(0);

  useEffect(() => {
    if (!supabase) return setOrgs(null);
    let current = true;
    loadShelterOrgs(userId).then(
      (list) => {
        if (!current) return;
        setOrgs(list);
        setOrgId(
          (id) =>
            id ||
            list.find((o) => o.id === firstOrg.current)?.id ||
            list[0]?.id ||
            "",
        );
      },
      () => {
        if (current) setOrgs(null);
      },
    );
    return () => {
      current = false;
    };
  }, [userId]);

  const load = useCallback(async () => {
    if (!supabase || !orgId) return;
    shownOrg.current = orgId;
    const list = await loadShelterPets(orgId).catch(() => null);
    // A slower answer for another shelter is dropped.
    if (shownOrg.current === orgId) setRows(list);
  }, [orgId]);
  useEffect(() => {
    setRows(undefined);
    void load();
  }, [load]);

  const orgName = orgs?.find((o) => o.id === orgId)?.name ?? "your shelter";
  const done = async (message: string) => {
    await load();
    setStatus(message);
  };
  const open = (id: string | null) => {
    setStatus("");
    setRecordId(id);
  };

  async function add(facts: PetFacts) {
    const { row, error } = await run<{ shelter_pet_id: string }>(
      "add_shelter_pet",
      {
        p_shelter_organization_id: orgId,
        p_pet: petPayload(facts, false),
        p_request_id: adding,
      },
    );
    if (!row) return error ?? "That didn’t save.";
    await load();
    setAdding(null);
    setStatus(`${facts.pet_name.trim()} is added, with a ShelterCARD.`);
    setSelectedId(null);
    setRecordId(row.shelter_pet_id);
  }

  const facts = (row: ShelterPet) => (
    <Facts
      items={[
        ["Pet", basics(row)],
        [
          "Born about",
          row.approximate_birth_date && day(row.approximate_birth_date),
        ],
        ["Microchip", row.microchip_number],
        ["Animal ID", row.source_animal_id],
        ["ShelterCARD", row.certificate_code],
        ["Guardian", row.adopter_name],
        ["Guardian email", row.adopter_email],
        [
          "Sign-up code",
          row.signup_code && (
            <span className="adoptedPet__code">
              {formatSignupCode(row.signup_code)}
            </span>
          ),
        ],
      ]}
    />
  );
  const reportCard = (row: ShelterPet) => {
    const card = reportCardRows(row.report_card ?? {});
    return card.length > 0 ? (
      <Facts items={card} />
    ) : (
      <p className="shelterAdoptions__note">No report card recorded.</p>
    );
  };
  const stays = rows && petStays(rows);
  // A link to an earlier stay opens the pet as it is now.
  const stay = stays?.find(({ current, earlier }) =>
    [current, ...earlier].some((r) => r.shelter_pet_id === recordId),
  );
  const record = stay?.current;
  const inCare =
    !!record &&
    record.pet_status !== "adopted" &&
    record.pet_status !== "withdrawn";
  const { fosters, reload: reloadFosters } = usePetFosters(
    inCare ? record.shelter_pet_id : undefined,
  );

  const history = ({ current, earlier }: NonNullable<typeof stay>) => (
    <ul aria-label="History">
      <li>
        Back at {orgName} since {day(current.created_at)}
      </li>
      {earlier.map((r) => (
        <li key={r.shelter_pet_id}>
          {r.pet_status === "adopted"
            ? r.adopted_at
              ? `Adopted ${day(r.adopted_at)}`
              : "Adopted"
            : petStatus[r.pet_status][0]}
          {r.certificate_code ? `, ShelterCARD ${r.certificate_code}` : ""}
          {`, added ${day(r.created_at)}`}
        </li>
      ))}
    </ul>
  );

  if (orgs === undefined)
    return (
      <p role="status" className="shelterAdoptions__note">
        Loading your shelter…
      </p>
    );
  if (orgs === null)
    return (
      <p role="alert" className="shelterAdoptions__error">
        We couldn’t load your shelter. Try again.
      </p>
    );
  if (orgs.length === 0)
    return (
      <EmptyState
        title="For shelter and rescue staff"
        action={<Button to="/dashboard">Back to your dashboard</Button>}
      >
        Join or claim your shelter or rescue to add pets.
      </EmptyState>
    );

  return (
    <ShelterWorkspace current="pets" onCurrent={() => open(null)}>
      <RecordWorkspace
        recordId={recordId}
        record={
          record &&
          stay && (
            <RecordPage
              key={record.shelter_pet_id}
              title={record.pet_name}
              badge={badge(record)}
              backLabel="Back to pets"
              onBack={() => open(null)}
              status={status}
              actions={
                record.can_withdraw_pet && (
                  <ReasonedActions
                    subject={record.pet_name}
                    choices={[
                      {
                        id: "withdraw",
                        label: "Withdraw pet",
                        title: `Withdraw ${record.pet_name}`,
                        effect:
                          "Its ShelterCARD stops working and any sign-up code ends. This can’t be undone.",
                        variant: "cancel",
                        run: async (reason) => {
                          const { error } = await run("withdraw_shelter_pet", {
                            p_shelter_pet_id: record.shelter_pet_id,
                            p_reason: reason,
                          });
                          return {
                            error: error ? { message: error } : null,
                          };
                        },
                        done: `${record.pet_name} is withdrawn.`,
                      },
                    ]}
                    reasonLabel={`Why withdraw ${record.pet_name}?`}
                    minReason={1}
                    reasonMissing="Add a short reason, such as “Transferred to another rescue”."
                    backLabel="Keep the pet"
                    onDone={(message) => void done(message)}
                  />
                )
              }
              details={facts(record)}
              editor={
                record.can_edit
                  ? (close) => (
                      <PetForm
                        initial={petFacts(record)}
                        submitLabel="Save changes"
                        onCancel={close}
                        onSubmit={async (next) => {
                          const { row, error } = await run<{
                            needs_recertify: boolean;
                          }>("update_shelter_pet", {
                            p_shelter_pet_id: record.shelter_pet_id,
                            p_pet: petPayload(next, true),
                          });
                          if (error) return error;
                          close();
                          await done(
                            row?.needs_recertify
                              ? "Saved. Certify the pet again."
                              : "Saved.",
                          );
                        }}
                      />
                    )
                  : undefined
              }
              tabs={[
                {
                  id: "steps",
                  label: "Steps",
                  panel: (
                    <PetSteps
                      pet={record}
                      shelterName={orgName}
                      onDone={done}
                    />
                  ),
                },
                {
                  id: "report-card",
                  label: "Report card",
                  panel: reportCard(record),
                },
                {
                  id: "offers",
                  label: "Offers",
                  panel: (
                    <PetOffers
                      // Leaving the shelter's care closes open codes.
                      key={record.pet_status}
                      orgId={orgId}
                      pet={record}
                    />
                  ),
                },
                ...(fosters !== undefined
                  ? [
                      {
                        id: "foster",
                        label: "Foster care",
                        panel: (
                          <PetFoster
                            key={record.shelter_pet_id}
                            shelterPetId={record.shelter_pet_id}
                            petName={record.pet_name}
                            fosters={fosters}
                            onSaved={async (message) => {
                              await reloadFosters();
                              setStatus(message);
                            }}
                          />
                        ),
                      },
                    ]
                  : []),
                ...(record.pet_status === "adopted"
                  ? [
                      {
                        id: "return",
                        label: "Return",
                        panel: (
                          <div className="petMovesPage">
                            <StartShelterReturn
                              key={record.shelter_pet_id}
                              shelterId={orgId}
                              pet={record}
                              onStarted={() => setReturns((n) => n + 1)}
                            />
                            <PetMoves
                              key={returns}
                              shelterId={orgId}
                              petId={record.pet_id}
                              onChanged={() => void load()}
                            />
                          </div>
                        ),
                      },
                    ]
                  : []),
                // The database shows a shelter the custody history only while
                // the pet is in its care; afterwards the earlier stays remain.
                ...(inCare || stay.earlier.length
                  ? [
                      {
                        id: "history",
                        label: "History",
                        panel: inCare ? (
                          <CustodyHistory
                            key={record.pet_id}
                            petId={record.pet_id}
                          />
                        ) : (
                          history(stay)
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          )
        }
      >
        <div className="shelterAdoptions">
          <PageHeader
            title="Shelter pets"
            lead="Add a pet to create its ShelterCARD, then take it through to its Guardian."
            actions={
              !adding && (
                <Button onClick={() => setAdding(crypto.randomUUID())}>
                  Add a pet
                </Button>
              )
            }
          />
          {orgs.length > 1 && (
            <Field label="Shelter or rescue">
              <select
                value={orgId}
                onChange={(e) => {
                  setSelectedId(null);
                  setAdding(null);
                  setOrgId(e.target.value);
                }}
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {adding && (
            <Card as="section" aria-labelledby="add-title">
              <h2 id="add-title">Add a pet</h2>
              <p className="adoptionForm__note">
                Import from shelter software is coming soon.
              </p>
              <PetForm
                submitLabel="Add pet and create ShelterCARD"
                onSubmit={add}
                onCancel={() => setAdding(null)}
              />
            </Card>
          )}

          <section aria-labelledby="pet-list-title" className="adoptedList">
            <h2 id="pet-list-title">Pets at {orgName}</h2>
            {rows === undefined && (
              <p role="status" className="shelterAdoptions__note">
                Loading pets…
              </p>
            )}
            {rows === null && (
              <p role="alert" className="shelterAdoptions__error">
                We couldn’t load your pets. Only staff of a verified shelter or
                rescue can see them.
              </p>
            )}
            {stays && (
              <RecordList
                key={orgId}
                label="Pets"
                csvName="shelter-pets"
                rows={stays.map((s) => s.current)}
                rowId={(r) => r.shelter_pet_id}
                columns={columns}
                views={views}
                initialSort={{ column: "added", direction: "descending" }}
                emptyText="No pets yet. Add one to create its ShelterCARD."
                selectedId={selectedId}
                onSelect={setSelectedId}
                onOpen={open}
                panelStatus={selectedId ? status : ""}
                panel={(row) => (
                  <>
                    {badge(row)}
                    <Button size="sm" onClick={() => open(row.shelter_pet_id)}>
                      {nextStepLabel(row)
                        ? `Next: ${nextStepLabel(row)}`
                        : "Open pet"}
                    </Button>
                    {facts(row)}
                    <h3>Report card</h3>
                    {reportCard(row)}
                  </>
                )}
              />
            )}
          </section>
        </div>
      </RecordWorkspace>
    </ShelterWorkspace>
  );
}
